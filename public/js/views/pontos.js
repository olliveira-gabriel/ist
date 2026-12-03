import { api, qs } from '../api.js';
import { h, limpar, tabela, formulario, modal, toast, confirmar, cabecalho, opcoes, carregando } from '../ui.js';

function campos(clientes) {
  return [
    { nome: 'fk_cliente_id_cliente', rotulo: 'Cliente', tipo: 'select', obrigatorio: true, opcoes: opcoes(clientes, 'id_cliente', 'razao_social'), largo: true },
    { nome: 'codigo_ponto', rotulo: 'Código do ponto', obrigatorio: true, max: 30 },
    { nome: 'nome_ponto', rotulo: 'Nome', obrigatorio: true, max: 100 },
    { nome: 'descricao', rotulo: 'Descrição', max: 150, largo: true },
    { nome: 'latitude', rotulo: 'Latitude', tipo: 'number', ajuda: 'Graus decimais (ex.: -26.912300)' },
    { nome: 'longitude', rotulo: 'Longitude', tipo: 'number' },
    { nome: 'bairro', rotulo: 'Bairro', max: 100 },
    { nome: 'cidade', rotulo: 'Cidade', max: 100 },
    { nome: 'uf', rotulo: 'UF', max: 20 },
    { nome: 'ativo', rotulo: 'Ponto ativo', tipo: 'checkbox' },
  ];
}

export async function render(el, { params }) {
  const clientes = await api.get('/clientes');
  const filtro = h('select', { 'aria-label': 'Filtrar por cliente' }, h('option', { value: '' }, 'Todos os clientes'),
    clientes.map((c) => h('option', { value: c.id_cliente }, c.razao_social)));
  filtro.value = params.cliente || '';
  const lista = h('div', {}, carregando());

  const abrir = (ponto) => {
    let m;
    const f = formulario(campos(clientes), ponto || { fk_cliente_id_cliente: filtro.value, ativo: true }, {
      aoCancelar: () => m.fechar(),
      aoEnviar: async (v) => {
        const r = ponto ? await api.put(`/pontos/${ponto.id_ponto_coleta}`, v) : await api.post('/pontos', v);
        toast(r.mensagem); m.fechar(); carregar();
      },
    });
    m = modal(ponto ? 'Editar ponto de coleta' : 'Novo ponto de coleta', f.el);
  };

  const carregar = async () => {
    const dados = await api.get(`/pontos${qs({ cliente: filtro.value })}`);
    limpar(lista, tabela([
      { titulo: 'Código', campo: 'codigo_ponto' },
      { titulo: 'Nome', render: (p) => h('div', {}, p.nome_ponto, h('div', { class: 'muted pequeno' }, p.descricao || '')) },
      { titulo: 'Cliente', campo: 'razao_social' },
      { titulo: 'Local', render: (p) => [p.bairro, p.cidade, p.uf].filter(Boolean).join(' · ') },
      { titulo: 'Coordenadas', render: (p) => (p.latitude !== null ? `${p.latitude}, ${p.longitude}` : '—') },
      { titulo: 'Amostras', campo: 'qtd_amostras', classe: 'num' },
      { titulo: 'Ativo', render: (p) => (p.ativo ? 'Sim' : 'Não') },
      { titulo: '', render: (p) => h('div', { class: 'acoes' },
        h('a', { class: 'btn btn-pequeno', href: `#/historico?ponto=${p.id_ponto_coleta}` }, 'Histórico'),
        h('button', { class: 'btn btn-pequeno', onclick: () => abrir(p) }, 'Editar'),
        h('button', { class: 'btn btn-pequeno btn-perigo', onclick: async () => {
          if (!(await confirmar(`Excluir o ponto ${p.codigo_ponto}?`, { perigo: true, textoOk: 'Excluir' }))) return;
          try { toast((await api.del(`/pontos/${p.id_ponto_coleta}`)).mensagem); carregar(); } catch (e) { toast(e.message, 'erro'); }
        } }, 'Excluir')) },
    ], dados, { vazio: 'Nenhum ponto de coleta cadastrado.' }));
  };
  filtro.addEventListener('change', carregar);
  limpar(el,
    cabecalho('Pontos de coleta', 'Locais onde as amostras são coletadas (UC02).', h('button', { class: 'btn btn-primario', onclick: () => abrir(null) }, '+ Novo ponto')),
    h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Cliente'), filtro)),
    lista);
  await carregar();
}
