import { api, qs } from '../api.js';
import { h, limpar, tabela, formulario, toast, confirmar, cabecalho, opcoes, fmtData, seloStatus, carregando, caixaErro } from '../ui.js';

const STATUS = ['EM_ELABORACAO', 'ENVIADA', 'APROVADA', 'RECUSADA', 'ENCERRADA'];

export async function render(el, { id, params }) {
  if (id) return editar(el, id === 'nova' ? null : Number(id), params);
  const status = h('select', { 'aria-label': 'Status' }, h('option', { value: '' }, 'Todos'), STATUS.map((s) => h('option', { value: s }, s.replace('_', ' ').toLowerCase())));
  const lista = h('div', {}, carregando());
  const carregar = async () => {
    const dados = await api.get(`/propostas${qs({ status: status.value })}`);
    limpar(lista, tabela([
      { titulo: 'Número', campo: 'numero_proposta' },
      { titulo: 'Cliente', campo: 'razao_social' },
      { titulo: 'Início', render: (p) => fmtData(p.data_inicio) },
      { titulo: 'Fim', render: (p) => fmtData(p.data_fim) },
      { titulo: 'Itens', campo: 'qtd_itens', classe: 'num' },
      { titulo: 'Status', render: (p) => seloStatus(p.status_proposta) },
    ], dados, { aoClicar: (p) => { location.hash = `#/propostas/${p.id_proposta}`; }, vazio: 'Nenhuma proposta.' }));
  };
  status.addEventListener('change', carregar);
  limpar(el,
    cabecalho('Propostas comerciais', 'Ensaios contratados, quantidades e frequência de atendimento (UC06/UC08).', h('a', { class: 'btn btn-primario', href: '#/propostas/nova' }, '+ Nova proposta')),
    h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Status'), status)), lista);
  await carregar();
}

async function editar(el, id, params) {
  const [clientes, ensaios, proposta] = await Promise.all([
    api.get('/clientes'), api.get('/ensaios?limite=1000'), id ? api.get(`/propostas/${id}`) : Promise.resolve(null),
  ]);
  const itens = proposta ? proposta.itens.map((i) => ({ ...i })) : [];
  const areaItens = h('div');
  const optsEnsaio = ensaios.map((e) => ({ valor: e.id_ensaio, texto: `${e.descricao} (${e.codigo_ensaio})` }));

  const desenharItens = () => {
    limpar(areaItens, itens.length ? h('div', { class: 'tabela-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Ensaio', 'Qtd.', 'Frequência', 'Prazo', 'Status', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, itens.map((it, i) => {
        const sel = h('select', { 'aria-label': 'Ensaio' }, h('option', { value: '' }, 'Selecione...'), optsEnsaio.map((o) => h('option', { value: o.valor }, o.texto)));
        sel.value = it.fk_ensaio_id_ensaio || '';
        sel.addEventListener('change', () => { it.fk_ensaio_id_ensaio = sel.value; });
        const inp = (campo, tipo = 'text', w = '') => {
          const x = h('input', { type: tipo, value: it[campo] ?? '', style: w ? `width:${w}` : null, 'aria-label': campo, min: tipo === 'number' ? '1' : null });
          x.addEventListener('input', () => { it[campo] = x.value; });
          return x;
        };
        const st = h('select', { 'aria-label': 'Status do item' }, ['PREVISTO', 'EM_EXECUCAO', 'CONCLUIDO', 'CANCELADO'].map((s) => h('option', { value: s }, s.replace('_', ' ').toLowerCase())));
        st.value = it.status_item || 'PREVISTO';
        st.addEventListener('change', () => { it.status_item = st.value; });
        return h('tr', {}, h('td', { style: 'min-width:260px' }, sel), h('td', {}, inp('quantidade_prevista', 'number', '80px')), h('td', {}, inp('frequencia')),
          h('td', {}, inp('prazo_previsto')), h('td', {}, st),
          h('td', {}, h('button', { type: 'button', class: 'btn btn-pequeno btn-perigo', onclick: () => { itens.splice(i, 1); desenharItens(); } }, 'Remover')));
      })))) : h('p', { class: 'muted' }, 'Nenhum item. Adicione os ensaios contratados.'));
  };

  const f = formulario([
    { nome: 'numero_proposta', rotulo: 'Número', obrigatorio: true, max: 20 },
    { nome: 'fk_cliente_id_cliente', rotulo: 'Cliente', tipo: 'select', obrigatorio: true, opcoes: opcoes(clientes, 'id_cliente', 'razao_social') },
    { nome: 'status_proposta', rotulo: 'Status', tipo: 'select', semVazio: true, opcoes: STATUS.map((s) => ({ valor: s, texto: s.replace('_', ' ').toLowerCase() })) },
    { nome: 'data_inicio', rotulo: 'Data de início', tipo: 'date', obrigatorio: true },
    { nome: 'data_fim', rotulo: 'Data de fim', tipo: 'date' },
    { nome: 'observacoes', rotulo: 'Observações (finalidade, legislações aplicáveis, condições)', tipo: 'textarea', largo: true },
  ], proposta || { fk_cliente_id_cliente: params.cliente || '', status_proposta: 'EM_ELABORACAO', data_inicio: new Date().toISOString().slice(0, 10) }, {
    textoBotao: id ? 'Salvar proposta' : 'Cadastrar proposta',
    aoCancelar: () => { location.hash = '#/propostas'; },
    aoEnviar: async (v) => {
      const corpo = { ...v, itens: itens.map((it) => ({ fk_ensaio_id_ensaio: it.fk_ensaio_id_ensaio, quantidade_prevista: it.quantidade_prevista, frequencia: it.frequencia, prazo_previsto: it.prazo_previsto, observacao: it.observacao, status_item: it.status_item || 'PREVISTO' })) };
      const r = id ? await api.put(`/propostas/${id}`, corpo) : await api.post('/propostas', corpo);
      toast(r.mensagem);
      location.hash = `#/propostas/${id || r.id_proposta}`;
      if (id) render(el, { id: String(id), params });
    },
  });
  // itens ficam dentro do formulário, antes dos botões
  f.el.insertBefore(h('div', { class: 'cartao', style: 'margin-top:16px' },
    h('div', { class: 'cartao-titulo' }, h('h3', {}, 'Itens da proposta (ensaios)'),
      h('button', { type: 'button', class: 'btn btn-pequeno', onclick: () => { itens.push({ quantidade_prevista: 1, status_item: 'PREVISTO' }); desenharItens(); } }, '+ Adicionar ensaio')),
    areaItens), f.el.lastChild);
  desenharItens();

  const excluir = id ? h('button', { class: 'btn btn-perigo', onclick: async () => {
    if (!(await confirmar('Excluir esta proposta? Só é permitido em elaboração ou recusada.', { perigo: true, textoOk: 'Excluir' }))) return;
    try { toast((await api.del(`/propostas/${id}`)).mensagem); location.hash = '#/propostas'; } catch (e) { el.prepend(caixaErro(e)); }
  } }, 'Excluir') : null;
  limpar(el, cabecalho(id ? `Proposta ${proposta.numero_proposta}` : 'Nova proposta comercial', id ? proposta.razao_social : null,
    h('a', { class: 'btn', href: '#/propostas' }, '← Voltar'), excluir),
  h('section', { class: 'cartao' }, f.el));
}
