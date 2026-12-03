// Análise histórica por ponto de coleta e ensaio (UC18) e registro de alertas (UC19).
import { api, qs } from '../api.js';
import { h, limpar, tabela, toast, cabecalho, fmtData, fmtNum, seloSituacao, seloStatus, carregando, caixaErro } from '../ui.js';
import { graficoSerie } from './grafico.js';

const ROTULO_TIPO = { TENDENCIA: 'Tendência', RECORRENCIA: 'Recorrência', DESVIO: 'Desvio', MUDANCA_RELEVANTE: 'Mudança relevante' };

export async function render(el, { params }) {
  const [pontos, classes] = await Promise.all([api.get('/pontos'), api.get('/legislacoes/classes')]);
  const selPonto = h('select', { id: 'h-ponto' }, h('option', { value: '' }, 'Selecione o ponto...'),
    pontos.map((p) => h('option', { value: p.id_ponto_coleta }, `${p.razao_social} — ${p.codigo_ponto} (${p.nome_ponto})`)));
  const selEnsaio = h('select', { id: 'h-ensaio', disabled: true }, h('option', { value: '' }, '—'));
  const selClasse = h('select', { id: 'h-classe' }, h('option', { value: '' }, 'Nenhuma (só estatística)'),
    classes.map((c) => h('option', { value: c.id_classe_legislacao }, `${c.nome_legislacao} — ${c.nome_classe}`)));
  const de = h('input', { type: 'date', id: 'h-de' });
  const ate = h('input', { type: 'date', id: 'h-ate' });
  const botao = h('button', { class: 'btn btn-primario', disabled: true }, 'Analisar');
  const area = h('div');

  const carregarEnsaios = async (ensaioInicial) => {
    selEnsaio.disabled = true;
    botao.disabled = true;
    if (!selPonto.value) { limpar(selEnsaio, h('option', { value: '' }, '—')); return; }
    const r = await api.get(`/historico/ensaios?ponto=${selPonto.value}`);
    limpar(selEnsaio, r.ensaios.length ? null : h('option', { value: '' }, 'Sem resultados neste ponto'),
      r.ensaios.map((e) => h('option', { value: e.id_ensaio }, `${e.descricao} (${e.qtd} resultado${e.qtd > 1 ? 's' : ''})`)));
    if (ensaioInicial) selEnsaio.value = ensaioInicial;
    if (r.classe_sugerida && !params.classe) selClasse.value = String(r.classe_sugerida);
    selEnsaio.disabled = !r.ensaios.length;
    botao.disabled = !r.ensaios.length;
  };

  const filtros = () => ({ ponto: selPonto.value, ensaio: selEnsaio.value, classe: selClasse.value, de: de.value, ate: ate.value });
  const analisar = async () => {
    if (!selPonto.value || !selEnsaio.value) return;
    history.replaceState(null, '', `#/historico${qs(filtros())}`);
    limpar(area, carregando('Analisando a série...'));
    try { limpar(area, ...(await desenhar(filtros(), analisar))); } catch (e) { limpar(area, caixaErro(e)); }
  };
  selPonto.addEventListener('change', () => carregarEnsaios());
  botao.addEventListener('click', analisar);

  const campo = (rot, id, ctrl) => h('div', { class: 'campo' }, h('label', { for: id }, rot), ctrl);
  limpar(el,
    cabecalho('Histórico de resultados', 'Série do mesmo ensaio no mesmo ponto de coleta: tendência, recorrência fora do limite e desvios.'),
    h('section', { class: 'cartao' }, h('div', { class: 'filtros', style: 'margin:0' },
      h('div', { class: 'campo', style: 'flex:2;min-width:260px' }, h('label', { for: 'h-ponto' }, 'Ponto de coleta'), selPonto),
      h('div', { class: 'campo', style: 'flex:2;min-width:220px' }, h('label', { for: 'h-ensaio' }, 'Ensaio'), selEnsaio),
      h('div', { class: 'campo', style: 'flex:2;min-width:220px' }, h('label', { for: 'h-classe' }, 'Comparar com (legislação — classe)'), selClasse),
      campo('De', 'h-de', de), campo('Até', 'h-ate', ate), botao)),
    area);

  if (params.ponto) {
    selPonto.value = params.ponto;
    if (params.classe) selClasse.value = params.classe;
    de.value = params.de || ''; ate.value = params.ate || '';
    await carregarEnsaios(params.ensaio);
    if (selEnsaio.value) await analisar();
  } else {
    area.append(h('p', { class: 'nota' }, 'Escolha um ponto de coleta e um ensaio. Para avaliar recorrência fora do limite, escolha também a legislação e a classe.'));
  }
}

