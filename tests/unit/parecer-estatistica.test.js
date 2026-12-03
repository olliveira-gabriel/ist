'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gerarParecer } = require('../../src/services/parecer');
const est = require('../../src/services/estatistica');
const { analisar } = require('../../src/services/historico');

const av = (ensaio, situacao, legislacao = 'CONSEMA 299') => ({ ensaio, situacao, legislacao });
const P = { minPontosTendencia: 5, alfaTendencia: 0.05, minPontosDesvio: 4, zDesvio: 3, minRecorrencia: 2 };

test('parecer: todos atendem (texto do exemplo do IST)', () => {
  const p = gerarParecer([av('pH', 'ATENDE'), av('Chumbo', 'ATENDE')]);
  assert.equal(p.texto, 'Os resultados de ensaio atendem às especificações aplicadas neste documento.');
  assert.equal(p.favoravel, true);
});

test('parecer: exceção de um parâmetro, como no slide "Expectativa"', () => {
  const p = gerarParecer([av('pH', 'ATENDE'), av('nitrogênio amoniacal', 'NAO_ATENDE')]);
  assert.equal(p.texto, 'Os resultados de ensaio atendem às especificações aplicadas neste documento, exceto o parâmetro nitrogênio amoniacal.');
  assert.equal(p.favoravel, false);
});

test('parecer: várias legislações identificam onde houve falha; inconclusivos e sem critério são citados', () => {
  const p = gerarParecer([
    av('Fipronil', 'ATENDE', 'GM/MS 888'), av('Fipronil', 'NAO_ATENDE', 'SES 1468'),
    av('pH', 'ATENDE', 'GM/MS 888'), av('pH', 'NAO_AVALIADO', 'SES 1468'),
    av('Benzo(a)pireno', 'INCONCLUSIVO', 'GM/MS 888'), av('Clorofila a', 'NAO_AVALIADO', 'GM/MS 888'),
  ], 2);
  assert.match(p.texto, /exceto o parâmetro Fipronil \(SES 1468\)\./);
  assert.match(p.texto, /O parâmetro Benzo\(a\)pireno não pôde ser avaliado de forma conclusiva/);
  assert.match(p.texto, /Sem critério aplicável cadastrado para: Clorofila a\./);
  assert.deepEqual(p.resumo.atende, ['pH']);
});

test('parecer: nenhum critério aplicável -> não conclui conformidade', () => {
  const p = gerarParecer([av('DQO', 'NAO_AVALIADO')]);
  assert.match(p.texto, /^Não foi possível realizar a avaliação/);
  assert.equal(p.favoravel, null);
});

test('Mann-Kendall: série crescente, decrescente e constante', () => {
  const up = est.mannKendall([1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(up.s, 28);
  assert.ok(up.p < 0.01);
  assert.ok(est.mannKendall([8, 7, 6, 5, 4, 3, 2, 1]).s < 0);
  const plano = est.mannKendall([5, 5, 5, 5, 5]);
  assert.equal(plano.s, 0);
  assert.equal(plano.p, 1);
});

test('inclinação de Sen em unidades por mês', () => {
  const pts = [0, 1, 2, 3].map((i) => ({ data: new Date(Date.UTC(2026, 0, 1) + i * 30 * 86400000).toISOString(), valor: 10 + 2 * i }));
  assert.equal(est.inclinacaoSen(pts), 2);
});

const ponto = (i, valor, situacao = null, extra = {}) => ({
  id_resultado: i, data: `2026-${String(i).padStart(2, '0')}-15`, valor, resultado_original: String(valor), unidade: 'mg/L',
  censurado: false, situacao, limite_max: situacao ? 20 : null, limite_min: null, ...extra,
});

test('histórico insuficiente: informa a limitação e não gera conclusões', () => {
  const a = analisar([ponto(1, 5)], P);
  assert.equal(a.tendencia, null);
  assert.equal(a.alertas.length, 0);
  assert.ok(a.limitacoes.some((l) => /insuficientes para avaliar tendência/.test(l)));
  const vazio = analisar([], P);
  assert.match(vazio.limitacoes[0], /Não há resultados/);
});

test('histórico: tendência, desvio, recorrência e mudança relevante', () => {
  const vals = [8, 11, 10, 14, 18, 22, 19, 26, 31, 68];
  const pts = vals.map((v, i) => ponto(i + 1, v, v > 20 ? 'NAO_ATENDE' : 'ATENDE'));
  const a = analisar(pts, P);
  const tipos = a.alertas.map((x) => x.tipo_alerta).sort();
  assert.deepEqual(tipos, ['DESVIO', 'RECORRENCIA', 'TENDENCIA']);
  assert.equal(a.tendencia.direcao, 'AUMENTO');
  assert.equal(a.recorrencia.nao_atende, 4);
  assert.equal(a.alertas.find((x) => x.tipo_alerta === 'DESVIO').severidade, 'ALTA');

  const mud = analisar([ponto(1, 10, 'ATENDE'), ponto(2, 12, 'ATENDE'), ponto(3, 25, 'NAO_ATENDE')], P);
  assert.equal(mud.mudanca.para, 'NAO_ATENDE');
  assert.ok(mud.alertas.some((x) => x.tipo_alerta === 'MUDANCA_RELEVANTE' && x.severidade === 'ALTA'));
});

test('histórico: valores "<LQ" entram na série mas não nas estatísticas', () => {
  const pts = [ponto(1, 0.3, null, { censurado: true }), ponto(2, 4), ponto(3, 5)];
  const a = analisar(pts, P);
  assert.equal(a.n, 3);
  assert.equal(a.n_censurados, 1);
  assert.equal(a.estatisticas.minimo, 4);
});

test('histórico estável não gera alerta', () => {
  const pts = [7.1, 7.3, 6.9, 7.2, 7.0, 7.4, 7.1, 7.2].map((v, i) => ponto(i + 1, v, 'ATENDE'));
  const a = analisar(pts, P);
  assert.equal(a.alertas.length, 0);
  assert.equal(a.tendencia.direcao, 'SEM_TENDENCIA');
});
