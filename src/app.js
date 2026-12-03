'use strict';
/**
 * Servidor LOCAL (desenvolvimento e testes).
 *
 * Em produção não existe servidor: o front publicado no GitHub Pages fala direto com o
 * Supabase (Supabase Auth para o login e a função SQL public.ist_api para todo o resto).
 * Este servidor imita, sobre o banco local (PGlite) e as MESMAS funções SQL, só as partes
 * do Supabase que o front usa:
 *   POST /auth/v1/token?grant_type=password | refresh_token    login e renovação da sessão
 *   GET  /auth/v1/user · PUT /auth/v1/user · POST /auth/v1/logout
 *   POST /rest/v1/rpc/ist_api                                   chamada da API (PostgREST)
 * Também oferece /api/<rota> (REST simples sobre ist_api), usado pelos testes e útil com curl.
 */
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { query, transaction, db } = require('./db');
const auth = require('./services/autenticacao');

const SENHA_MIN = 8;
const renovacoes = new Map(); // refresh_token -> id_profissional (memória do processo)

/** Profissional dono do token (ou null). O token deixa de valer se a senha mudar ou ele for desativado. */
async function usuarioDoToken(token) {
  const dados = auth.lerToken(token);
  if (!dados) return null;
  const r = await query('SELECT id_profissional, email, senha_hash FROM profissional WHERE id_profissional = $1 AND ativo', [dados.sub]);
  const p = r.rows[0];
  return p && p.senha_hash && auth.impressaoSenha(p.senha_hash) === dados.sv ? p : null;
}

async function identificar(req, _res, next) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  req.usuario = m ? await usuarioDoToken(m[1]) : null;
  next();
}

/** Executa public.ist_api com o e-mail do usuário nos "claims" do JWT, como faz o PostgREST. */
async function chamarApi(email, metodo, rota, corpo, consulta) {
  return transaction(async (tx) => {
    await tx.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(email ? { email, role: 'authenticated' } : {})]);
    const r = await tx.query('SELECT public.ist_api($1, $2, $3::jsonb, $4::jsonb) AS r',
      [metodo, rota, JSON.stringify(corpo ?? {}), JSON.stringify(consulta ?? {})]);
    return r.rows[0].r;
  });
}

/** Erro do banco -> resposta HTTP. SQLSTATE "PTnnn" = status nnn (mesma regra do PostgREST). */
function respostaDeErro(e) {
  const m = /^PT(\d{3})$/.exec(e.code || '');
  if (!m) {
    console.error(e);
    return { status: 500, mensagem: 'Erro interno. Tente novamente ou contate o suporte.', detalhes: null };
  }
  let detalhes = null;
  try { detalhes = e.detail ? JSON.parse(e.detail) : null; } catch { detalhes = null; }
  return { status: Number(m[1]), mensagem: e.message, detalhes };
}

function sessao(p) {
  const { token, expira_em: expiraEm } = auth.emitirToken(p);
  const refresh = crypto.randomBytes(24).toString('base64url');
  renovacoes.set(refresh, p.id_profissional);
  const expiresAt = Math.floor(new Date(expiraEm).getTime() / 1000);
  return {
    access_token: token, token_type: 'bearer', expires_in: expiresAt - Math.floor(Date.now() / 1000), expires_at: expiresAt,
    refresh_token: refresh, user: { id: String(p.id_profissional), email: p.email, aud: 'authenticated' },
  };
}
const erroAuth = (res, status, codigo, msg) => res.status(status).json({ code: status, error_code: codigo, msg });

function criarApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'",
    });
    next();
  });
  app.use(identificar);

  // ------------------------- Supabase Auth (imitação) -------------------------
  app.post('/auth/v1/token', async (req, res) => {
    const tipo = req.query.grant_type;
    if (tipo === 'refresh_token') {
      const id = renovacoes.get(String(req.body?.refresh_token || ''));
      renovacoes.delete(String(req.body?.refresh_token || ''));
      const r = id ? await query('SELECT id_profissional, email, senha_hash FROM profissional WHERE id_profissional = $1 AND ativo', [id]) : { rows: [] };
      if (!r.rows[0]) return erroAuth(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
      return res.json(sessao(r.rows[0]));
    }
    if (tipo !== 'password') return erroAuth(res, 400, 'unsupported_grant_type', 'Unsupported grant type');
    const email = String(req.body?.email || '').trim().toLowerCase();
    const chaves = [`e:${email}`, `i:${req.ip}`];
    if (chaves.some(auth.bloqueado)) return erroAuth(res, 429, 'over_request_rate_limit', 'Request rate limit reached');
    const r = await query('SELECT id_profissional, email, senha_hash FROM profissional WHERE lower(email) = $1 AND ativo', [email]);
    const p = r.rows[0];
    if (!p || !(await auth.conferirSenha(String(req.body?.password || ''), p.senha_hash))) {
      chaves.forEach(auth.registrarFalha);
      return erroAuth(res, 400, 'invalid_credentials', 'Invalid login credentials');
    }
    chaves.forEach(auth.limparFalhas);
    res.json(sessao(p));
  });

  app.get('/auth/v1/user', (req, res) => {
    if (!req.usuario) return erroAuth(res, 401, 'no_authorization', 'Invalid JWT');
    res.json({ id: String(req.usuario.id_profissional), email: req.usuario.email, aud: 'authenticated' });
  });

  app.put('/auth/v1/user', async (req, res) => {
    if (!req.usuario) return erroAuth(res, 401, 'no_authorization', 'Invalid JWT');
    const senha = String(req.body?.password || '');
    if (senha.length < SENHA_MIN) return erroAuth(res, 422, 'weak_password', `Password should be at least ${SENHA_MIN} characters.`);
    if (await auth.conferirSenha(senha, req.usuario.senha_hash)) {
      return erroAuth(res, 422, 'same_password', 'New password should be different from the old password.');
    }
    await query('UPDATE profissional SET senha_hash = $1 WHERE id_profissional = $2', [await auth.gerarHashSenha(senha), req.usuario.id_profissional]);
    res.json({ id: String(req.usuario.id_profissional), email: req.usuario.email, aud: 'authenticated' });
  });

  app.post('/auth/v1/logout', (req, res) => {
    if (req.usuario) for (const [k, v] of renovacoes) if (v === req.usuario.id_profissional) renovacoes.delete(k);
    res.status(204).end();
  });

  // ------------------------- PostgREST (imitação) -------------------------
  app.post('/rest/v1/rpc/ist_api', async (req, res) => {
    const b = req.body || {};
    try {
      res.json(await chamarApi(req.usuario?.email, b.metodo, b.rota, b.corpo, b.consulta));
    } catch (e) {
      const r = respostaDeErro(e);
      res.status(r.status).json({ code: e.code, message: r.mensagem, details: e.detail ?? null, hint: null });
    }
  });

  // ------------------------- /api: REST simples (testes, curl) -------------------------
  app.get('/api/saude', async (_req, res) => {
    await db().query('SELECT 1');
    res.json({ status: 'ok', banco: db().tipo.startsWith('pglite') ? 'pglite' : db().tipo });
  });
  app.all(/^\/api(\/.*)$/, async (req, res) => {
    try {
      const r = await chamarApi(req.usuario?.email, req.method, req.params[0], req.body, req.query);
      res.status(r.status).json(r.corpo);
    } catch (e) {
      const r = respostaDeErro(e);
      res.status(r.status).json({ erro: r.mensagem, ...(r.detalhes ? { detalhes: r.detalhes } : {}) });
    }
  });

  // ------------------------- Front -------------------------
  const publico = path.join(__dirname, '..', 'public');
  app.use(express.static(publico, { index: 'index.html' }));
  app.get(/^\/(?!api\/|auth\/|rest\/).*/, (_req, res) => res.sendFile(path.join(publico, 'index.html')));

  // JSON malformado e erros inesperados
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' });
    console.error(err);
    res.status(500).json({ erro: 'Erro interno. Tente novamente ou contate o suporte.' });
  });
  return app;
}

module.exports = { criarApp, chamarApi };
