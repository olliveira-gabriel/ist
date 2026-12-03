'use strict';
const config = require('./config');
const { conectar, desconectar } = require('./db');
const { recriar, esquemaExiste, atualizarEsquema, aplicarSenhaInicial, contarComSenha } = require('./db/migrar');
const { obterSegredo } = require('./services/autenticacao');
const { criarApp } = require('./app');

(async () => {
  obterSegredo(); // em produção, falha logo se SESSION_SECRET não estiver definido
  const banco = await conectar();
  if (!(await esquemaExiste(banco))) {
    console.log('Banco vazio: criando esquema e carregando dados de referência e de demonstração...');
    await recriar(banco, { comDemo: true });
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
  console.error('Falha ao iniciar:', e.message);
  process.exit(1);
});
