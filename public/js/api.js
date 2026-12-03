// Cliente do Supabase: login (Supabase Auth) e chamadas da API (função SQL public.ist_api).
// Sem bibliotecas: usa as rotas HTTP do Supabase direto, com fetch.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const CHAVE = 'ist.sessao';
let sessaoMemoria = null; // usada quando o navegador bloqueia o localStorage

export class ErroApi extends Error {
  constructor(status, corpo) {
    super(corpo?.erro || `Erro ${status}`);
    this.status = status;
    this.detalhes = corpo?.detalhes;
  }
}
const semConexao = () => new ErroApi(0, { erro: 'Sem conexão com o servidor. Verifique a internet e tente de novo.' });

// ----------------------------- Sessão -----------------------------
/** Sessão gravada: { access_token, refresh_token, expires_at (segundos) }. */
export function lerSessao() {
  let s = sessaoMemoria;
  try { s = JSON.parse(localStorage.getItem(CHAVE)) || sessaoMemoria; } catch { /* armazenamento indisponível */ }
  return s && s.access_token ? s : null;
}
function gravarSessao(s) {
  sessaoMemoria = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at } : null;
  try {
    if (sessaoMemoria) localStorage.setItem(CHAVE, JSON.stringify(sessaoMemoria));
    else localStorage.removeItem(CHAVE);
  } catch { /* armazenamento indisponível */ }
}

// ----------------------------- Supabase Auth -----------------------------
function mensagemAuth(status, j) {
  const codigo = j.error_code || j.error || '';
  const texto = `${j.msg || ''} ${j.error_description || ''} ${j.message || ''}`;
  if (codigo === 'invalid_credentials' || /invalid login credentials/i.test(texto)) return 'E-mail ou senha incorretos.';
  if (codigo === 'email_not_confirmed') return 'Este acesso ainda não foi confirmado. Peça ao responsável pelo sistema para liberar o seu login.';
  if (status === 429 || codigo === 'over_request_rate_limit') return 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.';
  if (codigo === 'weak_password') return 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.';
  if (codigo === 'same_password') return 'A nova senha deve ser diferente da atual.';
  if (/refresh.token|session/i.test(codigo)) return 'Sua sessão expirou. Entre novamente.';
  return (j.msg || j.error_description || j.message || `Erro ${status} no login.`).trim();
}

async function chamarAuth(caminho, { metodo = 'POST', corpo, token } = {}) {
  const headers = { apikey: SUPABASE_ANON_KEY, Accept: 'application/json', 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let resp;
  try {
    resp = await fetch(`${SUPABASE_URL}/auth/v1/${caminho}`, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined });
  } catch {
    throw semConexao();
  }
  const json = resp.status === 204 ? {} : await resp.json().catch(() => ({}));
  if (!resp.ok) throw new ErroApi(resp.status, { erro: mensagemAuth(resp.status, json) });
  return json;
}
const entrarComSenha = (email, senha) => chamarAuth('token?grant_type=password', { corpo: { email, password: senha } });

let renovando = null;
/** Renova a sessão com o refresh token (uma renovação por vez). */
function renovar() {
  if (!renovando) {
    const s = lerSessao();
    renovando = (s?.refresh_token
      ? chamarAuth('token?grant_type=refresh_token', { corpo: { refresh_token: s.refresh_token } })
      : Promise.reject(new ErroApi(401, { erro: 'Sua sessão expirou. Entre novamente.' })))
      .then((n) => { gravarSessao(n); return n.access_token; })
      .finally(() => { renovando = null; });
  }
  return renovando;
}

/** Token de acesso válido, renovando um pouco antes de vencer. */
async function tokenAtual() {
  const s = lerSessao();
  if (!s) return null;
  if (s.expires_at && s.expires_at * 1000 - 60000 < Date.now()) {
    try { return await renovar(); } catch (e) { if (e.status === 0) throw e; return null; }
  }
  return s.access_token;
}

function sessaoExpirada() {
  gravarSessao(null);
  window.dispatchEvent(new CustomEvent('sessao-expirada'));
}

export const autenticacao = {
  /** Entra com e-mail e senha. Lança ErroApi com mensagem pronta para a tela. */
  async entrar(email, senha) {
    gravarSessao(await entrarComSenha(email, senha));
  },
  async sair() {
    const s = lerSessao();
    gravarSessao(null);
    if (s) chamarAuth('logout', { token: s.access_token }).catch(() => { /* sessão já encerrada */ });
  },
  /** Troca a senha: confere a atual (entrando de novo), grava a nova e abre sessão com ela. */
  async trocarSenha(email, atual, nova) {
    let s;
    try {
      s = await entrarComSenha(email, atual);
    } catch (e) {
      if (e.status === 400) throw new ErroApi(422, { erro: 'A senha atual não confere.', detalhes: [{ campo: 'senha_atual', mensagem: 'Senha atual incorreta.' }] });
      throw e;
    }
    await chamarAuth('user', { metodo: 'PUT', corpo: { password: nova }, token: s.access_token });
    gravarSessao(await entrarComSenha(email, nova));
  },
};

// ----------------------------- API (função ist_api) -----------------------------
async function requisitar(metodo, url, corpo) {
  const [rota, busca = ''] = url.split('?');
  const consulta = Object.fromEntries(new URLSearchParams(busca));
  const enviar = (token) => {
    // A chave "publishable" (sb_publishable_...) não é um JWT: vai só em "apikey".
    const headers = { apikey: SUPABASE_ANON_KEY, Accept: 'application/json', 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${SUPABASE_URL}/rest/v1/rpc/ist_api`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ metodo, rota, corpo: corpo ?? {}, consulta }),
    });
  };
  let resp;
  try {
    const token = await tokenAtual();
    resp = await enviar(token);
    // token vencido no meio do caminho: renova uma vez e repete
    if (resp.status === 401 && token && lerSessao()?.refresh_token) {
      const novo = await renovar().catch((e) => { if (e.status === 0) throw e; return null; });
      if (novo) resp = await enviar(novo);
    }
  } catch (e) {
    throw e instanceof ErroApi ? e : semConexao();
  }
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    if (resp.status === 401) sessaoExpirada();
    let detalhes;
    try { detalhes = json.details ? JSON.parse(json.details) : undefined; } catch { detalhes = undefined; }
    const erro = /^PT\d{3}$/.test(json.code || '') ? json.message
      : resp.status === 401 ? 'Sua sessão expirou. Entre novamente.'
        : 'Erro ao falar com o servidor. Tente novamente em instantes.';
    throw new ErroApi(resp.status, { erro, detalhes: Array.isArray(detalhes) ? detalhes : undefined });
  }
  return json.corpo;
}

export const api = {
  get: (url) => requisitar('GET', url),
  post: (url, corpo = {}) => requisitar('POST', url, corpo),
  put: (url, corpo = {}) => requisitar('PUT', url, corpo),
  patch: (url, corpo = {}) => requisitar('PATCH', url, corpo),
  del: (url) => requisitar('DELETE', url),
};

/** Monta query string ignorando valores vazios. */
export function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== null && v !== undefined && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
