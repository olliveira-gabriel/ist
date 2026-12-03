'use strict';
/**
 * Camada de acesso ao banco.
 * - Com DATABASE_URL definido: PostgreSQL real (driver "pg").
 * - Sem DATABASE_URL: PostgreSQL embutido (PGlite), gravado em PGLITE_DIR
 *   ou em memória quando PGLITE_DIR=memory (usado pelos testes).
 * As duas opções executam o mesmo SQL (PostgreSQL), com parâmetros $1, $2...
 */
const path = require('path');

// Tipos devolvidos de forma idêntica nos dois drivers:
// numeric -> number; date/timestamp -> texto ISO (sem conversão de fuso).
const NUMERIC = 1700, INT8 = 20, DATE = 1082, TIMESTAMP = 1114, TIMESTAMPTZ = 1184;
const parsers = {
  [NUMERIC]: (v) => (v === null ? null : Number(v)),
  [INT8]: (v) => (v === null ? null : Number(v)),
  [DATE]: (v) => v,
  [TIMESTAMP]: (v) => (v === null ? null : String(v).replace(' ', 'T').slice(0, 19)),
  [TIMESTAMPTZ]: (v) => v,
};

let impl = null;

async function criarPglite(dir) {
  const { PGlite } = require('@electric-sql/pglite');
  const dataDir = dir === 'memory' ? undefined : path.resolve(dir);
  if (dataDir) require('fs').mkdirSync(path.dirname(dataDir), { recursive: true });
  // Atenção: com dataDir indefinido, o PGlite só lê as opções se vierem como 1º argumento.
  const db = dataDir ? new PGlite(dataDir, { parsers }) : new PGlite({ parsers });
  await db.waitReady;
  return {
    tipo: dir === 'memory' ? 'pglite (memória)' : `pglite (${dataDir})`,
    query: (sql, params = []) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(async (tx) => fn({ query: (s, p = []) => tx.query(s, p, { parsers }) })),
    close: () => db.close(),
  };
}

function criarPg(url) {
  const pg = require('pg');
  for (const [oid, fn] of Object.entries(parsers)) pg.types.setTypeParser(Number(oid), fn);
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return {
    tipo: 'postgresql',
    query: (sql, params = []) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const r = await fn({ query: (s, p = []) => client.query(s, p) });
        await client.query('COMMIT');
        return r;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function conectar(opcoes = {}) {
  if (impl) return impl;
  const url = 'databaseUrl' in opcoes ? opcoes.databaseUrl : process.env.DATABASE_URL;
  impl = url ? criarPg(url) : await criarPglite(opcoes.pgliteDir ?? process.env.PGLITE_DIR ?? './data/pgdata');
  return impl;
}

function db() {
  if (!impl) throw new Error('Banco não inicializado: chame conectar() antes.');
  return impl;
}

async function desconectar() {
  if (impl) { await impl.close(); impl = null; }
}

module.exports = {
  conectar,
  desconectar,
  db,
  query: (sql, params) => db().query(sql, params),
  transaction: (fn) => db().transaction(fn),
};
