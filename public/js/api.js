// Cliente HTTP da API. Envia o token da sessão (login) em cada requisição.
import { API_URL } from './config.js';

const CHAVE = 'ist.sessao';
let sessaoMemoria = null; // usada quando o navegador bloqueia o localStorage

/** Sessão gravada: { token, expira_em }. */
export function lerSessao() {
  let s = sessaoMemoria;
  try { s = JSON.parse(localStorage.getItem(CHAVE)) || sessaoMemoria; } catch { /* armazenamento indisponível */ }
  if (s && s.expira_em && new Date(s.expira_em) <= new Date()) return null;
  return s && s.token ? s : null;
}
export function gravarSessao(s) {
  sessaoMemoria = s ? { token: s.token, expira_em: s.expira_em } : null;
  try {
    if (sessaoMemoria) localStorage.setItem(CHAVE, JSON.stringify(sessaoMemoria));
    else localStorage.removeItem(CHAVE);
  } catch { /* armazenamento indisponível */ }
}

export class ErroApi extends Error {
  constructor(status, corpo) {
    super(corpo?.erro || `Erro ${status}`);
    this.status = status;
    this.detalhes = corpo?.detalhes;
  }
}

async function requisitar(metodo, url, corpo) {
  const headers = { Accept: 'application/json' };
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  const sessao = lerSessao();
  if (sessao) headers.Authorization = `Bearer ${sessao.token}`;
  let resp;
  try {
    resp = await fetch(`${API_URL}/api${url}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  } catch {
    throw new ErroApi(0, { erro: 'Sem conexão com o servidor. Verifique a internet e tente de novo.' });
  }
  const json = await resp.json().catch(() => ({}));
  if (resp.status === 401 && !url.startsWith('/auth/login')) {
    gravarSessao(null);
    window.dispatchEvent(new CustomEvent('sessao-expirada'));
  }
  if (!resp.ok) throw new ErroApi(resp.status, json);
  return json;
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
