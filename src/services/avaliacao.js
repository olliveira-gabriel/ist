'use strict';
/**
 * Avaliação de conformidade de um relatório (UC14 / RF-04).
 * Para cada legislação escolhida (CONTEM, com classe e ordem) e cada resultado da amostra:
 *   1. busca o critério da classe para o ensaio, preferindo o da origem da amostra
 *      e, na falta dele, um critério sem origem definida;
 *   2. aplica as regras de regras-avaliacao.js;
 *   3. grava em AVALIACAO_CONFORMIDADE (substitui a avaliação anterior do relatório).
 */
const { query, transaction } = require('../db');
const { avaliar, SITUACOES } = require('./regras-avaliacao');
const { gerarParecer } = require('./parecer');
const { ErroNegocio } = require('../middleware/erros');

async function carregarContexto(idRelatorio, executor = { query }) {
  const rel = await executor.query(
    `SELECT r.*, a.fk_origem_amostra_id_origem AS id_origem, a.data_hora_coleta, a.codigo_interno
       FROM relatorio r JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
      WHERE r.id_relatorio = $1`, [idRelatorio]);
  if (!rel.rows.length) throw new ErroNegocio(404, 'Relatório não encontrado.');
  const relatorio = rel.rows[0];

  const legs = await executor.query(
    `SELECT c.ordem, l.id_legislacao, l.nome_legislacao, l.data_inicio_vigencia, l.data_fim_vigencia,
            cl.id_classe_legislacao, cl.nome_classe
       FROM contem c
       JOIN legislacao l ON l.id_legislacao = c.fk_legislacao_id_legislacao
       JOIN classe_legislacao cl ON cl.id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
      WHERE c.fk_relatorio_id_relatorio = $1 ORDER BY c.ordem`, [idRelatorio]);

  const res = await executor.query(
    `SELECT r.*, e.codigo_ensaio, e.descricao AS ensaio, u.sigla AS unidade
       FROM resultado_ensaio r
       JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
      WHERE r.fk_amostra_id_amostra = $1
      ORDER BY e.descricao, r.id_resultado`, [relatorio.fk_amostra_id_amostra]);

  return { relatorio, legislacoes: legs.rows, resultados: res.rows };
}

/** Critério aplicável: classe + ensaio, origem específica antes de origem genérica (NULL). */
async function buscarCriterio(executor, idClasse, idEnsaio, idOrigem) {
  const r = await executor.query(
    `SELECT cr.*, u.sigla AS unidade
       FROM criterio_regulatorio cr
       LEFT JOIN unidade_medida u ON u.id_unidade_medida = cr.fk_unidade_medida_id_unidade_medida
      WHERE cr.fk_classe_legislacao_id_classe_legislacao = $1 AND cr.fk_ensaio_id_ensaio = $2
        AND (cr.fk_origem_amostra_id_origem = $3 OR cr.fk_origem_amostra_id_origem IS NULL)
      ORDER BY cr.fk_origem_amostra_id_origem IS NULL, cr.id_criterio
      LIMIT 1`, [idClasse, idEnsaio, idOrigem]);
  return r.rows[0] || null;
}

/** Calcula (sem gravar) as avaliações de um contexto já carregado. */
async function calcular(ctx, executor = { query }) {
  const linhas = [];
  for (const leg of ctx.legislacoes) {
    for (const res of ctx.resultados) {
      const criterio = await buscarCriterio(executor, leg.id_classe_legislacao, res.fk_ensaio_id_ensaio, ctx.relatorio.id_origem);
      const dataRef = res.data_inicio_ensaio || ctx.relatorio.data_hora_coleta;
      const av = avaliar({ resultado: res, unidadeResultado: res.unidade, criterio, legislacao: leg, dataReferencia: dataRef });
      linhas.push({
        id_resultado: res.id_resultado,
        id_ensaio: res.fk_ensaio_id_ensaio,
        codigo_ensaio: res.codigo_ensaio,
        ensaio: res.ensaio,
        resultado_original: res.resultado_original,
        unidade_resultado: res.unidade,
        status_resultado: res.status_resultado,
        limite_quantificacao: res.limite_quantificacao,
        id_legislacao: leg.id_legislacao,
        legislacao: leg.nome_legislacao,
        classe: leg.nome_classe,
        ordem: leg.ordem,
        id_criterio: criterio ? criterio.id_criterio : null,
        limite_min_aplicado: criterio ? criterio.valor_min_permitido : null,
        limite_max_aplicado: criterio ? criterio.valor_max_permitido : null,
        unidade_aplicada: criterio ? criterio.unidade : null,
        fonte_criterio: criterio ? criterio.texto_detalhado : null,
        parecer_favoravel: criterio ? criterio.parecer_favoravel : null,
        parecer_desfavoravel: criterio ? criterio.parecer_desfavoravel : null,
        ...av,
      });
    }
  }
  return linhas;
}

