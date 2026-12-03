'use strict';
/**
 * Regras puras da avaliação regulatória (sem acesso a banco).
 * Fonte das regras: RF-04 (Entregável Aula 02), UC14, listas do UltraLIMS.
 * Documentação: docs/regras-de-negocio.md (RN-AV-01 a RN-AV-12).
 */

const SITUACOES = Object.freeze({
  ATENDE: 'ATENDE',
  NAO_ATENDE: 'NAO_ATENDE',
  INCONCLUSIVO: 'INCONCLUSIVO',
  NAO_AVALIADO: 'NAO_AVALIADO',
});

const QUALITATIVOS = {
  ausente: 0, 'ausência': 0, ausencia: 0, aus: 0, 'não detectado': 0,
  presente: 1, 'presença': 1, presenca: 1, pres: 1,
};

/**
 * Interpreta o texto do resultado como registrado pelo laboratório.
 * "<5,00" -> { operador: '<', valor: 5 }   (abaixo do limite de quantificação)
 * "68,4"  -> { operador: '=', valor: 68.4 }
 * "Ausente" -> { operador: null, valor: null, qualitativo: 0 }
 */
function interpretarResultado(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return { valido: false, erro: 'Resultado vazio.' };
  const qual = QUALITATIVOS[t.toLowerCase()];
  if (qual !== undefined) return { valido: true, operador: null, valor: null, qualitativo: qual };
  const m = t.match(/^(<=|>=|<|>|=)?\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!m) return { valido: false, erro: `Resultado "${t}" não é numérico nem Ausente/Presente.` };
  return { valido: true, operador: m[1] || '=', valor: Number(m[2].replace(',', '.')), qualitativo: null };
}

// Conversão apenas entre unidades de concentração mássica por volume (fatores físicos exatos).
const FATOR_PARA_MG_L = { 'g/L': 1000, 'mg/L': 1, 'µg/L': 0.001, 'ug/L': 0.001, 'ng/L': 0.000001 };

function normalizarSigla(s) {
  return s === null || s === undefined || s === '' ? null : String(s).trim();
}

/** Converte valor entre unidades. Retorna { ok, valor } ou { ok:false, motivo }. */
function converterUnidade(valor, de, para) {
  const a = normalizarSigla(de), b = normalizarSigla(para);
  if (a === b) return { ok: true, valor };
  if (a === null || b === null) {
    return { ok: false, motivo: `unidade do resultado (${a ?? 'sem unidade'}) diferente da unidade do limite (${b ?? 'sem unidade'})` };
  }
  if (FATOR_PARA_MG_L[a] && FATOR_PARA_MG_L[b]) {
    const convertido = (valor * FATOR_PARA_MG_L[a]) / FATOR_PARA_MG_L[b];
    return { ok: true, valor: Number(convertido.toPrecision(12)), convertido: true };
  }
  return { ok: false, motivo: `não há conversão definida de ${a} para ${b}` };
}

const fmt = (v) => (v === null || v === undefined ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 6 }));

/** Texto do limite no estilo do UltraLIMS ("de 5 a 9", "até 20", "mín. 0,2"). */
function descreverLimite(min, max, unidade) {
  const u = unidade ? ` ${unidade}` : '';
  const temMin = min !== null && min !== undefined && Number(min) !== 0;
  const temMax = max !== null && max !== undefined;
  if (temMin && temMax) return `de ${fmt(min)} a ${fmt(max)}${u}`;
  if (temMax) return `até ${fmt(max)}${u}`;
  if (temMin) return `mín. ${fmt(min)}${u}`;
  return 'sem limite numérico';
}

function legislacaoVigente(legislacao, dataReferencia) {
  if (!dataReferencia) return true;
  const d = String(dataReferencia).slice(0, 10);
  if (legislacao.data_inicio_vigencia && d < String(legislacao.data_inicio_vigencia).slice(0, 10)) return false;
  if (legislacao.data_fim_vigencia && d > String(legislacao.data_fim_vigencia).slice(0, 10)) return false;
  return true;
}

/**
 * Avalia UM resultado contra UM critério (ou ausência de critério).
 * @param {object} p
 *  resultado: { resultado_original, operador_resultado, valor_numerico, limite_quantificacao }
 *  unidadeResultado: sigla da unidade de trabalho do ensaio (ou null)
 *  criterio: { valor_min_permitido, valor_max_permitido, valor_min_alarme, valor_max_alarme, unidade, texto_detalhado } | null
 *  legislacao: { nome_legislacao, data_inicio_vigencia, data_fim_vigencia }
 *  dataReferencia: data do ensaio (ou da coleta)
 * @returns {{situacao, em_alarme, valor_comparado, justificativa, limite_texto}}
 */
