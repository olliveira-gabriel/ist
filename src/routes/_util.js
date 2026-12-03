'use strict';
const { z } = require('zod');
const { ErroNegocio } = require('../middleware/erros');
const { query } = require('../db');
const { lerToken, impressaoSenha } = require('../services/autenticacao');

/** Converte "" e undefined em null antes de validar (campos opcionais de formulário). */
const opc = (schema) => z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable());
const obrig = (schema) => z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), schema);

const texto = (max, nome) => obrig(z.string({ error: `${nome} é obrigatório.` }).min(1, `${nome} é obrigatório.`).max(max, `${nome}: máximo de ${max} caracteres.`));
const textoOpc = (max, nome) => opc(z.string().trim().max(max, `${nome}: máximo de ${max} caracteres.`));
const inteiro = (nome) => z.coerce.number({ error: `${nome} deve ser numérico.` }).int(`${nome} deve ser inteiro.`).positive(`${nome} inválido.`);
const decimal = (nome) => opc(z.coerce.number({ error: `${nome} deve ser numérico.` }).finite());
const data = (nome) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${nome}: use o formato AAAA-MM-DD.`);
const dataHora = (nome) => z.string().regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/, `${nome}: use data e hora (AAAA-MM-DDTHH:MM).`);
const booleano = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());

function idParam(req, nome = 'id') {
  const v = Number(req.params[nome]);
  if (!Number.isInteger(v) || v <= 0) throw new ErroNegocio(400, 'Identificador inválido.');
  return v;
}

async function buscarOu404(sql, params, mensagem) {
  const r = await query(sql, params);
  if (!r.rows.length) throw new ErroNegocio(404, mensagem);
  return r.rows[0];
}

/** Monta INSERT/UPDATE a partir de um objeto já validado (chaves = colunas). */
function sqlInsert(tabela, dados, pk) {
  const cols = Object.keys(dados);
  const vals = cols.map((_, i) => `$${i + 1}`);
  return { sql: `INSERT INTO ${tabela} (${cols.join(', ')}) VALUES (${vals.join(', ')}) RETURNING ${pk}`, params: cols.map((c) => dados[c]) };
}
function sqlUpdate(tabela, dados, pk, id) {
  const cols = Object.keys(dados);
  if (!cols.length) throw new ErroNegocio(422, 'Nenhum campo para atualizar.');
  const sets = cols.map((c, i) => `${c} = $${i + 1}`);
  return { sql: `UPDATE ${tabela} SET ${sets.join(', ')} WHERE ${pk} = $${cols.length + 1} RETURNING ${pk}`, params: [...cols.map((c) => dados[c]), id] };
}

/**
 * Identifica o profissional pelo token de sessão (cabeçalho "Authorization: Bearer <token>").
 * O token só vale se o profissional continuar ativo e a senha não tiver mudado.
 */
async function identificar(req, _res, next) {
  req.profissional = null;
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  const dados = m ? lerToken(m[1]) : null;
  if (dados) {
    const r = await query(
      'SELECT id_profissional, nome, email, funcao, perfil_acesso, senha_hash FROM profissional WHERE id_profissional = $1 AND ativo',
      [dados.sub]);
    const p = r.rows[0];
    if (p && p.senha_hash && impressaoSenha(p.senha_hash) === dados.sv) {
      delete p.senha_hash;
      req.profissional = p;
    }
  }
  next();
}
function exigirLogin(req, _res, next) {
  if (!req.profissional) return next(new ErroNegocio(401, 'Sessão expirada ou inválida. Entre novamente.'));
  next();
}
function exigirPerfil(...perfis) {
  return (req, _res, next) => {
    if (!req.profissional) return next(new ErroNegocio(401, 'Sessão expirada ou inválida. Entre novamente.'));
    if (!perfis.includes(req.profissional.perfil_acesso)) {
      return next(new ErroNegocio(403, `Ação permitida apenas para: ${perfis.join(', ').replace(/_/g, ' ').toLowerCase()}.`));
    }
    next();
  };
}

module.exports = { z, opc, obrig, texto, textoOpc, inteiro, decimal, data, dataHora, booleano, idParam, buscarOu404, sqlInsert, sqlUpdate, identificar, exigirLogin, exigirPerfil };
