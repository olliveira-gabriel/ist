'use strict';
/**
 * Autenticação: senhas com scrypt (sal aleatório) e token de sessão assinado com HMAC-SHA256.
 * Só usa o módulo "crypto" do Node, sem dependências externas.
 *
 * Token: base64url(JSON {sub, sv, exp}) + "." + base64url(HMAC)
 *  - sub: id do profissional
 *  - sv : impressão da senha atual (o token deixa de valer quando a senha muda)
 *  - exp: expiração (segundos desde 1970)
 */
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 16384, r: 8, p: 1 };
const TAM_CHAVE = 64;

let segredo = null;
/** Segredo que assina os tokens. Em produção é obrigatório (SESSION_SECRET). */
function obterSegredo() {
  if (segredo) return segredo;
  segredo = process.env.SESSION_SECRET || '';
  if (!segredo) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Defina SESSION_SECRET (texto aleatório longo) nas variáveis de ambiente.');
    }
    // Desenvolvimento e testes: segredo novo a cada execução (as sessões caem ao reiniciar).
    segredo = crypto.randomBytes(32).toString('hex');
  }
  return segredo;
}

const horasSessao = Number(process.env.SESSAO_HORAS) || 12;
const b64 = (buf) => Buffer.from(buf).toString('base64url');

async function gerarHashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const chave = await scrypt(String(senha), sal, TAM_CHAVE, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${b64(sal)}$${b64(chave)}`;
}

async function conferirSenha(senha, armazenado) {
  const partes = String(armazenado || '').split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') {
    // Mesmo custo de uma conferência real, para não revelar se o usuário existe.
    await scrypt(String(senha), 'sal-falso', TAM_CHAVE, PARAMS);
    return false;
  }
  const [, N, r, p, sal, esperado] = partes;
  const alvo = Buffer.from(esperado, 'base64url');
  const chave = await scrypt(String(senha), Buffer.from(sal, 'base64url'), alvo.length, { N: Number(N), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(chave, alvo);
}

const assinar = (dados) => b64(crypto.createHmac('sha256', obterSegredo()).update(dados).digest());
const impressaoSenha = (hash) => b64(crypto.createHash('sha256').update(String(hash)).digest()).slice(0, 12);

function emitirToken(profissional) {
  const exp = Math.floor(Date.now() / 1000) + horasSessao * 3600;
  const corpo = b64(JSON.stringify({ sub: profissional.id_profissional, sv: impressaoSenha(profissional.senha_hash), exp }));
  return { token: `${corpo}.${assinar(corpo)}`, expira_em: new Date(exp * 1000).toISOString() };
}

/** Devolve { sub, sv } se o token for autêntico e não expirado; senão null. */
function lerToken(token) {
  const [corpo, assinatura] = String(token || '').split('.');
  if (!corpo || !assinatura) return null;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !crypto.timingSafeEqual(esperado, recebido)) return null;
  try {
    const dados = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
    if (!Number.isInteger(dados.sub) || typeof dados.exp !== 'number' || dados.exp * 1000 < Date.now()) return null;
    return dados;
  } catch {
    return null;
  }
}

/**
 * Limite simples de tentativas de login (memória do processo).
 * Chaves "e:<email>" (10 falhas) e "i:<ip>" (50 falhas, pois uma rede pode ter vários usuários)
 * por janela de 15 minutos.
 */
const tentativas = new Map();
const JANELA_MS = 15 * 60 * 1000;
const maxFalhas = (chave) => (chave.startsWith('i:') ? 50 : 10);
function bloqueado(chave) {
  const t = tentativas.get(chave);
  if (!t) return false;
  if (Date.now() - t.inicio > JANELA_MS) { tentativas.delete(chave); return false; }
  return t.falhas >= maxFalhas(chave);
}
function registrarFalha(chave) {
  const t = tentativas.get(chave);
  if (!t || Date.now() - t.inicio > JANELA_MS) tentativas.set(chave, { inicio: Date.now(), falhas: 1 });
  else t.falhas += 1;
}
const limparFalhas = (chave) => tentativas.delete(chave);

module.exports = { obterSegredo, gerarHashSenha, conferirSenha, emitirToken, lerToken, impressaoSenha, bloqueado, registrarFalha, limparFalhas };
