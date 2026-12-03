'use strict';
/**
 * Acesso às funções de regra do banco (esquema "ist") para os testes unitários.
 * O banco em memória recebe só a estrutura e a API (sem dados). As funções têm a mesma
 * interface dos antigos serviços JavaScript, mas são assíncronas.
 */
process.env.PGLITE_DIR = 'memory';
const { conectar, desconectar, query } = require('../src/db');
const { instalarEstruturaEApi } = require('../src/db/migrar');

const j = (v) => (v === undefined ? null : JSON.stringify(v));
const um = async (sql, params) => (await query(sql, params)).rows[0].r;

async function preparar() {
  const banco = await conectar({ databaseUrl: null, pgliteDir: 'memory' });
  await instalarEstruturaEApi(banco);
}

module.exports = {
  preparar,
  desconectar,
  interpretarResultado: (t) => um('SELECT ist.interpretar_resultado($1) r', [t]),
  converterUnidade: (v, de, para) => um('SELECT ist.converter_unidade($1::numeric, $2, $3) r', [v, de, para]),
  descreverLimite: (min, max, u) => um('SELECT ist.descrever_limite($1::numeric, $2::numeric, $3) r', [min, max, u]),
  legislacaoVigente: (leg, data) => um('SELECT ist.legislacao_vigente($1::jsonb, $2) r', [j(leg), data ?? null]),
  avaliar: ({ resultado, unidadeResultado, criterio, legislacao, dataReferencia }) =>
    um('SELECT ist.avaliar($1::jsonb, $2, $3::jsonb, $4::jsonb, $5) r',
      [j(resultado), unidadeResultado ?? null, j(criterio), j(legislacao), dataReferencia ?? null]),
  gerarParecer: (av, qtd = 1) => um('SELECT ist.gerar_parecer($1::jsonb, $2) r', [j(av), qtd]),
  mannKendall: (ys) => um('SELECT ist.mann_kendall(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::float8)) r', [j(ys)]),
  inclinacaoSen: (pts) => um('SELECT ist.inclinacao_sen($1::jsonb) r', [j(pts)]),
  analisar: (pts, p) => um('SELECT ist.analisar($1::jsonb, $2::jsonb) r', [j(pts), j(p)]),
};
