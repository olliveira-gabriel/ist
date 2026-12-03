'use strict';
/** Cria o esquema e carrega os dados (scripts SQL da pasta database/, em ordem). */
const fs = require('fs');
const path = require('path');

const PASTA = path.join(__dirname, '..', '..', 'database');
const ESTRUTURA = ['01_schema.sql', '02_extensoes.sql', '03_indices.sql'];
const DADOS = ['04_seed_referencia.sql', '05_seed_demo.sql'];
const SEGURANCA = '06_seguranca.sql';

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

/**
 * Recria o banco do zero. Apaga apenas as tabelas do sistema (e não o esquema public
 * inteiro), para não afetar outros objetos de um banco compartilhado, como o do Supabase.
 */
async function recriar(banco, { comDemo = true } = {}) {
  await banco.exec(`DROP TABLE IF EXISTS ${tabelasDoSistema().join(', ')} CASCADE;`);
  const arquivos = [...ESTRUTURA, ...(comDemo ? DADOS : DADOS.slice(0, 1)), SEGURANCA];
  for (const arq of arquivos) await executar(banco, arq);
  if (comDemo) await prepararDemo(banco);
  await aplicarSenhaInicial(banco);
  return arquivos;
}

/** Ajustes idempotentes executados a cada inicialização (credenciais e proteção das tabelas). */
async function atualizarEsquema(banco) {
  await executar(banco, SEGURANCA);
}

/**
 * Define a senha dos profissionais ativos que ainda não têm senha, a partir de SENHA_INICIAL.
 * Cada um recebe um hash próprio (sal diferente). Quem já tem senha não é alterado.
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
 * Completa a demonstração com o próprio motor do sistema (nada calculado à mão):
 * avalia os relatórios já liberados, grava a conclusão sugerida e registra os
 * alertas históricos dos dois pontos com série longa.
 */
async function prepararDemo(banco) {
  const { avaliarRelatorio } = require('../services/avaliacao');
  const { registrarAlertas } = require('../services/historico');
  const libs = await banco.query("SELECT id_relatorio FROM relatorio WHERE status_relatorio = 'LIBERADO' ORDER BY id_relatorio");
  for (const { id_relatorio: id } of libs.rows) {
    const { parecer } = await avaliarRelatorio(id, { gravar: true, forcar: true });
    await banco.query('UPDATE relatorio SET conclusao_geral = $1 WHERE id_relatorio = $2', [parecer.texto, id]);
  }
  const series = await banco.query(
    `SELECT p.id_ponto_coleta, e.id_ensaio, cl.id_classe_legislacao
       FROM (VALUES ('ETE-SAIDA','106','Resolução CONSEMA nº 299'), ('RIO-MONTANTE','15161','Portaria SES nº 1468/2022')) v(ponto, ensaio, leg)
       JOIN ponto_coleta p ON p.codigo_ponto = v.ponto
       JOIN ensaio e ON e.codigo_ensaio = v.ensaio
       JOIN legislacao l ON l.nome_legislacao = v.leg
       JOIN legislacao_classe_possui lp ON lp.fk_legislacao_id_legislacao = l.id_legislacao
       JOIN classe_legislacao cl ON cl.id_classe_legislacao = lp.fk_classe_legislacao_id_classe_legislacao AND cl.nome_classe = 'Sem classe'`);
  for (const s of series.rows) {
    await registrarAlertas({ idPonto: s.id_ponto_coleta, idEnsaio: s.id_ensaio, idClasse: s.id_classe_legislacao });
  }
}

/**
 * O banco está pronto quando as tabelas existem E os dados de referência foram carregados.
 * Se uma primeira carga foi interrompida (ex.: queda de conexão), as tabelas existem vazias
 * e o servidor refaz a carga.
 */
async function esquemaExiste(banco) {
  const r = await banco.query(
    "SELECT to_regclass('public.amostra') IS NOT NULL AND to_regclass('public.criterio_regulatorio') IS NOT NULL AS existe");
  if (!r.rows[0].existe) return false;
  const c = await banco.query('SELECT EXISTS (SELECT 1 FROM criterio_regulatorio) AS ok');
  return c.rows[0].ok;
}

module.exports = { recriar, esquemaExiste, atualizarEsquema, aplicarSenhaInicial, contarComSenha };
