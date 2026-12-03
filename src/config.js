'use strict';
require('dotenv').config({ quiet: true });

const num = (v, padrao) => (v === undefined || v === '' ? padrao : Number(v));

/**
 * Configuração do servidor LOCAL. Os parâmetros da análise histórica ficam no banco
 * (tabela ist.parametro, arquivo database/07_api_nucleo.sql), valendo também no Supabase.
 */
module.exports = {
  porta: num(process.env.PORT, 3000),
};
