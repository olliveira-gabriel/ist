#!/usr/bin/env node
/**
 * Recria o banco do zero: estrutura (01–03) + referência (04) + demonstração (05).
 *   npm run db:reset              -> com dados de demonstração
 *   npm run db:reset -- --sem-demo -> só estrutura e dados de referência
 * Usa DATABASE_URL (PostgreSQL) se definido; senão, PGlite em PGLITE_DIR (./data/pgdata).
 */
'use strict';
require('dotenv').config({ quiet: true });
const { conectar, desconectar, query } = require('../src/db');
const { recriar } = require('../src/db/migrar');

(async () => {
  const banco = await conectar();
  console.log(`Banco: ${banco.tipo}`);
  const arquivos = await recriar(banco, { comDemo: !process.argv.includes('--sem-demo') });
  console.log(`Executados: ${arquivos.join(', ')}`);
  const tabelas = ['cliente', 'ponto_coleta', 'proposta_comercial', 'amostra', 'ensaio', 'resultado_ensaio',
    'legislacao', 'classe_legislacao', 'criterio_regulatorio', 'relatorio', 'profissional'];
  for (const t of tabelas) {
    const r = await query(`SELECT count(*)::int AS n FROM ${t}`);
    console.log(`  ${t.padEnd(22)} ${r.rows[0].n}`);
  }
  await desconectar();
})().catch(async (e) => {
  console.error('Falha ao recriar o banco:', e.message);
  await desconectar();
  process.exit(1);
});