/** Avalia e grava. Retorna avaliações + parecer sugerido. */
async function avaliarRelatorio(idRelatorio, { gravar = true, forcar = false } = {}) {
  const executar = async (executor) => {
    const ctx = await carregarContexto(idRelatorio, executor);
    if (!ctx.legislacoes.length) throw new ErroNegocio(422, 'Selecione ao menos uma legislação e classe antes de avaliar.');
    if (!ctx.resultados.length) throw new ErroNegocio(422, 'A amostra não possui resultados lançados.');
    if (ctx.relatorio.status_relatorio === 'LIBERADO' && gravar && !forcar) throw new ErroNegocio(409, 'Relatório já liberado: a avaliação não pode ser refeita.');
    const linhas = await calcular(ctx, executor);
    if (gravar) {
      await executor.query('DELETE FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = $1', [idRelatorio]);
      for (const l of linhas) {
        await executor.query(
          `INSERT INTO avaliacao_conformidade (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao, fk_resultado_id_resultado,
               fk_criterio_id_criterio, situacao, em_alarme, valor_comparado, limite_min_aplicado, limite_max_aplicado,
               unidade_aplicada, justificativa)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [idRelatorio, l.id_legislacao, l.id_resultado, l.id_criterio, l.situacao, l.em_alarme, l.valor_comparado,
            l.limite_min_aplicado, l.limite_max_aplicado, l.unidade_aplicada, l.justificativa]);
      }
    }
    return { ctx, linhas };
  };
  const { ctx, linhas } = gravar ? await transaction(executar) : await executar({ query });
  const parecer = gerarParecer(linhas, ctx.legislacoes.length);
  return { linhas, parecer, legislacoes: ctx.legislacoes, pendentesValidacao: ctx.resultados.filter((r) => r.status_resultado !== 'VALIDADO').length };
}

/** Avaliações já gravadas (para relatórios liberados: o que foi efetivamente usado). */
async function avaliacoesGravadas(idRelatorio) {
  const r = await query(
    `SELECT av.*, e.codigo_ensaio, e.descricao AS ensaio, res.resultado_original, res.status_resultado,
            res.limite_quantificacao, u.sigla AS unidade_resultado, l.nome_legislacao AS legislacao,
            cl.nome_classe AS classe, c.ordem, cr.texto_detalhado AS fonte_criterio,
            cr.parecer_favoravel, cr.parecer_desfavoravel
       FROM avaliacao_conformidade av
       JOIN resultado_ensaio res ON res.id_resultado = av.fk_resultado_id_resultado
       JOIN ensaio e ON e.id_ensaio = res.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       JOIN contem c ON c.fk_relatorio_id_relatorio = av.fk_relatorio_id_relatorio AND c.fk_legislacao_id_legislacao = av.fk_legislacao_id_legislacao
       JOIN legislacao l ON l.id_legislacao = av.fk_legislacao_id_legislacao
       JOIN classe_legislacao cl ON cl.id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
       LEFT JOIN criterio_regulatorio cr ON cr.id_criterio = av.fk_criterio_id_criterio
      WHERE av.fk_relatorio_id_relatorio = $1
      ORDER BY e.descricao, c.ordem`, [idRelatorio]);
  const { descreverLimite } = require('./regras-avaliacao');
  return r.rows.map((x) => ({
    ...x,
    id_resultado: x.fk_resultado_id_resultado,
    id_legislacao: x.fk_legislacao_id_legislacao,
    id_criterio: x.fk_criterio_id_criterio,
    limite_texto: x.fk_criterio_id_criterio
      ? (x.limite_min_aplicado === null && x.limite_max_aplicado === null ? x.fonte_criterio : descreverLimite(x.limite_min_aplicado, x.limite_max_aplicado, x.unidade_aplicada))
      : null,
  }));
}

module.exports = { avaliarRelatorio, avaliacoesGravadas, calcular, carregarContexto, buscarCriterio, SITUACOES };
