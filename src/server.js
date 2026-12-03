'use strict';
/** Servidor LOCAL: imita o Supabase (login + API SQL) sobre o banco local. Em produção não há servidor. */
const config = require('./config');
const { conectar, desconectar } = require('./db');
const { recriar, esquemaExiste, atualizarEsquema, aplicarSenhaInicial, contarComSenha } = require('./db/migrar');
const { obterSegredo } = require('./services/autenticacao');
const { criarApp } = require('./app');

(async () => {
  obterSegredo(); // em produção, falha logo se SESSION_SECRET não estiver definido
  const banco = await conectar();
  await banco.query('SELECT 1'); // testa a conexão antes de tudo
  console.log(`Conectado ao banco (${banco.tipo}).`);
  if (!(await esquemaExiste(banco))) {
    console.log('Banco vazio: criando esquema e carregando dados de referência e de demonstração...');
    const inicio = Date.now();
    await recriar(banco, { comDemo: true });
    console.log(`Banco preparado em ${Math.round((Date.now() - inicio) / 1000)} s.`);
  } else {
    await atualizarEsquema(banco);
    const n = await aplicarSenhaInicial(banco);
    if (n) console.log(`Senha inicial definida para ${n} profissional(is).`);
  }
  if (!(await contarComSenha(banco))) {
    console.warn('Atenção: nenhum profissional tem senha, então ninguém consegue entrar. '
      + 'Defina SENHA_INICIAL e reinicie, ou use: npm run senha -- <email> <senha>');
  }
  const app = criarApp();
  const servidor = app.listen(config.porta, () => {
    console.log(`IST Ambiental — protótipo em http://localhost:${config.porta}  (banco: ${banco.tipo})`);
  });
  const encerrar = async () => {
    servidor.close();
    await desconectar();
    process.exit(0);
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
})().catch((e) => {
  console.error('Falha ao iniciar:', e.code ? `[${e.code}]` : '', e.message);
  const d = dica(e);
  if (d) console.error(`>>> Como resolver: ${d}`);
  process.exit(1);
});

/** Explica, em português, as falhas mais comuns de conexão com o banco (principalmente Supabase). */
function dica(e) {
  const url = process.env.DATABASE_URL || '';
  const m = `${e.code || ''} ${e.message || ''}`;
  if (url.includes('[YOUR-PASSWORD]') || /\[[^\]]*\]@/.test(url)) {
    return 'a DATABASE_URL ainda tem [YOUR-PASSWORD] ou colchetes: troque pela senha do banco, sem colchetes.';
  }
  if (/@db\.[a-z0-9]+\.supabase\.co/i.test(url) || /ENETUNREACH|EHOSTUNREACH/.test(m)) {
    return 'use a URI do "Session pooler" do Supabase (host ...pooler.supabase.com, porta 5432), e não a "Direct connection": o Render não acessa IPv6.';
  }
  if (e.code === '28P01' || /password authentication failed/i.test(m)) {
    return 'senha do banco incorreta na DATABASE_URL. Confira a senha (Supabase → Project Settings → Database) e codifique caracteres especiais: ! → %21, @ → %40, # → %23.';
  }
  if (/Tenant or user not found/i.test(m)) {
    return 'usuário ou região errados: copie de novo a URI do Session pooler. O usuário deve ser postgres.<id-do-projeto>.';
  }
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/.test(m)) return 'o endereço do banco na DATABASE_URL não existe. Copie a URI de novo no Supabase (Connect).';
  if (/Invalid URL|ERR_INVALID_URL/i.test(m)) return 'a DATABASE_URL está malformada. Ela deve começar com postgresql:// e não pode ter espaços.';
  if (/ETIMEDOUT|timeout|ECONNREFUSED/i.test(m)) {
    return 'o banco não respondeu. Confira host e porta (5432) e se o projeto do Supabase não está pausado (no plano gratuito, ele pausa após 7 dias sem uso).';
  }
  if (/SESSION_SECRET/.test(m)) return 'no Render, confira a variável SESSION_SECRET (o render.yaml gera automaticamente).';
  return null;
}
