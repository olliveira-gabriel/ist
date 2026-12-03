'use strict';
const { ZodError } = require('zod');

class ErroNegocio extends Error {
  constructor(status, mensagem, detalhes) {
    super(mensagem);
    this.status = status;
    this.detalhes = detalhes;
  }
}

// Tradução dos erros do PostgreSQL para mensagens úteis ao usuário.
const NOMES_RESTRICAO = {
  uq_ponto_codigo_cliente: 'Já existe um ponto com este código para o cliente.',
  cliente_cnpj_key: 'Já existe um cliente com este CNPJ.',
  amostra_codigo_interno_key: 'Já existe uma amostra com este código interno.',
  proposta_comercial_numero_proposta_key: 'Já existe uma proposta com este número.',
  relatorio_numero_relatorio_key: 'Já existe um relatório com este número.',
  ensaio_codigo_ensaio_key: 'Já existe um ensaio com este código.',
  uq_criterio_classe_ensaio_origem: 'Já existe um critério para este ensaio nesta classe e origem.',
  uq_contem_ordem: 'Ordem de legislação repetida no relatório.',
  ck_contem_ordem: 'Um relatório aceita no máximo três legislações.',
  ck_amostra_datas: 'A data de recebimento não pode ser anterior à data de coleta.',
  ck_proposta_datas: 'A data de fim não pode ser anterior à data de início.',
  ck_criterio_faixa: 'O valor mínimo não pode ser maior que o valor máximo.',
  ck_resultado_datas: 'A data de conclusão do ensaio não pode ser anterior à de início.',
  ck_resultado_limites: 'O limite de detecção não pode ser maior que o limite de quantificação.',
  fk_contem_classe_da_legislacao: 'A classe escolhida não pertence à legislação.',
};

function traduzirPg(e) {
  const r = NOMES_RESTRICAO[e.constraint];
  switch (e.code) {
    case '23505': return [409, r || 'Registro duplicado.'];
    case '23503':
      return e.message.includes('update or delete') || /is still referenced/.test(e.detail || '')
        ? [409, 'Não é possível excluir: o registro está em uso por outros cadastros.']
        : [422, r || 'Referência inválida: o registro relacionado não existe.'];
    case '23502': return [422, `Campo obrigatório não informado: ${e.column}.`];
    case '23514': return [422, r || `Valor inválido (${e.constraint}).`];
    case '22P02': case '22007': case '22008': return [400, 'Formato de valor inválido.'];
    case '22001': return [422, 'Texto maior que o permitido para o campo.'];
    case '22003': return [422, 'Número fora da faixa permitida.'];
    default: return null;
  }
}

// eslint-disable-next-line no-unused-vars
function tratarErros(err, req, res, next) {
  if (err instanceof ErroNegocio) return res.status(err.status).json({ erro: err.message, detalhes: err.detalhes });
  if (err instanceof ZodError) {
    return res.status(422).json({
      erro: 'Dados inválidos.',
      detalhes: err.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
    });
  }
  if (err && err.code && typeof err.code === 'string') {
    const t = traduzirPg(err);
    if (t) return res.status(t[0]).json({ erro: t[1] });
  }
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' });
  console.error(err);
  return res.status(500).json({ erro: 'Erro interno. Tente novamente ou contate o suporte.' });
}

module.exports = { ErroNegocio, tratarErros };