function avaliar({ resultado, unidadeResultado, criterio, legislacao, dataReferencia }) {
  const base = { em_alarme: false, valor_comparado: null, limite_texto: null };

  if (legislacao && !legislacaoVigente(legislacao, dataReferencia)) {
    return { ...base, situacao: SITUACOES.NAO_AVALIADO,
      justificativa: `Legislação fora de vigência na data de referência (${String(dataReferencia).slice(0, 10)}).` };
  }
  if (!criterio) {
    return { ...base, situacao: SITUACOES.NAO_AVALIADO,
      justificativa: 'Não há critério cadastrado para este ensaio na legislação, classe e origem da amostra.' };
  }

  const min = criterio.valor_min_permitido ?? null;
  const max = criterio.valor_max_permitido ?? null;
  const limiteTexto = descreverLimite(min, max, criterio.unidade);
  const comLimite = { ...base, limite_texto: limiteTexto };

  if (min === null && max === null) {
    return { ...comLimite, limite_texto: criterio.texto_detalhado || limiteTexto, situacao: SITUACOES.INCONCLUSIVO,
      justificativa: 'O critério não tem limite numérico (ex.: limite condicional a eficiência de remoção); requer avaliação do responsável técnico.' };
  }

  // Interpreta o resultado (texto original prevalece quando operador/valor não foram gravados)
  let operador = resultado.operador_resultado ?? null;
  let valor = resultado.valor_numerico ?? null;
  let qualitativo = null;
  if (valor === null) {
    const r = interpretarResultado(resultado.resultado_original);
    if (!r.valido) return { ...comLimite, situacao: SITUACOES.INCONCLUSIVO, justificativa: r.erro };
    operador = r.operador; valor = r.valor; qualitativo = r.qualitativo;
  }

  // Resultado qualitativo (Ausente/Presente): a lista codifica "ausência" como máximo 0,000001.
  if (qualitativo !== null) {
    if (!String(criterio.unidade || '').toLowerCase().startsWith('aus/pres')) {
      return { ...comLimite, situacao: SITUACOES.INCONCLUSIVO,
        justificativa: 'Resultado qualitativo (Ausente/Presente) para um critério quantitativo.' };
    }
    const atende = (min === null || qualitativo >= min) && (max === null || qualitativo <= max);
    return { ...comLimite, limite_texto: 'Ausência em 100 mL', valor_comparado: qualitativo,
      situacao: atende ? SITUACOES.ATENDE : SITUACOES.NAO_ATENDE,
      justificativa: atende ? 'Resultado "Ausente", conforme exigido.' : 'Resultado "Presente"; o critério exige ausência.' };
  }

  const conv = converterUnidade(valor, unidadeResultado, criterio.unidade);
  if (!conv.ok) {
    return { ...comLimite, situacao: SITUACOES.INCONCLUSIVO, justificativa: `Unidades incompatíveis: ${conv.motivo}.` };
  }
  const v = conv.valor;
  const notaConv = conv.convertido ? ` (convertido de ${fmt(valor)} ${unidadeResultado})` : '';
  const out = { ...comLimite, valor_comparado: v };

  // Resultado abaixo do LQ ("<LQ"): o valor verdadeiro é menor que v.
  if (operador === '<' || operador === '<=') {
    if (min !== null && min > 0) {
      if (v <= min) return { ...out, situacao: SITUACOES.NAO_ATENDE, justificativa: `Resultado < ${fmt(v)}${notaConv}, abaixo do mínimo permitido (${fmt(min)}).` };
      return { ...out, situacao: SITUACOES.INCONCLUSIVO, justificativa: `Resultado < ${fmt(v)}${notaConv}: o limite de quantificação é maior que o mínimo permitido (${fmt(min)}); não é possível concluir.` };
    }
    if (max !== null && v > max) {
      return { ...out, situacao: SITUACOES.INCONCLUSIVO, justificativa: `Resultado < ${fmt(v)}${notaConv}: o limite de quantificação é maior que o máximo permitido (${fmt(max)}); não é possível concluir.` };
    }
    return { ...out, situacao: SITUACOES.ATENDE, justificativa: `Resultado < ${fmt(v)}${notaConv}, dentro do limite (${limiteTexto}).` };
  }
  // Resultado acima da faixa de trabalho (">X"): o valor verdadeiro é maior que v.
  if (operador === '>' || operador === '>=') {
    if (max !== null && v >= max) return { ...out, situacao: SITUACOES.NAO_ATENDE, justificativa: `Resultado > ${fmt(v)}${notaConv}, acima do máximo permitido (${fmt(max)}).` };
    if (max !== null) return { ...out, situacao: SITUACOES.INCONCLUSIVO, justificativa: `Resultado > ${fmt(v)}${notaConv}: não é possível concluir em relação ao máximo (${fmt(max)}).` };
    if (min !== null && v >= min) return { ...out, situacao: SITUACOES.ATENDE, justificativa: `Resultado > ${fmt(v)}${notaConv}, acima do mínimo exigido (${fmt(min)}).` };
    return { ...out, situacao: SITUACOES.INCONCLUSIVO, justificativa: `Resultado > ${fmt(v)}${notaConv}: não é possível concluir.` };
  }

  // Valor numérico exato: limites inclusivos ("até X" admite X).
  const abaixo = min !== null && v < min;
  const acima = max !== null && v > max;
  if (abaixo || acima) {
    return { ...out, situacao: SITUACOES.NAO_ATENDE,
      justificativa: `Resultado ${fmt(v)}${notaConv} ${acima ? `acima do máximo permitido (${fmt(max)})` : `abaixo do mínimo permitido (${fmt(min)})`}.` };
  }
  const alarmeMin = criterio.valor_min_alarme ?? null;
  const alarmeMax = criterio.valor_max_alarme ?? null;
  const emAlarme = (alarmeMin !== null && v < alarmeMin) || (alarmeMax !== null && v > alarmeMax);
  return { ...out, situacao: SITUACOES.ATENDE, em_alarme: emAlarme,
    justificativa: `Resultado ${fmt(v)}${notaConv} dentro do limite (${limiteTexto})${emAlarme ? '; ATENÇÃO: fora da faixa de alarme' : ''}.` };
}

module.exports = { SITUACOES, interpretarResultado, converterUnidade, descreverLimite, legislacaoVigente, avaliar };
