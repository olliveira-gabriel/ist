import { api } from '../api.js';
import { h, limpar, tabela, formulario, modal, toast, confirmar, cabecalho, fmtData, seloStatus, carregando } from '../ui.js';

const CAMPOS = [
  { nome: 'razao_social', rotulo: 'Razão social', obrigatorio: true, max: 150, largo: true },
  { nome: 'cnpj', rotulo: 'CNPJ', max: 20, placeholder: '00.000.000/0000-00' },
  { nome: 'email', rotulo: 'E-mail', tipo: 'email', max: 150 },
  { nome: 'telefone', rotulo: 'Telefone', max: 20 },
];

export function abrirFormCliente(cliente, aoSalvar) {
  let m;
  const f = formulario(CAMPOS, cliente || {}, {
    aoCancelar: () => m.fechar(),
    aoEnviar: async (v) => {
      const r = cliente ? await api.put(`/clientes/${cliente.id_cliente}`, v) : await api.post('/clientes', v);
      toast(r.mensagem);
      m.fechar();
      aoSalvar && aoSalvar(r);
    },
  });
  m = modal(cliente ? 'Editar cliente' : 'Novo cliente', f.el);
}

export async function render(el, { id }) {
  if (id) return detalhe(el, Number(id));
  const lista = h('div', {}, carregando());
  const busca = h('input', { type: 'search', placeholder: 'Razão social ou CNPJ', 'aria-label': 'Buscar cliente' });
  const carregar = async () => {
    const dados = await api.get(`/clientes${busca.value ? `?busca=${encodeURIComponent(busca.value)}` : ''}`);
    limpar(lista, tabela([
      { titulo: 'Razão social', campo: 'razao_social' },
      { titulo: 'CNPJ', campo: 'cnpj' },
      { titulo: 'E-mail', campo: 'email' },
      { titulo: 'Telefone', campo: 'telefone' },
      { titulo: 'Pontos', campo: 'qtd_pontos', classe: 'num' },
      { titulo: 'Propostas', campo: 'qtd_propostas', classe: 'num' },
    ], dados, { aoClicar: (c) => { location.hash = `#/clientes/${c.id_cliente}`; }, vazio: 'Nenhum cliente encontrado.' }));
  };
  let t;
  busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });
  limpar(el,
    cabecalho('Clientes', 'Cadastro de clientes atendidos pelo laboratório (UC01).',
      h('button', { class: 'btn btn-primario', onclick: () => abrirFormCliente(null, (r) => { location.hash = `#/clientes/${r.id_cliente}`; }) }, '+ Novo cliente')),
    h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Buscar'), busca)),
    lista);
  await carregar();
}

async function detalhe(el, id) {
  const c = await api.get(`/clientes/${id}`);
  limpar(el,
    cabecalho(c.razao_social, `CNPJ ${c.cnpj || '—'} · ${c.email || 'sem e-mail'} · ${c.telefone || 'sem telefone'}`,
      h('a', { class: 'btn', href: '#/clientes' }, '← Voltar'),
      h('button', { class: 'btn', onclick: () => abrirFormCliente(c, () => render(el, { id })) }, 'Editar'),
      h('button', { class: 'btn btn-perigo', onclick: async () => {
        if (!(await confirmar(`Excluir o cliente "${c.razao_social}"? Os pontos de coleta sem amostras também serão excluídos.`, { perigo: true, textoOk: 'Excluir' }))) return;
        try { const r = await api.del(`/clientes/${id}`); toast(r.mensagem); location.hash = '#/clientes'; } catch (e) { toast(e.message, 'erro'); }
      } }, 'Excluir')),
    h('div', { class: 'grade grade-2' },
      h('section', { class: 'cartao' },
        h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Pontos de coleta'), h('a', { class: 'btn btn-pequeno', href: `#/pontos?cliente=${id}` }, 'Gerenciar')),
        tabela([
          { titulo: 'Código', campo: 'codigo_ponto' },
          { titulo: 'Nome', campo: 'nome_ponto' },
          { titulo: 'Cidade', render: (p) => [p.cidade, p.uf].filter(Boolean).join('/') },
          { titulo: 'Ativo', render: (p) => (p.ativo ? 'Sim' : 'Não') },
          { titulo: '', render: (p) => h('a', { href: `#/historico?ponto=${p.id_ponto_coleta}` }, 'Histórico') },
        ], c.pontos, { vazio: 'Nenhum ponto de coleta cadastrado.' })),
      h('section', { class: 'cartao' },
        h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Propostas comerciais'), h('a', { class: 'btn btn-pequeno', href: `#/propostas/nova?cliente=${id}` }, '+ Nova proposta')),
        tabela([
          { titulo: 'Número', render: (p) => h('a', { href: `#/propostas/${p.id_proposta}` }, p.numero_proposta) },
          { titulo: 'Início', render: (p) => fmtData(p.data_inicio) },
          { titulo: 'Fim', render: (p) => fmtData(p.data_fim) },
          { titulo: 'Status', render: (p) => seloStatus(p.status_proposta) },
        ], c.propostas, { vazio: 'Nenhuma proposta cadastrada.' }))),
  );
}
