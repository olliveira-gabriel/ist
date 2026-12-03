'use strict';
/**
 * Testes do motor de avaliação (RF-04), executado no banco (funções ist.* em 08_api_regras.sql).
 * O critério de aceite do RF-04 pede 100% de acerto em casos com faixa de aceitação (pH),
 * máximo único (metais) e resultado abaixo do LQ.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { preparar, desconectar, avaliar, interpretarResultado, converterUnidade, descreverLimite, legislacaoVigente } = require('../regras-sql');

before(preparar);
after(desconectar);

const leg = { nome_legislacao: 'Teste', data_inicio_vigencia: null, data_fim_vigencia: null };
const crit = (min, max, unidade = 'mg/L', extra = {}) => ({ valor_min_permitido: min, valor_max_permitido: max, unidade, ...extra });
const res = async (texto, lq = null) => {
  const i = await interpretarResultado(texto);
  return { resultado_original: texto, operador_resultado: i.operador, valor_numerico: i.valor, limite_quantificacao: lq };
};
const av = async (texto, criterio, unidadeResultado = 'mg/L', extra = {}) =>
  avaliar({ resultado: await res(texto), unidadeResultado, criterio, legislacao: leg, ...extra });
const sit = async (...args) => (await av(...args)).situacao;

test('interpreta resultados com vírgula, operador e qualitativos', async () => {
  assert.deepEqual(await interpretarResultado('7,91'), { valido: true, operador: '=', valor: 7.91, qualitativo: null });
  assert.deepEqual(await interpretarResultado('<5,00'), { valido: true, operador: '<', valor: 5, qualitativo: null });
  assert.deepEqual(await interpretarResultado('> 2400'), { valido: true, operador: '>', valor: 2400, qualitativo: null });
  assert.equal((await interpretarResultado('Ausente')).qualitativo, 0);
  assert.equal((await interpretarResultado('PRESENTE')).qualitativo, 1);
  assert.equal((await interpretarResultado('abc')).valido, false);
  assert.equal((await interpretarResultado('')).valido, false);
});

test('faixa de aceitação (pH 6 a 9): limites inclusivos', async () => {
  const ph = crit(6, 9, null);
  assert.equal(await sit('7,2', ph, null), 'ATENDE');
  assert.equal(await sit('6', ph, null), 'ATENDE');
  assert.equal(await sit('9,0', ph, null), 'ATENDE');
  assert.equal(await sit('5,99', ph, null), 'NAO_ATENDE');
  assert.equal(await sit('9,01', ph, null), 'NAO_ATENDE');
});

test('valor máximo único (metais): igual ao máximo atende, acima não atende', async () => {
  const chumbo = crit(0, 0.01);
  assert.equal(await sit('0,005', chumbo), 'ATENDE');
  assert.equal(await sit('0,01', chumbo), 'ATENDE');
  assert.equal(await sit('0,011', chumbo), 'NAO_ATENDE');
  assert.equal(await sit('68,4', crit(null, 20)), 'NAO_ATENDE');
});

test('resultado abaixo do LQ', async () => {
  assert.equal(await sit('<0,01', crit(0, 0.01)), 'ATENDE', 'LQ igual ao VMP: valor real < VMP');
  assert.equal(await sit('<0,005', crit(0, 0.01)), 'ATENDE');
  assert.equal(await sit('<0,5', crit(0, 0.4, 'µg/L'), 'µg/L'), 'INCONCLUSIVO', 'LQ acima do VMP: não é possível concluir');
  assert.equal(await sit('<0,1', crit(0.2, 5)), 'NAO_ATENDE', 'abaixo do mínimo exigido (ex.: cloro residual)');
  assert.equal(await sit('<0,5', crit(0.2, 5)), 'INCONCLUSIVO', 'LQ acima do mínimo: inconclusivo');
});

test('resultado acima da faixa de trabalho (">")', async () => {
  assert.equal(await sit('>2400', crit(0, 1000)), 'NAO_ATENDE');
  assert.equal(await sit('>10', crit(0, 1000)), 'INCONCLUSIVO');
});

test('sem critério aplicável: nunca conforme, sempre NAO_AVALIADO', async () => {
  const r = await avaliar({ resultado: await res('12'), unidadeResultado: 'mg/L', criterio: null, legislacao: leg });
  assert.equal(r.situacao, 'NAO_AVALIADO');
  assert.match(r.justificativa, /Não há critério/);
});

test('critério sem limite numérico (condicional) fica inconclusivo', async () => {
  const dbo = crit(null, null, 'mg/L', { texto_detalhado: 'Até 120 mg/L ou remoção de 60%' });
  const r = await avaliar({ resultado: await res('42'), unidadeResultado: 'mg/L', criterio: dbo, legislacao: leg });
  assert.equal(r.situacao, 'INCONCLUSIVO');
  assert.equal(r.limite_texto, 'Até 120 mg/L ou remoção de 60%');
});

test('conversão de unidade exata (µg/L ↔ mg/L) e unidade incompatível', async () => {
  assert.equal(await sit('0,2', crit(0, 0.0003), 'µg/L'), 'ATENDE', '0,2 µg/L = 0,0002 mg/L ≤ 0,0003');
  assert.equal(await sit('0,4', crit(0, 0.0003), 'µg/L'), 'NAO_ATENDE');
  assert.equal(await sit('3', crit(0, 5, 'NTU'), 'mg/L'), 'INCONCLUSIVO');
  assert.equal(await sit('3', crit(0, 5, 'NTU'), null), 'INCONCLUSIVO');
  assert.deepEqual(await converterUnidade(500, 'µg/L', 'mg/L'), { ok: true, valor: 0.5, convertido: true });
  assert.equal((await converterUnidade(1, 'ppb', 'µg/L')).ok, false, 'ppb não é convertido automaticamente');
  const r = await av('0,2', crit(0, 0.0003), 'µg/L');
  assert.match(r.justificativa, /convertido de 0,2 µg\/L/);
});

test('resultados qualitativos (ausência/presença em 100 mL)', async () => {
  const pa = crit(0, 0.000001, 'Aus/Pres em 100mL');
  assert.equal(await sit('Ausente', pa, 'Aus/Pres em 100mL'), 'ATENDE');
  assert.equal(await sit('Presente', pa, 'Aus/Pres em 100mL'), 'NAO_ATENDE');
  assert.equal(await sit('Presente', crit(0, 5)), 'INCONCLUSIVO', 'qualitativo contra critério quantitativo');
});

test('limites de alarme marcam resultado conforme próximo do limite', async () => {
  const r = await avaliar({ resultado: await res('18'), unidadeResultado: 'mg/L', criterio: crit(0, 20, 'mg/L', { valor_max_alarme: 16 }), legislacao: leg });
  assert.equal(r.situacao, 'ATENDE');
  assert.equal(r.em_alarme, true);
  const r2 = await avaliar({ resultado: await res('12'), unidadeResultado: 'mg/L', criterio: crit(0, 20, 'mg/L', { valor_max_alarme: 16 }), legislacao: leg });
  assert.equal(r2.em_alarme, false);
});

test('vigência da legislação na data de referência', async () => {
  const l = { nome_legislacao: 'X', data_inicio_vigencia: '2022-01-01', data_fim_vigencia: '2025-12-31' };
  assert.equal(await legislacaoVigente(l, '2024-06-01'), true);
  assert.equal(await legislacaoVigente(l, '2026-01-10'), false);
  const r = await avaliar({ resultado: await res('1'), unidadeResultado: 'mg/L', criterio: crit(0, 5), legislacao: l, dataReferencia: '2026-03-01' });
  assert.equal(r.situacao, 'NAO_AVALIADO');
  assert.match(r.justificativa, /vigência/);
});

test('texto do limite no estilo do UltraLIMS', async () => {
  assert.equal(await descreverLimite(5, 9, null), 'de 5 a 9');
  assert.equal(await descreverLimite(0, 20, 'mg/L'), 'até 20 mg/L');
  assert.equal(await descreverLimite(0.2, null, 'mg/L'), 'mín. 0,2 mg/L');
  assert.equal(await descreverLimite(1000, 1234.5, 'mg/L'), 'de 1.000 a 1.234,5 mg/L');
});
