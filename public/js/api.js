// Cliente HTTP da API. Envia o profissional selecionado (autenticação simulada).
const CHAVE = 'ist.profissional';

export function profissionalAtual() {
  try { return Number(localStorage.getItem(CHAVE)) || null; } catch { return null; }
}
export function definirProfissional(id) {
  try { id ? localStorage.setItem(CHAVE, String(id)) : localStorage.removeItem(CHAVE); } catch { /* armazenamento indisponível */ }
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
  const prof = profissionalAtual();
  if (prof) headers['X-Profissional-Id'] = String(prof);
  let resp;
  try {
    resp = await fetch(`/api${url}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  } catch {
    throw new ErroApi(0, { erro: 'Sem conexão com o servidor.' });
  }
  const json = await resp.json().catch(() => ({}));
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
