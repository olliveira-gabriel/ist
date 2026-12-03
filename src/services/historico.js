'use strict';
/**
 * Análise histórica por ponto de coleta e ensaio (UC18) e alertas de desvio (UC19).
 * Compatibilidade: a série usa resultados do MESMO ensaio no MESMO ponto; todos os
 * resultados de um ensaio são expressos na unidade de trabalho do ensaio, portanto
 * são comparáveis entre si. Os limites são os da legislação/classe escolhida.
 */
const { query } = require('../db');
const config = require('../config');
const { avaliar, SITUACOES, interpretarResultado } = require('./regras-avaliacao');
const { buscarCriterio } = require('./avaliacao');
const est = require('./estatistica');
const { ErroNegocio } = require('../middleware/erros');

const br = (v, casas = 2) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const dataBr = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
const pBr = (p) => (p < 0.001 ? 'p < 0,001' : `p = ${br(p, 3)}`);

async function serie({ idPonto, idEnsaio, de, ate, idClasse }) {
  const params = [idPonto, idEnsaio];
  let filtro = '';
  if (de) { params.push(de); filtro += ` AND a.data_hora_coleta >= $${params.length}::date`; }
  if (ate) { params.push(ate); filtro += ` AND a.data_hora_coleta < ($${params.length}::date + 1)`; }
  const r = await query(
    `SELECT r.id_resultado, r.resultado_original, r.operador_resultado, r.valor_numerico, r.limite_quantificacao,
            r.status_resultado, r.data_inicio_ensaio, a.id_amostra, a.codigo_interno, a.data_hora_coleta,
            a.fk_origem_amostra_id_origem AS id_origem, o.descricao AS origem, u.sigla AS unidade
       FROM resultado_ensaio r
       JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
       JOIN origem_amostra o ON o.id_origem = a.fk_origem_amostra_id_origem
       JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
      WHERE a.fk_ponto_coleta_id_ponto_coleta = $1 AND r.fk_ensaio_id_ensaio = $2
        AND r.status_resultado <> 'REPROVADO' AND a.status_amostra <> 'CANCELADA' ${filtro}
      ORDER BY a.data_hora_coleta, r.id_resultado`, params);

  let legislacao = null;
  if (idClasse) {
    const l = await query(
      `SELECT l.*, cl.nome_classe FROM legislacao_classe_possui p
         JOIN legislacao l ON l.id_legislacao = p.fk_legislacao_id_legislacao
         JOIN classe_legislacao cl ON cl.id_classe_legislacao = p.fk_classe_legislacao_id_classe_legislacao
        WHERE p.fk_classe_legislacao_id_classe_legislacao = $1`, [idClasse]);
    legislacao = l.rows[0] || null;
  }

  const pontos = [];
  for (const x of r.rows) {
    let criterio = null, avaliacao = null;
    if (legislacao) {
      criterio = await buscarCriterio({ query }, idClasse, idEnsaio, x.id_origem);
      avaliacao = avaliar({ resultado: x, unidadeResultado: x.unidade, criterio, legislacao, dataReferencia: x.data_inicio_ensaio || x.data_hora_coleta });
    }
    let operador = x.operador_resultado, valor = x.valor_numerico;
    if (valor === null) { const i = interpretarResultado(x.resultado_original); operador = i.operador; valor = i.valor; }
    pontos.push({
      id_resultado: x.id_resultado, id_amostra: x.id_amostra, codigo_interno: x.codigo_interno,
      data: x.data_hora_coleta, resultado_original: x.resultado_original, operador, valor, unidade: x.unidade,
      origem: x.origem, status_resultado: x.status_resultado,
      censurado: operador === '<' || operador === '<=' || operador === '>' || operador === '>=',
      situacao: avaliacao ? avaliacao.situacao : null,
      justificativa: avaliacao ? avaliacao.justificativa : null,
      limite_min: criterio ? criterio.valor_min_permitido : null,
      limite_max: criterio ? criterio.valor_max_permitido : null,
      unidade_limite: criterio ? criterio.unidade : null,
    });
  }
  return { pontos, legislacao };
}

