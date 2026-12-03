// Roteador da SPA (navegação por hash) e sessão do usuário (login).
import { api, lerSessao, autenticacao } from './api.js';
import { limpar, caixaErro, carregando, rotulo, modal, formulario, toast } from './ui.js';
import { renderLogin } from './views/login.js';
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
const layout = document.getElementById('layout');
const telaLogin = document.getElementById('tela-login');
export const sessao = { profissional: null };

async function navegar() {
  if (!sessao.profissional) return;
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

// ----------------------------- Sessão -----------------------------
const iniciais = (nome) => nome.split(/\s+/).filter((p) => p && p !== 'Demo').slice(0, 2).map((p) => p[0].toUpperCase()).join('');

function entrarNoApp(profissional) {
  sessao.profissional = profissional;
  document.getElementById('sessao-iniciais').textContent = iniciais(profissional.nome);
  document.getElementById('sessao-nome').textContent = profissional.nome;
  document.getElementById('sessao-perfil').textContent = rotulo(profissional.perfil_acesso);
  telaLogin.hidden = true;
  telaLogin.replaceChildren();
  layout.hidden = false;
  navegar();
  atualizarContadorAlertas();
}

function mostrarLogin(aviso) {
  sessao.profissional = null;
  layout.hidden = true;
  limpar(conteudo);
  telaLogin.hidden = false;
  document.title = 'Entrar — IST Ambiental';
  renderLogin(telaLogin, { aviso, aoEntrar: entrarNoApp });
}

async function sair() {
  await autenticacao.sair();
  mostrarLogin();
}

function alterarSenha() {
  let m;
  const f = formulario([
    { nome: 'senha_atual', rotulo: 'Senha atual', tipo: 'password', obrigatorio: true, largo: true },
    { nome: 'nova_senha', rotulo: 'Nova senha', tipo: 'password', obrigatorio: true, largo: true, ajuda: 'Pelo menos 8 caracteres.' },
    { nome: 'confirmacao', rotulo: 'Repita a nova senha', tipo: 'password', obrigatorio: true, largo: true },
  ], {}, {
    textoBotao: 'Alterar senha',
    aoCancelar: () => m.fechar(),
    aoEnviar: async (v, form) => {
      if (v.nova_senha !== v.confirmacao) {
        form.mostrarErro({ message: 'A confirmação não confere com a nova senha.', detalhes: [{ campo: 'confirmacao', mensagem: 'Digite a mesma senha nos dois campos.' }] });
        return;
      }
      if (v.nova_senha.length < 8) {
        form.mostrarErro({ message: 'A nova senha é curta.', detalhes: [{ campo: 'nova_senha', mensagem: 'Use pelo menos 8 caracteres.' }] });
        return;
      }
      await autenticacao.trocarSenha(sessao.profissional.email, v.senha_atual, v.nova_senha);
      m.fechar();
      toast('Senha alterada.');
    },
  });
  f.entradas.senha_atual.autocomplete = 'current-password';
  f.entradas.nova_senha.autocomplete = 'new-password';
  f.entradas.confirmacao.autocomplete = 'new-password';
  m = modal('Alterar senha', f.el);
  f.entradas.senha_atual.focus();
}

async function iniciar() {
  if (lerSessao()) {
    try {
      const r = await api.get('/sessao');
      entrarNoApp(r.profissional);
      return;
    } catch (e) {
      if (e.status !== 401) {
        mostrarLogin(e.status === 0 ? 'Não foi possível falar com o servidor. Tente entrar de novo em instantes.' : undefined);
        return;
      }
    }
  }
  mostrarLogin();
}

document.getElementById('botao-menu').addEventListener('click', (e) => {
  const lat = document.getElementById('menu-lateral');
  lat.classList.toggle('aberto');
  e.currentTarget.setAttribute('aria-expanded', String(lat.classList.contains('aberto')));
});
document.getElementById('botao-sair').addEventListener('click', sair);
document.getElementById('botao-senha').addEventListener('click', alterarSenha);

window.addEventListener('hashchange', navegar);
window.addEventListener('alertas-mudaram', atualizarContadorAlertas);
window.addEventListener('sessao-expirada', () => {
  if (sessao.profissional) mostrarLogin('Sua sessão expirou. Entre novamente para continuar.');
});
await iniciar();