async function desenhar(f, reanalisar) {
  const r = await api.get(`/historico${qs(f)}`);
  const an = r.analise;
  const pontos = r.pontos;
  const unidade = pontos[0] ? pontos[0].unidade : '';
  const limiteRef = [...pontos].reverse().find((p) => p.limite_max !== null || p.limite_min !== null);
  const titulo = pontos.length ? `${(await nomeEnsaio(f))} — ${pontos.length} resultado(s)` : 'Sem resultados';

  if (!pontos.length) return [h('p', { class: 'nota' }, 'Não há resultados deste ensaio neste ponto no período informado.')];

  const blocoAlertas = h('section', { class: 'cartao' },
    h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Padrões históricos detectados'),
      an.alertas.length ? h('button', { class: 'btn btn-primario', onclick: async (ev) => {
        ev.currentTarget.disabled = true;
        try {
          const out = await api.post('/historico/alertas', f);
          toast(out.mensagem);
          window.dispatchEvent(new Event('alertas-mudaram'));
          reanalisar();
        } catch (e) { toast(e.message, 'erro'); ev.currentTarget.disabled = false; }
      } }, 'Registrar alertas') : null),
    an.alertas.length
      ? tabela([
        { titulo: 'Tipo', render: (a) => ROTULO_TIPO[a.tipo_alerta] },
        { titulo: 'Severidade', render: (a) => seloStatus(a.severidade) },
        { titulo: 'Descrição', campo: 'descricao' },
      ], an.alertas)
      : h('p', { class: 'muted' }, 'Nenhum padrão histórico relevante com os parâmetros atuais.'),
    an.limitacoes.length ? h('div', { class: 'nota', style: 'margin-top:10px' }, h('strong', {}, 'Limitações da análise: '), h('ul', { style: 'margin:4px 0 0 18px;padding:0' }, an.limitacoes.map((l) => h('li', {}, l)))) : null);

  const e = an.estatisticas;
  const t = an.tendencia;
  const blocoEst = h('section', { class: 'cartao' }, h('h2', {}, 'Estatísticas da série'),
    h('dl', { class: 'dados' },
      ...[['Resultados', `${an.n} (${an.n_numericos} numéricos, ${an.n_censurados} abaixo do LQ)`],
        ['Mínimo / máximo', e ? `${fmtNum(e.minimo, 4)} / ${fmtNum(e.maximo, 4)} ${unidade || ''}` : '—'],
        ['Média ± desvio-padrão', e ? `${fmtNum(e.media, 3)} ± ${e.desvio_padrao === null ? '—' : fmtNum(e.desvio_padrao, 3)}` : '—'],
        ['Tendência (Mann-Kendall)', t ? `${t.direcao === 'SEM_TENDENCIA' ? 'sem tendência significativa' : t.direcao === 'AUMENTO' ? 'aumento' : 'diminuição'} · ${t.p < 0.001 ? 'p < 0,001' : `p = ${fmtNum(t.p, 3)}`}` : 'dados insuficientes'],
        ['Inclinação de Sen', t && t.inclinacao_por_mes !== null ? `${fmtNum(t.inclinacao_por_mes, 3)} ${unidade || ''}/mês` : '—'],
        ['Último vs. anteriores (z)', an.desvio && an.desvio.z !== null ? `${fmtNum(an.desvio.z, 2)} desvios-padrão (limiar ${an.desvio.limiar_z})` : '—'],
        ['Fora do limite', an.recorrencia ? `${an.recorrencia.nao_atende} de ${an.recorrencia.avaliados} avaliados` : 'escolha a legislação'],
        ['Comparado com', r.legislacao ? `${r.legislacao.nome_legislacao} — ${r.legislacao.nome_classe}` : 'nenhuma legislação']]
        .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    h('p', { class: 'muted pequeno', style: 'margin-top:10px' }, `Parâmetros: tendência com ≥ ${an.parametros.minPontosTendencia} valores e p < ${an.parametros.alfaTendencia}; desvio com ≥ ${an.parametros.minPontosDesvio} valores anteriores e |z| ≥ ${an.parametros.zDesvio}; recorrência com ≥ ${an.parametros.minRecorrencia} resultados fora do limite. Valores "<LQ" entram na série, mas não nos cálculos estatísticos.`));

  return [
    h('section', { class: 'cartao' },
      h('div', { class: 'cartao-titulo' }, h('h2', {}, titulo), h('span', { class: 'muted pequeno' }, '■ vermelho = não atende · ○ vazado = abaixo do LQ')),
      graficoSerie(pontos, { limites: limiteRef ? { min: limiteRef.limite_min, max: limiteRef.limite_max } : {}, unidade, titulo })),
    blocoAlertas,
    blocoEst,
    h('section', { class: 'cartao' }, h('h2', {}, 'Resultados da série'),
      tabela([
        { titulo: 'Coleta', render: (p) => fmtData(p.data) },
        { titulo: 'Amostra', render: (p) => h('a', { href: `#/amostras/${p.id_amostra}` }, String(p.codigo_interno)) },
        { titulo: 'Resultado', classe: 'num', render: (p) => h('strong', {}, p.resultado_original) },
        { titulo: 'Unidade', campo: 'unidade' },
        { titulo: 'Origem', campo: 'origem' },
        { titulo: 'Limite', render: (p) => (p.limite_max !== null || p.limite_min !== null ? `${p.limite_min ? `mín. ${fmtNum(p.limite_min)} ` : ''}${p.limite_max !== null ? `máx. ${fmtNum(p.limite_max)}` : ''} ${p.unidade_limite || ''}` : '—') },
        { titulo: 'Situação', render: (p) => (p.situacao ? seloSituacao(p.situacao) : '—') },
        { titulo: 'Validação', render: (p) => seloStatus(p.status_resultado) },
      ], [...pontos].reverse())),
  ];
}

let cacheEnsaios = null;
async function nomeEnsaio(f) {
  if (!cacheEnsaios || cacheEnsaios.ponto !== f.ponto) cacheEnsaios = { ponto: f.ponto, dados: (await api.get(`/historico/ensaios?ponto=${f.ponto}`)).ensaios };
  const e = cacheEnsaios.dados.find((x) => String(x.id_ensaio) === String(f.ensaio));
  return e ? e.descricao : 'Ensaio';
}
