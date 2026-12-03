// Ensaios, unidades, células e profissionais (UC03, UC04).
import { api } from '../api.js';
import { h, limpar, tabela, formulario, modal, toast, cabecalho, opcoes, carregando, rotulo } from '../ui.js';

export async function render(el) {
  const [unidades, celulas, profs] = await Promise.all([api.get('/unidades'), api.get('/celulas'), api.get('/profissionais')]);
  const busca = h('input', { type: 'search', placeholder: 'Descrição ou código', 'aria-label': 'Buscar ensaio' });
  const lista = h('div', {}, carregando());

  const abrir = (e) => {
    let m;
    const f = formulario([
      { nome: 'codigo_ensaio', rotulo: 'Código', obrigatorio: true, max: 20 },
      { nome: 'descricao', rotulo: 'Descrição', obrigatorio: true, max: 150, largo: true },
      { nome: 'tipo_ensaio', rotulo: 'Tipo', max: 50 },
      { nome: 'fk_unidade_medida_id_unidade_medida', rotulo: 'Unidade de trabalho', tipo: 'select', placeholder: 'Sem unidade', opcoes: opcoes(unidades, 'id_unidade_medida', 'sigla') },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox' },
    ], e || { ativo: true }, {
      aoCancelar: () => m.fechar(),
      aoEnviar: async (v) => {
        const r = e ? await api.put(`/ensaios/${e.id_ensaio}`, v) : await api.post('/ensaios', v);
        toast(r.mensagem); m.fechar(); carregar();
      },
    });
    m = modal(e ? 'Editar ensaio' : 'Novo ensaio', f.el);
  };
  const carregar = async () => {
    const dados = await api.get(`/ensaios?limite=300${busca.value ? `&busca=${encodeURIComponent(busca.value)}` : ''}`);
    limpar(lista, tabela([
      { titulo: 'Código', campo: 'codigo_ensaio' },
      { titulo: 'Descrição', campo: 'descricao' },
      { titulo: 'Tipo', campo: 'tipo_ensaio' },
      { titulo: 'Unidade', campo: 'unidade' },
      { titulo: 'Critérios', classe: 'num', campo: 'qtd_criterios' },
      { titulo: 'Ativo', render: (e) => (e.ativo ? 'Sim' : 'Não') },
      { titulo: '', render: (e) => h('button', { class: 'btn btn-pequeno', onclick: () => abrir(e) }, 'Editar') },
    ], dados, { vazio: 'Nenhum ensaio encontrado.' }));
  };
  let t;
  busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });

  limpar(el,
    cabecalho('Ensaios e equipe', 'Catálogo de ensaios, unidades de medida, células de realização e profissionais.', h('button', { class: 'btn btn-primario', onclick: () => abrir(null) }, '+ Novo ensaio')),
    h('section', { class: 'cartao' }, h('h2', {}, 'Ensaios'), h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Buscar'), busca)), lista),
    h('div', { class: 'grade grade-3' },
      h('section', { class: 'cartao' }, h('h2', {}, 'Profissionais (fictícios)'), tabela([
        { titulo: 'Nome', campo: 'nome' }, { titulo: 'Perfil', render: (p) => rotulo(p.perfil_acesso) }, { titulo: 'Registro', campo: 'registro_profissional' },
      ], profs)),
      h('section', { class: 'cartao' }, h('h2', {}, 'Células de realização'), tabela([{ titulo: 'Sigla', campo: 'sigla' }, { titulo: 'Descrição', campo: 'descricao' }], celulas)),
      h('section', { class: 'cartao' }, h('h2', {}, 'Unidades de medida'), tabela([{ titulo: 'Sigla', campo: 'sigla' }, { titulo: 'Nome', campo: 'nome' }], unidades))));
  await carregar();
}
