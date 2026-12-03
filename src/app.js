'use strict';
const path = require('path');
const express = require('express');
const { tratarErros } = require('./middleware/erros');
const { identificar, exigirLogin } = require('./routes/_util');
const { db } = require('./db');

/**
 * CORS: libera a API para o front publicado em outro domínio (ex.: GitHub Pages).
 * CORS_ORIGINS = lista separada por vírgula, ex.: https://usuario.github.io
 */
function cors() {
  const permitidas = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  return (req, res, next) => {
    const origem = req.get('origin');
    if (origem && permitidas.includes(origem)) {
      res.set({
        'Access-Control-Allow-Origin': origem,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Max-Age': '600',
      });
      res.vary('Origin');
      if (req.method === 'OPTIONS') return res.status(204).end();
    }
    next();
  };
}

function criarApp() {
  const app = express();
  app.disable('x-powered-by');
  // Atrás de proxy (Render etc.), para o limite de tentativas de login usar o IP real.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
  app.use('/api', cors());
  app.use(express.json({ limit: '1mb' }));

  // Cabeçalhos básicos de segurança (protótipo; em produção usar HTTPS e CSP revisada)
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'",
    });
    next();
  });

  const api = express.Router();
  api.use(identificar);
  api.get('/saude', async (_req, res) => {
    await db().query('SELECT 1');
    res.json({ status: 'ok', banco: db().tipo.startsWith('pglite') ? 'pglite' : db().tipo });
  });
  api.use(require('./routes/autenticacao'));
  // Daqui em diante, tudo exige login.
  api.use(exigirLogin);
  api.use(require('./routes/cadastros'));
  api.use(require('./routes/propostas'));
  api.use(require('./routes/amostras'));
  api.use(require('./routes/legislacoes'));
  api.use(require('./routes/relatorios'));
  api.use(require('./routes/historico'));
  api.use((_req, res) => res.status(404).json({ erro: 'Rota da API não encontrada.' }));
  app.use('/api', api);

  const publico = path.join(__dirname, '..', 'public');
  app.use(express.static(publico, { index: 'index.html' }));
  // SPA: qualquer outra rota devolve o index (navegação por hash, mas aceita recarregar)
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(publico, 'index.html')));

  app.use(tratarErros);
  return app;
}

module.exports = { criarApp };
