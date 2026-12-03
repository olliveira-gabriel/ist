'use strict';
require('dotenv').config({ quiet: true });

const num = (v, padrao) => (v === undefined || v === '' ? padrao : Number(v));

/**
 * Parâmetros da análise histórica. NÃO são regras regulatórias: são parâmetros
 * estatísticos propostos pela equipe, a validar com o IST Ambiental
 * (docs/regras-de-negocio.md, RN-HI-*).
 */
module.exports = {
  porta: num(process.env.PORT, 3000),
  historico: {
    minPontosTendencia: num(process.env.HIST_MIN_PONTOS_TENDENCIA, 5),
    alfaTendencia: num(process.env.HIST_ALFA_TENDENCIA, 0.05),
    minPontosDesvio: num(process.env.HIST_MIN_PONTOS_DESVIO, 4),
    zDesvio: num(process.env.HIST_Z_DESVIO, 3),
    minRecorrencia: num(process.env.HIST_MIN_RECORRENCIA, 2),
  },
};
