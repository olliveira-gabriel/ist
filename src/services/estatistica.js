'use strict';
/**
 * Estatística da análise histórica (funções puras).
 * Métodos usuais em monitoramento ambiental:
 *  - Mann-Kendall (tendência monotônica, não paramétrico) com aproximação normal;
 *  - inclinação de Sen (magnitude da tendência, por mês);
 *  - escore z do último valor contra a média e o desvio-padrão dos anteriores
 *    (regra de 3 sigmas das cartas de controle de Shewhart).
 */

const DIA_MS = 86400000;

function media(xs) { return xs.reduce((a, b) => a + b, 0) / xs.length; }
function desvioPadrao(xs) {
  if (xs.length < 2) return null;
  const m = media(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}
function mediana(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

// Função de distribuição normal padrão (aproximação de Abramowitz-Stegun 26.2.17).
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

/**
 * Mann-Kendall com correção para empates.
 * @param {number[]} ys valores em ordem cronológica
 */
function mannKendall(ys) {
  const n = ys.length;
  let s = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) s += Math.sign(ys[j] - ys[i]);
  const grupos = new Map();
  for (const y of ys) grupos.set(y, (grupos.get(y) || 0) + 1);
  let correcao = 0;
  for (const t of grupos.values()) if (t > 1) correcao += t * (t - 1) * (2 * t + 5);
  const variancia = (n * (n - 1) * (2 * n + 5) - correcao) / 18;
  const z = variancia === 0 ? 0 : s > 0 ? (s - 1) / Math.sqrt(variancia) : s < 0 ? (s + 1) / Math.sqrt(variancia) : 0;
  const p = z === 0 ? 1 : Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z)))));
  const tau = s / ((n * (n - 1)) / 2);
  return { s, variancia, z, p, tau };
}

/** Inclinação de Sen em unidades por mês (30 dias). */
function inclinacaoSen(pontos) {
  const inclinacoes = [];
  for (let i = 0; i < pontos.length - 1; i++) {
    for (let j = i + 1; j < pontos.length; j++) {
      const dt = (new Date(pontos[j].data) - new Date(pontos[i].data)) / (30 * DIA_MS);
      if (dt > 0) inclinacoes.push((pontos[j].valor - pontos[i].valor) / dt);
    }
  }
  return inclinacoes.length ? mediana(inclinacoes) : null;
}

module.exports = { media, desvioPadrao, mediana, normalCdf, mannKendall, inclinacaoSen };