/** Análise estatística da série + alertas candidatos (sem gravar). */
function analisar(pontos, p = config.historico) {
  const numericos = pontos.filter((x) => x.valor !== null && !x.censurado);
  const valores = numericos.map((x) => x.valor);
  const ultimo = pontos[pontos.length - 1] || null;
  const out = {
    n: pontos.length,
    n_numericos: numericos.length,
    n_censurados: pontos.filter((x) => x.censurado).length,
    estatisticas: valores.length ? {
      minimo: Math.min(...valores), maximo: Math.max(...valores),
      media: est.media(valores), desvio_padrao: est.desvioPadrao(valores),
    } : null,
    parametros: p,
    tendencia: null, desvio: null, recorrencia: null, mudanca: null,
    limitacoes: [], alertas: [],
  };
  if (!pontos.length) { out.limitacoes.push('Não há resultados para este ponto e ensaio no período.'); return out; }

  // Tendência (Mann-Kendall + Sen)
  if (numericos.length >= p.minPontosTendencia) {
    const mk = est.mannKendall(valores);
    const sen = est.inclinacaoSen(numericos.map((x) => ({ data: x.data, valor: x.valor })));
    const significativa = mk.p < p.alfaTendencia;
    const direcao = !significativa ? 'SEM_TENDENCIA' : mk.s > 0 ? 'AUMENTO' : 'DIMINUICAO';
    out.tendencia = { metodo: 'Mann-Kendall (aproximação normal) + inclinação de Sen', ...mk, significativa, direcao, inclinacao_por_mes: sen };
    if (numericos.length < 10) out.limitacoes.push(`Tendência calculada com ${numericos.length} valores: com menos de 10 pontos o teste tem baixo poder; interpretar com cautela.`);
    if (significativa) {
      const limMax = numericos.some((x) => x.limite_max !== null);
      const limMin = numericos.some((x) => x.limite_min !== null && x.limite_min > 0);
      const rumoAoLimite = (direcao === 'AUMENTO' && limMax) || (direcao === 'DIMINUICAO' && limMin);
      out.alertas.push({
        tipo_alerta: 'TENDENCIA', severidade: rumoAoLimite ? 'MEDIA' : 'BAIXA',
        descricao: `Tendência de ${direcao === 'AUMENTO' ? 'aumento' : 'diminuição'} estatisticamente significativa (Mann-Kendall, ${pBr(mk.p)}; inclinação de Sen ≈ ${sen === null ? '—' : br(sen, 3)} ${ultimo.unidade || ''}/mês)${rumoAoLimite ? ', em direção ao limite aplicável' : ''}.`,
        evidencias: { p: mk.p, s: mk.s, tau: mk.tau, inclinacao_por_mes: sen, n: numericos.length },
      });
    }
  } else {
    out.limitacoes.push(`Dados insuficientes para avaliar tendência: ${numericos.length} valor(es) numérico(s); mínimo ${p.minPontosTendencia}.`);
  }

  // Desvio do último resultado em relação aos anteriores (regra de 3 sigmas)
  if (ultimo && !ultimo.censurado && ultimo.valor !== null) {
    const anteriores = numericos.filter((x) => x.id_resultado !== ultimo.id_resultado).map((x) => x.valor);
    if (anteriores.length >= p.minPontosDesvio) {
      const m = est.media(anteriores), dp = est.desvioPadrao(anteriores);
      const z = dp ? (ultimo.valor - m) / dp : null;
      out.desvio = { media_anteriores: m, desvio_padrao_anteriores: dp, z, limiar_z: p.zDesvio, n_anteriores: anteriores.length };
      if (z !== null && Math.abs(z) >= p.zDesvio) {
        out.alertas.push({
          tipo_alerta: 'DESVIO', severidade: ultimo.situacao === SITUACOES.NAO_ATENDE ? 'ALTA' : 'MEDIA',
          descricao: `Último resultado (${ultimo.resultado_original} ${ultimo.unidade || ''}) está ${br(Math.abs(z), 1)} desvios-padrão ${z > 0 ? 'acima' : 'abaixo'} da média dos ${anteriores.length} anteriores (${br(m)} ${ultimo.unidade || ''}).`,
          evidencias: { z, media: m, desvio_padrao: dp, n: anteriores.length },
        });
      }
    } else {
      out.limitacoes.push(`Dados insuficientes para avaliar desvio do último resultado: ${anteriores.length} valor(es) anterior(es); mínimo ${p.minPontosDesvio}.`);
    }
  }

  // Recorrência e mudança relevante (exigem legislação/classe escolhida)
  const avaliados = pontos.filter((x) => x.situacao === SITUACOES.ATENDE || x.situacao === SITUACOES.NAO_ATENDE);
  if (pontos.some((x) => x.situacao !== null)) {
    const fora = pontos.filter((x) => x.situacao === SITUACOES.NAO_ATENDE);
    out.recorrencia = { nao_atende: fora.length, avaliados: avaliados.length, datas: fora.map((x) => x.data), limiar: p.minRecorrencia };
    if (fora.length >= p.minRecorrencia) {
      out.alertas.push({
        tipo_alerta: 'RECORRENCIA', severidade: ultimo.situacao === SITUACOES.NAO_ATENDE ? 'ALTA' : 'MEDIA',
        descricao: `${fora.length} de ${avaliados.length} resultados avaliados fora do limite no período (coletas de ${fora.map((x) => dataBr(x.data)).join(', ')}).`,
        evidencias: { nao_atende: fora.length, avaliados: avaliados.length, resultados: fora.map((x) => x.id_resultado) },
      });
    }
    if (avaliados.length >= 2) {
      const [a, b] = avaliados.slice(-2);
      if (a.situacao !== b.situacao && b.id_resultado === ultimo.id_resultado) {
        out.mudanca = { de: a.situacao, para: b.situacao };
        out.alertas.push({
          tipo_alerta: 'MUDANCA_RELEVANTE', severidade: b.situacao === SITUACOES.NAO_ATENDE ? 'ALTA' : 'BAIXA',
          descricao: b.situacao === SITUACOES.NAO_ATENDE
            ? `O resultado passou a não atender ao limite (coleta anterior, de ${dataBr(a.data)}, atendia).`
            : `O resultado voltou a atender ao limite (coleta anterior, de ${dataBr(a.data)}, não atendia).`,
          evidencias: { anterior: a.id_resultado, atual: b.id_resultado },
        });
      }
    }
  } else {
    out.limitacoes.push('Escolha uma legislação e classe para avaliar recorrência e mudança de conformidade.');
  }
  return out;
}

