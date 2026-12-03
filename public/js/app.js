// Roteador da SPA (navegação por hash) e sessão simulada.
import { api, profissionalAtual, definirProfissional } from './api.js';
import { h, limpar, caixaErro, carregando, rotulo } from './ui.js';
import * as painel from './views/painel.js';
import * as clientes from './views/clientes.js';
import * as pontos from './views/pontos.js';
import * as propostas from './views/propostas.js';
import * as amostras from './views/amostras.js';
import * as conferencia from './views/conferencia.js';
import * as relatorios from './views/relatorios.js';
import * as historico from './views/historico.js';
import * as alertas from './views/alertas.js';
import * as legislacoes from './views/legislacoes.js';
import * as cadastros from './views/cadastros.js';

// [padrão, módulo, chave do menu, título]
const ROTAS = [
  [/^\/?$/, painel, 'painel', 'Painel'],
  [/^\/clientes$/, clientes, 'clientes', 'Clientes'],
  [/^\/clientes\/(\d+)$/, clientes, 'clientes', 'Cliente'],
  [/^\/pontos$/, pontos, 'pontos', 'Pontos de coleta'],
  [/^\/propostas$/, propostas, 'propostas', 'Propostas comerciais'],
  [/^\/propostas\/(\d+|nova)$/, propostas, 'propostas', 'Proposta comercial'],
  [/^\/amostras$/, amostras, 'amostras', 'Amostras e resultados'],
  [/^\/amostras\/(\d+)$/, amostras, 'amostras', 'Amostra'],
  [/^\/conferencia$/, conferencia, 'conferencia', 'Conferência e parecer'],
  [/^\/conferencia\/(\d+)$/, conferencia, 'conferencia', 'Conferência da amostra'],
  [/^\/relatorios$/, relatorios, 'relatorios', 'Relatórios'],
  [/^\/relatorios\/(\d+)$/, relatorios, 'relatorios', 'Relatório'],
  [/^\/historico$/, historico, 'historico', 'Histórico de resultados'],
  [/^\/alertas$/, alertas, 'alertas', 'Alertas de desvio'],
  [/^\/legislacoes$/, legislacoes, 'legislacoes', 'Legislações e critérios'],
  [/^\/cadastros$/, cadastros, 'cadastros', 'Ensaios e equipe'],
];

const conteudo = document.getElementById('conteudo');
export const sessao = { profissional: null, profissionais: [] };

async function navegar() {
  const [caminho, busca = ''] = (location.hash.slice(1) || '/').split('?');
  const params = Object.fromEntries(new URLSearchParams(busca));
  const rota = ROTAS.find(([re]) => re.test(caminho));
  document.querySelectorAll('.lateral nav a').forEach((a) => a.classList.toggle('ativo', rota && a.dataset.rota === rota[2]));
  document.getElementById('menu-lateral').classList.remove('aberto');
  if (!rota) { limpar(conteudo, caixaErro(new Error('Página não encontrada.'))); return; }
  const [re, modulo, , titulo] = rota;
  const m = caminho.match(re);
  document.getElementById('titulo-pagina').textContent = titulo;
  document.title = `${titulo} — IST Ambiental`;
  limpar(conteudo, carregando());
  try {
    await modulo.render(conteudo, { id: m[1], params, sessao });
  } catch (e) {
    console.error(e);
    limpar(conteudo, caixaErro(e));
  }
  conteudo.focus({ preventScroll: true });
}

export async function atualizarContadorAlertas() {
  try {
    const lista = await api.get('/alertas?status=ABERTO');
    const b = document.getElementById('badge-alertas');
    b.textContent = String(lista.length);
    b.hidden = !lista.length;
  } catch { /* contador é opcional */ }
}

async function iniciarSessao() {
  const sel = document.getElementById('sessao-profissional');
  try {
    sessao.profissionais = await api.get('/profissionais');
  } catch (e) {
    limpar(conteudo, caixaErro(e));
    return;
  }
  const atual = profissionalAtual();
  sel.replaceChildren(h('option', { value: '' }, '— selecione —'),
    ...sessao.profissionais.filter((p) => p.ativo).map((p) => h('option', { value: p.id_profissional }, `${p.nome} (${rotulo(p.perfil_acesso).toLowerCase()})`)));
  sel.value = atual ? String(atual) : '';
  sessao.profissional = sessao.profissionais.find((p) => p.id_profissional === atual) || null;
  sel.addEventListener('change', () => {
    definirProfissional(Number(sel.value) || null);
    sessao.profissional = sessao.profissionais.find((p) => p.id_profissional === Number(sel.value)) || null;
    navegar();
  });
}

document.getElementById('botao-menu').addEventListener('click', (e) => {
  const lat = document.getElementById('menu-lateral');
  lat.classList.toggle('aberto');
  e.currentTarget.setAttribute('aria-expanded', String(lat.classList.contains('aberto')));
});

window.addEventListener('hashchange', navegar);
window.addEventListener('alertas-mudaram', atualizarContadorAlertas);
await iniciarSessao();
await navegar();
atualizarContadorAlertas();
