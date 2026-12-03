'use strict';
/**
 * Cria o esquema, a API (funções SQL) e carrega os dados — scripts da pasta database/.
 * Ordem: estrutura (01–03) → segurança (06) → API (07–09) → dados (04–05) → demonstração.
 * O mesmo conteúdo, empacotado, vai para o Supabase (scripts/gerar-supabase.js).
 */
const fs = require('fs');
const path = require('path');

const PASTA = path.join(__dirname, '..', '..', 'database');
const ESTRUTURA = ['01_schema.sql', '02_extensoes.sql', '03_indices.sql'];
const SEGURANCA = '06_seguranca.sql';
const API = ['07_api_nucleo.sql', '08_api_regras.sql', '09_api_rotas.sql'];
const DADOS = ['04_seed_referencia.sql', '05_seed_demo.sql'];

const ler = (arq) => fs.readFileSync(path.join(PASTA, arq), 'utf8');

async function executar(banco, arq) {
  try {
    await banco.exec(ler(arq));
  } catch (e) {
    e.message = `[${arq}] ${e.message}`;
    throw e;
  }
}

/** Tabelas criadas pelos scripts de estrutura (só elas são apagadas ao recriar). */
function tabelasDoSistema() {
  const sql = ESTRUTURA.map(ler).join('\n');
  return [...sql.matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(\w+)/gi)].map((m) => m[1]);
}

/** Estrutura, segurança e API, sem dados (usado também pelos testes das regras). */
async function instalarEstruturaEApi(banco) {
  await banco.exec(`DROP TABLE IF EXISTS ${tabelasDoSistema().join(', ')} CASCADE;`);
  for (const arq of [...ESTRUTURA, SEGURANCA, ...API]) await executar(banco, arq);
}

/**
 * Recria o banco do zero. Apaga apenas as tabelas do sistema (e não o esquema public
 * inteiro), para não afetar outros objetos de um banco compartilhado, como o do Supabase.
 */
async function recriar(banco, { comDemo = true } = {}) {
  await instalarEstruturaEApi(banco);
  const dados = comDemo ? DADOS : DADOS.slice(0, 1);
  for (const arq of dados) await executar(banco, arq);
  // Completa a demonstração com o próprio motor do sistema (nada calculado à mão):
  // avalia os relatórios já liberados e registra os alertas históricos.
  if (comDemo) await banco.query('SELECT ist.preparar_demo()');
  await aplicarSenhaInicial(banco);
  return [...ESTRUTURA, SEGURANCA, ...API, ...dados];
}

/** Atualiza segurança e API num banco existente (idempotente; roda a cada inicialização local). */
async function atualizarEsquema(banco) {
  await executar(banco, SEGURANCA);
  for (const arq of API) await executar(banco, arq);
}

/**
 * Uso LOCAL: define a senha dos profissionais ativos que ainda não têm senha, a partir de
 * SENHA_INICIAL (no Supabase, os logins ficam no Supabase Auth: veja ist.criar_logins).
 */
async function aplicarSenhaInicial(banco, senha = process.env.SENHA_INICIAL) {
  if (!senha) return 0;
  if (String(senha).length < 8) {
    console.warn('SENHA_INICIAL ignorada: use pelo menos 8 caracteres.');
    return 0;
  }
  const { gerarHashSenha } = require('../services/autenticacao');
  const sem = await banco.query("SELECT id_profissional FROM profissional WHERE ativo AND email IS NOT NULL AND email <> '' AND senha_hash IS NULL");
  for (const { id_profissional: id } of sem.rows) {
    await banco.query('UPDATE profissional SET senha_hash = $1 WHERE id_profissional = $2', [await gerarHashSenha(senha), id]);
  }
  return sem.rows.length;
}

async function contarComSenha(banco) {
  const r = await banco.query('SELECT count(*)::int AS n FROM profissional WHERE ativo AND senha_hash IS NOT NULL');
  return r.rows[0].n;
}

/**
 * O banco está pronto quando as tabelas existem E os dados de referência foram carregados.
 * Se uma primeira carga foi interrompida, as tabelas existem vazias e a carga é refeita.
 */
async function esquemaExiste(banco) {
  const r = await banco.query(
    "SELECT to_regclass('public.amostra') IS NOT NULL AND to_regclass('public.criterio_regulatorio') IS NOT NULL AS existe");
  if (!r.rows[0].existe) return false;
  const c = await banco.query('SELECT EXISTS (SELECT 1 FROM criterio_regulatorio) AS ok');
  return c.rows[0].ok;
}

module.exports = {
  PASTA, ESTRUTURA, SEGURANCA, API, DADOS, ler,
  recriar, instalarEstruturaEApi, esquemaExiste, atualizarEsquema, aplicarSenhaInicial, contarComSenha,
};
