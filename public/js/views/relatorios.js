// Consulta e emissão de relatórios (UC16, UC17). A visualização é própria para impressão/PDF.
import { api, qs } from '../api.js';
import { h, limpar, tabela, cabecalho, fmtData, fmtDataHora, fmtNum, seloStatus, seloSituacao, carregando } from '../ui.js';

const STATUS = ['EM_ELABORACAO', 'CONFERIDO', 'LIBERADO', 'CANCELADO'];

export async function render(el, { id }) {
  if (id) return visualizar(el, Number(id));
  const status = h('select', { 'aria-label': 'Status' }, h('option', { value: '' }, 'Todos'), STATUS.map((s) => h('option', { value: s }, s.replace('_', ' ').toLowerCase())));
  const busca = h('input', { type: 'search', placeholder: 'Número, cliente ou amostra', 'aria-label': 'Buscar relatório' });
  const lista = h('div', {}, carregando());
  const carregar = async () => {
    const dados = await api.get(`/relatorios${qs({ status: status.value, busca: busca.value })}`);
    limpar(lista, tabela([
      { titulo: 'Número', render: (r) => h('strong', {}, r.numero_relatorio) },
      { titulo: 'Amostra', render: (r) => String(r.codigo_interno) },
      { titulo: 'Cliente / ponto', render: (r) => h('div', {}, r.razao_social, h('div', { class: 'muted pequeno' }, r.nome_ponto)) },
      { titulo: 'Coleta', render: (r) => fmtData(r.data_hora_coleta) },
      { titulo: 'Emissão', render: (r) => fmtData(r.data_emissao) },
      { titulo: 'Aprovação', render: (r) => seloStatus(r.status_aprovacao) },
      { titulo: 'Status', render: (r) => seloStatus(r.status_relatorio) },
    ], dados, { aoClicar: (r) => { location.hash = r.status_relatorio === 'LIBERADO' ? `#/relatorios/${r.id_relatorio}` : `#/conferencia/${r.fk_amostra_id_amostra}`; }, vazio: 'Nenhum relatório encontrado.' }));
  };
  let t;
  busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });
  status.addEventListener('change', carregar);
  limpar(el, cabecalho('Relatórios', 'Relatórios em elaboração abrem na conferência; liberados abrem a versão para impressão.'),
    h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Status'), status), h('div', { class: 'campo' }, h('label', {}, 'Buscar'), busca)), lista);
  await carregar();
}

async function visualizar(el, id) {
  const r = await api.get(`/relatorios/${id}`);
  const legs = r.legislacoes;
  const porResultado = new Map();
  for (const a of r.avaliacoes) {
    if (!porResultado.has(a.id_resultado)) porResultado.set(a.id_resultado, {});
    porResultado.get(a.id_resultado)[a.id_legislacao] = a;
  }
  const marcaDagua = r.status_relatorio !== 'LIBERADO' ? h('p', { class: 'alerta-erro' }, `Relatório não liberado (${r.status_relatorio.toLowerCase().replace('_', ' ')}): esta visualização é apenas uma prévia.`) : null;
  limpar(el,
    h('div', { class: 'cabecalho nao-imprimir' }, h('div', {}, h('h1', {}, `Relatório ${r.numero_relatorio}`), h('p', {}, 'Use "Imprimir" para gerar PDF pelo navegador.')),
      h('div', { class: 'acoes' }, h('a', { class: 'btn', href: '#/relatorios' }, '← Voltar'), h('a', { class: 'btn', href: `#/conferencia/${r.fk_amostra_id_amostra}` }, 'Conferência'),
        h('button', { class: 'btn btn-primario', onclick: () => window.print() }, 'Imprimir / PDF'))),
    h('article', { class: 'folha' },
      marcaDagua,
      h('p', { class: 'muted pequeno' }, 'Instituto SENAI de Tecnologia Ambiental — Blumenau/SC · PROTÓTIPO ACADÊMICO — DADOS DE DEMONSTRAÇÃO'),
      h('h1', {}, `Relatório de ensaio nº ${r.numero_relatorio}`),
      h('dl', { class: 'dados', style: 'margin:16px 0' },
        ...[['Cliente', r.razao_social], ['CNPJ', r.cnpj], ['Ponto de coleta', `${r.codigo_ponto} — ${r.nome_ponto}`], ['Local', [r.cidade, r.uf].filter(Boolean).join('/')],
          ['Amostra', `${r.codigo_interno}${r.codigo_externo ? ` (cliente: ${r.codigo_externo})` : ''}`], ['Matriz / origem', `${r.nome_matriz} · ${r.origem}`],
          ['Coleta', fmtDataHora(r.data_hora_coleta)], ['Recebimento', fmtDataHora(r.data_hora_recebimento)], ['Emissão', fmtData(r.data_emissao)],
          ['Legislações', legs.map((l) => `${l.ordem}ª ${l.nome_legislacao} (${l.nome_classe})`).join('; ')]]
          .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v || '—')))),
      h('h2', {}, 'Resultados'),
      tabela([
        { titulo: 'Ensaio', campo: 'ensaio' },
        { titulo: 'Resultado', classe: 'num', render: (x) => h('strong', {}, x.resultado_original) },
        { titulo: 'Unidade', campo: 'unidade' },
        { titulo: 'LQ', classe: 'num', render: (x) => fmtNum(x.limite_quantificacao) },
        ...legs.map((l) => ({ titulo: `VMP ${l.ordem}ª`, render: (x) => {
          const a = (porResultado.get(x.id_resultado) || {})[l.id_legislacao];
          if (!a) return '—';
          return h('div', {}, h('div', { class: 'pequeno' }, a.limite_texto || 'Não cadastrado'), seloSituacao(a.situacao, a.em_alarme));
        } })),
      ], r.resultados),
      h('h2', { style: 'margin-top:20px' }, 'Conclusão'),
      h('p', { class: 'parecer' }, r.conclusao_geral || '—'),
      r.diagnostico ? [h('h3', {}, 'Diagnóstico / recomendações'), h('p', { style: 'white-space:pre-wrap' }, r.diagnostico)] : null,
      h('p', { class: 'muted pequeno' }, 'Limites conforme critérios cadastrados no sistema na data da avaliação. Os resultados referem-se somente à amostra ensaiada.'),
      h('div', { class: 'assinatura' }, r.profissional || 'Responsável técnico', r.registro_profissional ? ` — ${r.registro_profissional}` : '', h('br'), 'Responsável técnico')),
  );
}
