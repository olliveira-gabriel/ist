// Gráfico de linha da série histórica (SVG). Uma série (sem legenda: o título a nomeia),
// linhas de referência dos limites e marcadores por situação (cor + forma + rótulo no tooltip).
import { h } from '../ui.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...filhos) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const f of filhos) el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  return el;
};
const COR = { serie: '#2a78d6', ok: '#0ca30c', falha: '#d03b3b', atencao: '#b07a00', grade: '#e3e2dc', tinta2: '#52514e', superficie: '#ffffff' };
const fmt = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 4 });

function escala(d0, d1, r0, r1) { return (v) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)); }
function ticks(min, max, n = 5) {
  const passo0 = (max - min) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(passo0));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= passo0) || passo0;
  const out = [];
  for (let v = Math.floor(min / passo) * passo; v <= max + passo / 2; v += passo) out.push(Number(v.toPrecision(10)));
  return out;
}

/** pontos: [{data, valor, censurado, situacao, resultado_original, codigo_interno}] ; limites: {min, max, unidade} */
export function graficoSerie(pontos, { limites = {}, unidade = '', titulo = '' } = {}) {
  const dados = pontos.filter((p) => p.valor !== null && p.valor !== undefined);
  if (!dados.length) return h('p', { class: 'muted' }, 'Sem valores numéricos para desenhar o gráfico.');
  const L = 860, A = 310, m = { e: 58, d: 96, t: 28, b: 38 };
  const xs = dados.map((p) => new Date(p.data).getTime());
  const vals = dados.map((p) => p.valor);
  const refs = [limites.max, limites.min && limites.min > 0 ? limites.min : null].filter((v) => v !== null && v !== undefined);
  let yMin = Math.min(0, ...vals, ...refs), yMax = Math.max(...vals, ...refs);
  yMax += (yMax - yMin) * 0.08 || 1;
  const tk = ticks(yMin, yMax);
  yMin = Math.min(yMin, tk[0]); yMax = Math.max(yMax, tk[tk.length - 1]);
  const x = escala(Math.min(...xs), Math.max(...xs), m.e + 10, L - m.d);
  const y = escala(yMin, yMax, A - m.b, m.t);

  const svg = s('svg', { viewBox: `0 0 ${L} ${A}`, role: 'img', 'aria-label': `${titulo}: ${dados.length} resultados. Tabela com os mesmos dados abaixo.` });
  // grade e eixo Y
  for (const v of tk) {
    svg.append(s('line', { x1: m.e, x2: L - m.d, y1: y(v), y2: y(v), stroke: COR.grade, 'stroke-width': 1 }));
    svg.append(s('text', { x: m.e - 8, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: COR.tinta2 }, fmt(v)));
  }
  svg.append(s('text', { x: m.e - 8, y: 12, 'text-anchor': 'end', 'font-size': 11, fill: COR.tinta2 }, unidade || ''));
  // eixo X: datas (no máximo ~8 rótulos)
  const passoX = Math.max(1, Math.ceil(dados.length / 8));
  dados.forEach((p, i) => {
    if (i % passoX && i !== dados.length - 1) return;
    const d = String(p.data).slice(0, 10).split('-');
    svg.append(s('text', { x: x(xs[i]), y: A - m.b + 18, 'text-anchor': 'middle', 'font-size': 11, fill: COR.tinta2 }, `${d[2]}/${d[1]}/${d[0].slice(2)}`));
  });
  // linhas de referência dos limites (rótulo direto à direita)
  const ref = (v, rot) => {
    svg.append(s('line', { x1: m.e, x2: L - m.d, y1: y(v), y2: y(v), stroke: COR.falha, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
    svg.append(s('text', { x: L - m.d + 6, y: y(v) + 4, 'font-size': 11, fill: COR.tinta2 }, `${rot} ${fmt(v)}`));
  };
  if (limites.max !== null && limites.max !== undefined) ref(limites.max, 'VMP máx.');
  if (limites.min) ref(limites.min, 'VMP mín.');
  // linha da série (2px)
  svg.append(s('path', { d: dados.map((p, i) => `${i ? 'L' : 'M'}${x(xs[i])},${y(p.valor)}`).join(' '), fill: 'none', stroke: COR.serie, 'stroke-width': 2, 'stroke-linejoin': 'round' }));

  const wrap = h('div', { class: 'grafico' });
  const tip = h('div', { class: 'tooltip', hidden: true });
  const guia = s('line', { y1: m.t, y2: A - m.b, stroke: COR.tinta2, 'stroke-width': 1, opacity: 0 });
  svg.append(guia);
  // marcadores: ≥ 8px, anel da cor da superfície; não atende = quadrado vermelho; "<LQ" = vazado
  dados.forEach((p, i) => {
    const cx = x(xs[i]), cy = y(p.valor);
    const cor = p.situacao === 'NAO_ATENDE' ? COR.falha : p.situacao === 'INCONCLUSIVO' ? COR.atencao : COR.serie;
    const mk = p.situacao === 'NAO_ATENDE'
      ? s('rect', { x: cx - 5, y: cy - 5, width: 10, height: 10, fill: cor, stroke: COR.superficie, 'stroke-width': 2 })
      : s('circle', { cx, cy, r: 5, fill: p.censurado ? COR.superficie : cor, stroke: p.censurado ? cor : COR.superficie, 'stroke-width': 2 });
    svg.append(mk);
  });
  // camada de interação: faixas verticais maiores que o marcador
  dados.forEach((p, i) => {
    const cx = x(xs[i]);
    const prev = i ? x(xs[i - 1]) : m.e, next = i < dados.length - 1 ? x(xs[i + 1]) : L - m.d;
    const alvo = s('rect', { x: (prev + cx) / 2, y: m.t, width: Math.max(8, (next - prev) / 2), height: A - m.t - m.b, fill: 'transparent', tabindex: 0 });
    const mostrar = () => {
      guia.setAttribute('x1', cx); guia.setAttribute('x2', cx); guia.setAttribute('opacity', 0.35);
      const sit = { ATENDE: '✓ Atende', NAO_ATENDE: '✕ Não atende', INCONCLUSIVO: '? Inconclusivo', NAO_AVALIADO: '– Não avaliado' }[p.situacao] || 'sem legislação escolhida';
      tip.replaceChildren(h('strong', {}, `${p.resultado_original} ${unidade || ''}`), h('br'),
        `Coleta ${String(p.data).slice(0, 10).split('-').reverse().join('/')}`, h('br'), `Amostra ${p.codigo_interno}`, h('br'), sit);
      tip.hidden = false;
      const px = (cx / L) * wrap.clientWidth;
      tip.style.left = `${Math.min(px + 12, wrap.clientWidth - 180)}px`;
      tip.style.top = `${(y(p.valor) / A) * wrap.clientHeight - 10}px`;
    };
    const ocultar = () => { tip.hidden = true; guia.setAttribute('opacity', 0); };
    alvo.addEventListener('mouseenter', mostrar); alvo.addEventListener('focus', mostrar);
    alvo.addEventListener('mouseleave', ocultar); alvo.addEventListener('blur', ocultar);
    svg.append(alvo);
  });
  wrap.append(svg, tip);
  return wrap;
}
