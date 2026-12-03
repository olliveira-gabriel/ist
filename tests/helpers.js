'use strict';
/**
 * Infraestrutura de testes: banco PostgreSQL embutido em memória (PGlite) recriado
 * do zero com os mesmos scripts SQL da entrega. Com TEST_DATABASE_URL definido,
 * os testes rodam num PostgreSQL real (o banco indicado é APAGADO e recriado).
 */
process.env.PGLITE_DIR = 'memory';
const { conectar, desconectar } = require('../src/db');
const { recriar } = require('../src/db/migrar');
const { criarApp } = require('../src/app');

async function prepararBanco({ comDemo = true } = {}) {
  const banco = await conectar({ databaseUrl: process.env.TEST_DATABASE_URL || null, pgliteDir: 'memory' });
  await recriar(banco, { comDemo });
  return banco;
}

async function iniciarServidor() {
  await prepararBanco();
  const app = criarApp();
  const servidor = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  return {
    app,
    url: `http://127.0.0.1:${servidor.address().port}`,
    async fechar() { await new Promise((ok) => servidor.close(ok)); await desconectar(); },
  };
}

/** Ids dos profissionais de demonstração por perfil. */
async function idPerfil(query, perfil) {
  const r = await query('SELECT id_profissional FROM profissional WHERE perfil_acesso = $1 ORDER BY 1 LIMIT 1', [perfil]);
  return r.rows[0].id_profissional;
}

module.exports = { prepararBanco, iniciarServidor, idPerfil, desconectar };
