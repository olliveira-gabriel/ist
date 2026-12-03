'use strict';
/** Login, sessão e troca de senha. */
const express = require('express');
const u = require('./_util');
const { z } = u;
const { query } = require('../db');
const { ErroNegocio } = require('../middleware/erros');
const auth = require('../services/autenticacao');

const r = express.Router();
const SENHA_MIN = 8;

const perfilPublico = (p) => ({
  id_profissional: p.id_profissional, nome: p.nome, email: p.email, funcao: p.funcao, perfil_acesso: p.perfil_acesso,
});

r.post('/auth/login', async (req, res) => {
  const d = z.object({
    email: u.obrig(z.string({ error: 'Informe o e-mail.' }).min(1, 'Informe o e-mail.').max(150)),
    senha: z.string({ error: 'Informe a senha.' }).min(1, 'Informe a senha.').max(200),
  }).parse(req.body);
  const email = d.email.toLowerCase();
  const chaves = [`e:${email}`, `i:${req.ip}`];
  if (chaves.some(auth.bloqueado)) {
    throw new ErroNegocio(429, 'Muitas tentativas de acesso. Aguarde 15 minutos e tente novamente.');
  }
  const x = await query(
    'SELECT id_profissional, nome, email, funcao, perfil_acesso, senha_hash FROM profissional WHERE lower(email) = $1 AND ativo',
    [email]);
  const p = x.rows[0];
  const ok = await auth.conferirSenha(d.senha, p?.senha_hash);
  if (!p || !ok) {
    chaves.forEach(auth.registrarFalha);
    throw new ErroNegocio(401, 'E-mail ou senha incorretos.');
  }
  chaves.forEach(auth.limparFalhas);
  res.json({ ...auth.emitirToken(p), profissional: perfilPublico(p) });
});

r.get('/sessao', u.exigirLogin, (req, res) => res.json({ profissional: perfilPublico(req.profissional) }));

r.put('/auth/senha', u.exigirLogin, async (req, res) => {
  const d = z.object({
    senha_atual: z.string({ error: 'Informe a senha atual.' }).min(1, 'Informe a senha atual.'),
    nova_senha: z.string({ error: 'Informe a nova senha.' }).min(SENHA_MIN, `A nova senha deve ter pelo menos ${SENHA_MIN} caracteres.`).max(200),
  }).parse(req.body);
  const x = await query('SELECT id_profissional, senha_hash FROM profissional WHERE id_profissional = $1', [req.profissional.id_profissional]);
  if (!(await auth.conferirSenha(d.senha_atual, x.rows[0].senha_hash))) {
    throw new ErroNegocio(422, 'A senha atual não confere.', [{ campo: 'senha_atual', mensagem: 'Senha atual incorreta.' }]);
  }
  if (d.senha_atual === d.nova_senha) {
    throw new ErroNegocio(422, 'A nova senha deve ser diferente da atual.', [{ campo: 'nova_senha', mensagem: 'Use uma senha diferente da atual.' }]);
  }
  const hash = await auth.gerarHashSenha(d.nova_senha);
  await query('UPDATE profissional SET senha_hash = $1 WHERE id_profissional = $2', [hash, req.profissional.id_profissional]);
  // A sessão antiga deixa de valer; devolve uma nova para continuar conectado.
  res.json({ ...auth.emitirToken({ id_profissional: req.profissional.id_profissional, senha_hash: hash }), mensagem: 'Senha alterada.' });
});

module.exports = r;
