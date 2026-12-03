// Tela de login (e-mail e senha do profissional, pelo Supabase Auth).
import { api, autenticacao } from '../api.js';
import { h, caixaErro } from '../ui.js';

/**
 * Desenha a tela de login em `alvo`.
 * opcoes: { aviso: texto opcional (ex.: sessão expirada), aoEntrar(profissional) }
 */
export function renderLogin(alvo, { aviso, aoEntrar }) {
  const erros = h('div', { class: 'login-erros', 'aria-live': 'assertive' });
  const status = h('p', { class: 'login-status', role: 'status', 'aria-live': 'polite' });

  const email = h('input', { id: 'login-email', name: 'email', type: 'email', autocomplete: 'username', required: true, placeholder: 'nome@empresa.com.br', spellcheck: 'false' });
  const senha = h('input', { id: 'login-senha', name: 'senha', type: 'password', autocomplete: 'current-password', required: true });
  const mostrar = h('button', { class: 'login-mostrar', type: 'button', 'aria-controls': 'login-senha', 'aria-pressed': 'false' }, 'Mostrar');
  mostrar.addEventListener('click', () => {
    const visivel = senha.type === 'text';
    senha.type = visivel ? 'password' : 'text';
    mostrar.textContent = visivel ? 'Mostrar' : 'Ocultar';
    mostrar.setAttribute('aria-pressed', String(!visivel));
    senha.focus();
  });
  const botao = h('button', { class: 'btn btn-primario login-botao', type: 'submit' }, 'Entrar');

  const form = h('form', { class: 'login-cartao', novalidate: true, 'aria-labelledby': 'login-titulo' },
    h('div', { class: 'login-marca-mobile', 'aria-hidden': 'true' }, h('span', { class: 'marca-sigla' }, 'IST'), h('span', {}, 'Ambiental')),
    h('h1', { id: 'login-titulo' }, 'Entrar'),
    h('p', { class: 'login-sub' }, 'Use o e-mail e a senha do seu acesso ao laboratório.'),
    aviso ? h('div', { class: 'login-aviso', role: 'status' }, aviso) : null,
    erros,
    h('div', { class: 'campo' }, h('label', { for: 'login-email' }, 'E-mail'), email),
    h('div', { class: 'campo' }, h('label', { for: 'login-senha' }, 'Senha'), h('div', { class: 'login-senha' }, senha, mostrar)),
    botao,
    status,
    h('p', { class: 'login-ajuda' }, 'Esqueceu a senha? Peça ao responsável pelo sistema para redefinir o seu acesso.'));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    erros.replaceChildren();
    for (const c of [email, senha]) c.removeAttribute('aria-invalid');
    const faltando = [email, senha].filter((c) => !c.value.trim());
    if (faltando.length) {
      faltando.forEach((c) => c.setAttribute('aria-invalid', 'true'));
      erros.append(caixaErro(new Error(faltando.length === 2 ? 'Informe o e-mail e a senha.' : faltando[0] === email ? 'Informe o e-mail.' : 'Informe a senha.')));
      faltando[0].focus();
      return;
    }
    botao.disabled = true;
    botao.textContent = 'Entrando...';
    const lento = setTimeout(() => { status.textContent = 'Conectando ao servidor...'; }, 4000);
    try {
      await autenticacao.entrar(email.value.trim().toLowerCase(), senha.value);
      let s;
      try {
        s = await api.get('/sessao'); // profissional ativo ligado a este login
      } catch (e) {
        await autenticacao.sair();
        throw e;
      }
      await aoEntrar(s.profissional);
    } catch (e) {
      erros.append(caixaErro(e));
      if (e.status === 400 || e.status === 401) {
        senha.setAttribute('aria-invalid', 'true');
        senha.select();
        senha.focus();
      }
    } finally {
      clearTimeout(lento);
      status.textContent = '';
      botao.disabled = false;
      botao.textContent = 'Entrar';
    }
  });

  alvo.replaceChildren(h('div', { class: 'login' },
    h('aside', { class: 'login-painel' },
      h('div', { class: 'marca' }, h('span', { class: 'marca-sigla' }, 'IST'),
        h('span', { class: 'marca-nome' }, 'Ambiental', h('small', {}, 'Águas e efluentes'))),
      h('div', { class: 'login-chamada' },
        h('p', { class: 'login-titulo-painel' }, 'Conformidade de águas e efluentes'),
        h('ul', {},
          h('li', {}, 'Comparação automática dos resultados com os limites da legislação'),
          h('li', {}, 'Parecer técnico sugerido no padrão do laboratório'),
          h('li', {}, 'Histórico do ponto de coleta com tendências e desvios'))),
      h('p', { class: 'aviso-demo' }, 'Protótipo acadêmico — dados de demonstração fictícios.')),
    h('main', { class: 'login-area' }, form)));
  email.focus();
}
