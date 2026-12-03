'use strict';
const config = require('./config');
const { conectar, desconectar } = require('./db');
const { recriar, esquemaExiste } = require('./db/migrar');
const { criarApp } = require('./app');

(async () => {
  const banco = await conectar();
  if (!(await esquemaExiste(banco))) {
    console.log('Banco vazio: criando esquema e carregando dados de referência e de demonstração...');
    await recriar(banco, { comDemo: true });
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
