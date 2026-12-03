'use strict';
const path = require('path');
const express = require('express');
const { tratarErros } = require('./middleware/erros');
const { identificar } = require('./routes/_util');
const { db } = require('./db');

function criarApp() {
  const app = express();
  app.disable('x-powered-by');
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
    res.json({ status: 'ok', banco: db().tipo });
  });
  api.get('/sessao', (req, res) => res.json({ profissional: req.profissional }));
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
