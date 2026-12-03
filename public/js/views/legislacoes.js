// Legislações, classes e critérios regulatórios (UC05).
import { api, qs } from '../api.js';
import { h, limpar, tabela, formulario, modal, toast, confirmar, cabecalho, opcoes, fmtData, carregando } from '../ui.js';

export async function render(el) {
  const [legs, classes, origens, unidades] = await Promise.all([api.get('/legislacoes'), api.get('/legislacoes/classes'), api.get('/origens'), api.get('/unidades')]);
  const selLeg = h('select', { id: 'c-leg' }, h('option', { value: '' }, 'Todas'), legs.filter((l) => l.qtd_classes).map((l) => h('option', { value: l.id_legislacao }, l.nome_legislacao)));
  const selOrig = h('select', { id: 'c-orig' }, h('option', { value: '' }, 'Todas'), origens.map((o) => h('option', { value: o.id_origem }, o.descricao)));
  const busca = h('input', { type: 'search', id: 'c-busca', placeholder: 'Ensaio ou código' });
  const lista = h('div', {}, carregando());

  const abrirCriterio = async (c) => {
    const ensaios = await api.get('/ensaios?limite=1000');
    let m;
    const f = formulario([
      { nome: 'fk_classe_legislacao_id_classe_legislacao', rotulo: 'Legislação — classe', tipo: 'select', obrigatorio: true, largo: true, opcoes: opcoes(classes, 'id_classe_legislacao', (x) => `${x.nome_legislacao} — ${x.nome_classe}`) },
      { nome: 'fk_ensaio_id_ensaio', rotulo: 'Ensaio', tipo: 'select', obrigatorio: true, largo: true, opcoes: opcoes(ensaios, 'id_ensaio', (e) => `${e.descricao} (${e.codigo_ensaio})`) },
      { nome: 'fk_origem_amostra_id_origem', rotulo: 'Origem da amostra', tipo: 'select', placeholder: 'Qualquer origem', opcoes: opcoes(origens, 'id_origem', 'descricao') },
      { nome: 'fk_unidade_medida_id_unidade_medida', rotulo: 'Unidade do limite', tipo: 'select', placeholder: 'Sem unidade', opcoes: opcoes(unidades, 'id_unidade_medida', 'sigla') },
      { nome: 'valor_min_permitido', rotulo: 'Mínimo permitido', tipo: 'number' },
      { nome: 'valor_max_permitido', rotulo: 'Máximo permitido', tipo: 'number' },
      { nome: 'valor_min_alarme', rotulo: 'Mínimo de alarme', tipo: 'number', ajuda: 'Opcional: alerta dentro da faixa permitida.' },
      { nome: 'valor_max_alarme', rotulo: 'Máximo de alarme', tipo: 'number' },
      { nome: 'texto_detalhado', rotulo: 'Texto detalhado / fonte do limite', tipo: 'textarea', largo: true, ajuda: 'Cite o dispositivo legal. Obrigatório quando não houver limite numérico.' },
      { nome: 'parecer_favoravel', rotulo: 'Texto de parecer favorável', tipo: 'textarea', largo: true },
      { nome: 'parecer_desfavoravel', rotulo: 'Texto de parecer desfavorável', tipo: 'textarea', largo: true },
    ], c || {}, {
      aoCancelar: () => m.fechar(),
      aoEnviar: async (v) => {
        const r = c ? await api.put(`/criterios/${c.id_criterio}`, v) : await api.post('/criterios', v);
        toast(r.mensagem); m.fechar(); carregar();
      },
    });
    m = modal(c ? `Editar critério nº ${c.id_criterio}` : 'Novo critério regulatório', h('div', {},
      h('p', { class: 'nota' }, 'Somente gestor da qualidade ou responsável técnico podem alterar critérios. Não cadastre limites sem fonte documentada.'), f.el));
  };

  const carregar = async () => {
    const dados = await api.get(`/criterios${qs({ legislacao: selLeg.value, origem: selOrig.value, busca: busca.value })}`);
    limpar(lista, h('p', { class: 'muted pequeno' }, `${dados.length} critério(s)${dados.length >= 1000 ? ' (limitado a 1000; refine o filtro)' : ''}.`),
      tabela([
        { titulo: 'Legislação', render: (c) => h('div', {}, c.nome_legislacao, h('div', { class: 'muted pequeno' }, `Classe: ${c.nome_classe}`)) },
        { titulo: 'Origem', render: (c) => c.origem || 'Qualquer' },
        { titulo: 'Ensaio', render: (c) => h('div', {}, c.ensaio, h('div', { class: 'muted pequeno' }, `cód. ${c.codigo_ensaio}`)) },
        { titulo: 'Limite (VMP)', render: (c) => h('strong', {}, c.limite_texto) },
        { titulo: 'Fonte', render: (c) => h('span', { class: 'muted pequeno' }, c.texto_detalhado || '—') },
        { titulo: 'Usos', classe: 'num', campo: 'qtd_avaliacoes' },
        { titulo: '', render: (c) => h('div', { class: 'acoes' },
          h('button', { class: 'btn btn-pequeno', onclick: () => abrirCriterio(c) }, 'Editar'),
          h('button', { class: 'btn btn-pequeno btn-perigo', onclick: async () => {
            if (!(await confirmar(`Excluir o critério nº ${c.id_criterio}?`, { perigo: true, textoOk: 'Excluir' }))) return;
            try { toast((await api.del(`/criterios/${c.id_criterio}`)).mensagem); carregar(); } catch (e) { toast(e.message, 'erro'); }
          } }, 'Excluir')) },
      ], dados, { vazio: 'Nenhum critério com estes filtros.' }));
  };
  let t;
  busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 300); });
  selLeg.addEventListener('change', carregar);
  selOrig.addEventListener('change', carregar);

  limpar(el,
    cabecalho('Legislações e critérios', 'Limites usados na avaliação automática. Fonte: listas do UltraLIMS fornecidas pelo IST.',
      h('button', { class: 'btn btn-primario', onclick: () => abrirCriterio(null) }, '+ Novo critério')),
    h('section', { class: 'cartao' }, h('h2', {}, 'Legislações cadastradas'),
      tabela([
        { titulo: 'Legislação', render: (l) => h('div', {}, h('strong', {}, l.nome_legislacao), h('div', { class: 'muted pequeno' }, l.descricao || '')) },
        { titulo: 'Órgão', campo: 'orgaos' },
        { titulo: 'Vigência', render: (l) => (l.data_inicio_vigencia || l.data_fim_vigencia ? `${fmtData(l.data_inicio_vigencia)} a ${l.data_fim_vigencia ? fmtData(l.data_fim_vigencia) : 'atual'}` : 'não informada') },
        { titulo: 'Classes', classe: 'num', campo: 'qtd_classes' },
        { titulo: 'Critérios', classe: 'num', render: (l) => (l.qtd_criterios ? String(l.qtd_criterios) : h('span', { class: 'selo selo-neutro' }, 'sem critérios')) },
      ], legs)),
    h('section', { class: 'cartao' }, h('h2', {}, 'Critérios regulatórios'),
      h('div', { class: 'filtros' },
        h('div', { class: 'campo' }, h('label', { for: 'c-leg' }, 'Legislação'), selLeg),
        h('div', { class: 'campo' }, h('label', { for: 'c-orig' }, 'Origem'), selOrig),
        h('div', { class: 'campo' }, h('label', { for: 'c-busca' }, 'Ensaio'), busca)),
      lista));
  await carregar();
}