async function avaliarHistorico(filtros) {
  if (!filtros.idPonto || !filtros.idEnsaio) throw new ErroNegocio(422, 'Informe o ponto de coleta e o ensaio.');
  const { pontos, legislacao } = await serie(filtros);
  const analise = analisar(pontos);
  return { pontos, legislacao, analise, id_resultado_atual: pontos.length ? pontos[pontos.length - 1].id_resultado : null };
}

/** Grava (ou atualiza) os alertas candidatos vinculados ao resultado mais recente da série. */
async function registrarAlertas(filtros) {
  const h = await avaliarHistorico(filtros);
  const gravados = [];
  for (const a of h.analise.alertas) {
    const r = await query(
      `INSERT INTO alerta_desvio (fk_resultado_id_resultado, tipo_alerta, severidade, descricao, evidencias)
       VALUES ($1,$2,$3,$4,$5::jsonb)
       ON CONFLICT (fk_resultado_id_resultado, tipo_alerta)
       DO UPDATE SET severidade = EXCLUDED.severidade, descricao = EXCLUDED.descricao, evidencias = EXCLUDED.evidencias
       RETURNING *`, [h.id_resultado_atual, a.tipo_alerta, a.severidade, a.descricao, JSON.stringify(a.evidencias)]);
    gravados.push(r.rows[0]);
  }
  return { ...h, alertas_gravados: gravados };
}

module.exports = { serie, analisar, avaliarHistorico, registrarAlertas };
