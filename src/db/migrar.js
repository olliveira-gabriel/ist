'use strict';
/** Cria o esquema e carrega os dados (scripts SQL da pasta database/, em ordem). */
const fs = require('fs');
const path = require('path');

const PASTA = path.join(__dirname, '..', '..', 'database');
const ESTRUTURA = ['01_schema.sql', '02_extensoes.sql', '03_indices.sql'];
const DADOS = ['04_seed_referencia.sql', '05_seed_demo.sql'];

async function recriar(banco, { comDemo = true } = {}) {
  await banco.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  const arquivos = [...ESTRUTURA, ...(comDemo ? DADOS : DADOS.slice(0, 1))];
  for (const arq of arquivos) {
    const sql = fs.readFileSync(path.join(PASTA, arq), 'utf8');
    try {
      await banco.exec(sql);
    } catch (e) {
      e.message = `[${arq}] ${e.message}`;
      throw e;
    }
  }
  if (comDemo) await prepararDemo(banco);
  return arquivos;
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

async function esquemaExiste(banco) {
  const r = await banco.query("SELECT to_regclass('public.amostra') IS NOT NULL AS existe");
  return r.rows[0].existe;
}

module.exports = { recriar, esquemaExiste };
