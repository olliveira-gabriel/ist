'use strict';
/** Propostas comerciais e itens (UC06, UC08). */
const express = require('express');
const { query, transaction } = require('../db');
const u = require('./_util');
const { z } = u;
const { ErroNegocio } = require('../middleware/erros');

const r = express.Router();
const STATUS = ['EM_ELABORACAO', 'ENVIADA', 'APROVADA', 'RECUSADA', 'ENCERRADA'];

const itemSchema = z.object({
  fk_ensaio_id_ensaio: u.inteiro('Ensaio'),
  quantidade_prevista: z.coerce.number({ error: 'Quantidade deve ser numérica.' }).int().positive('Quantidade deve ser maior que zero.'),
  frequencia: u.textoOpc(50, 'Frequência'),
  prazo_previsto: u.textoOpc(50, 'Prazo previsto'),
  observacao: u.textoOpc(5000, 'Observação'),
  status_item: z.enum(['PREVISTO', 'EM_EXECUCAO', 'CONCLUIDO', 'CANCELADO']).default('PREVISTO'),
});
const propostaSchema = z.object({
  numero_proposta: u.texto(20, 'Número da proposta'),
  data_inicio: u.data('Data de início'),
  data_fim: u.opc(u.data('Data de fim')),
  status_proposta: z.enum(STATUS, { error: 'Status inválido.' }).default('EM_ELABORACAO'),
  observacoes: u.textoOpc(5000, 'Observações'),
  fk_cliente_id_cliente: u.inteiro('Cliente'),
  itens: z.array(itemSchema).default([]),
}).refine((p) => !p.data_fim || p.data_fim >= p.data_inicio, { message: 'A data de fim não pode ser anterior à de início.', path: ['data_fim'] });

r.get('/propostas', async (req, res) => {
  const x = await query(
    `SELECT p.*, c.razao_social,
            (SELECT count(*)::int FROM item_proposta i WHERE i.fk_proposta_comercial_id_proposta = p.id_proposta) AS qtd_itens
       FROM proposta_comercial p JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente
      WHERE ($1::int IS NULL OR p.fk_cliente_id_cliente = $1) AND ($2::text IS NULL OR p.status_proposta = $2)
      ORDER BY p.data_inicio DESC, p.numero_proposta`,
    [req.query.cliente ? Number(req.query.cliente) : null, req.query.status || null]);
  res.json(x.rows);
});

r.get('/propostas/:id', async (req, res) => {
  const id = u.idParam(req);
  const p = await u.buscarOu404(
    'SELECT p.*, c.razao_social FROM proposta_comercial p JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente WHERE id_proposta = $1',
    [id], 'Proposta não encontrada.');
  const itens = await query(
    `SELECT i.*, e.codigo_ensaio, e.descricao AS ensaio FROM item_proposta i JOIN ensaio e ON e.id_ensaio = i.fk_ensaio_id_ensaio
      WHERE i.fk_proposta_comercial_id_proposta = $1 ORDER BY i.id_item_proposta`, [id]);
  res.json({ ...p, itens: itens.rows });
});

async function gravarItens(tx, idProposta, itens) {
  await tx.query('DELETE FROM item_proposta WHERE fk_proposta_comercial_id_proposta = $1', [idProposta]);
  for (const it of itens) {
    const s = u.sqlInsert('item_proposta', { ...it, fk_proposta_comercial_id_proposta: idProposta }, 'id_item_proposta');
    await tx.query(s.sql, s.params);
  }
}

r.post('/propostas', async (req, res) => {
  const { itens, ...d } = propostaSchema.parse(req.body);
  const id = await transaction(async (tx) => {
    const s = u.sqlInsert('proposta_comercial', d, 'id_proposta');
    const x = await tx.query(s.sql, s.params);
    await gravarItens(tx, x.rows[0].id_proposta, itens);
    return x.rows[0].id_proposta;
  });
  res.status(201).json({ id_proposta: id, mensagem: 'Proposta cadastrada.' });
});

r.put('/propostas/:id', async (req, res) => {
  const id = u.idParam(req);
  const { itens, ...d } = propostaSchema.parse(req.body);
  await transaction(async (tx) => {
    const atual = await tx.query('SELECT status_proposta FROM proposta_comercial WHERE id_proposta = $1', [id]);
    if (!atual.rows.length) throw new ErroNegocio(404, 'Proposta não encontrada.');
    if (atual.rows[0].status_proposta === 'ENCERRADA') throw new ErroNegocio(409, 'Proposta encerrada não pode ser alterada.');
    const s = u.sqlUpdate('proposta_comercial', d, 'id_proposta', id);
    await tx.query(s.sql, s.params);
    await gravarItens(tx, id, itens);
  });
  res.json({ mensagem: 'Proposta atualizada.' });
});

r.delete('/propostas/:id', async (req, res) => {
  const id = u.idParam(req);
  const x = await query("DELETE FROM proposta_comercial WHERE id_proposta = $1 AND status_proposta IN ('EM_ELABORACAO','RECUSADA') RETURNING 1", [id]);
  if (!x.rows.length) throw new ErroNegocio(409, 'Só é possível excluir propostas em elaboração ou recusadas.');
  res.json({ mensagem: 'Proposta excluída.' });
});

module.exports = r;
