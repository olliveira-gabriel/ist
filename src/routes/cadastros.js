'use strict';
/** Clientes (UC01), pontos de coleta (UC02), ensaios/unidades/matrizes (UC03), profissionais/células (UC04). */
const express = require('express');
const { query } = require('../db');
const u = require('./_util');
const { z } = u;

const r = express.Router();

// ------------------------------- Clientes -------------------------------
const clienteSchema = z.object({
  razao_social: u.texto(150, 'Razão social'),
  cnpj: u.opc(z.string().trim().regex(/^[\d./-]{11,20}$/, 'CNPJ inválido: use somente números, ponto, barra e hífen.')),
  email: u.opc(z.string().trim().max(150).email('E-mail inválido.')),
  telefone: u.textoOpc(20, 'Telefone'),
});

r.get('/clientes', async (req, res) => {
  const busca = req.query.busca ? `%${req.query.busca}%` : null;
  const x = await query(
    `SELECT c.*, (SELECT count(*)::int FROM ponto_coleta p WHERE p.fk_cliente_id_cliente = c.id_cliente) AS qtd_pontos,
            (SELECT count(*)::int FROM proposta_comercial p WHERE p.fk_cliente_id_cliente = c.id_cliente) AS qtd_propostas
       FROM cliente c WHERE ($1::text IS NULL OR c.razao_social ILIKE $1 OR c.cnpj ILIKE $1)
      ORDER BY c.razao_social`, [busca]);
  res.json(x.rows);
});
r.get('/clientes/:id', async (req, res) => {
  const id = u.idParam(req);
  const c = await u.buscarOu404('SELECT * FROM cliente WHERE id_cliente = $1', [id], 'Cliente não encontrado.');
  const pontos = await query('SELECT * FROM ponto_coleta WHERE fk_cliente_id_cliente = $1 ORDER BY codigo_ponto', [id]);
  const propostas = await query('SELECT * FROM proposta_comercial WHERE fk_cliente_id_cliente = $1 ORDER BY data_inicio DESC', [id]);
  res.json({ ...c, pontos: pontos.rows, propostas: propostas.rows });
});
r.post('/clientes', async (req, res) => {
  const d = clienteSchema.parse(req.body);
  const s = u.sqlInsert('cliente', d, 'id_cliente');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_cliente: x.rows[0].id_cliente, mensagem: 'Cliente cadastrado.' });
});
r.put('/clientes/:id', async (req, res) => {
  const id = u.idParam(req);
  const d = clienteSchema.parse(req.body);
  const s = u.sqlUpdate('cliente', d, 'id_cliente', id);
  const x = await query(s.sql, s.params);
  if (!x.rows.length) return res.status(404).json({ erro: 'Cliente não encontrado.' });
  res.json({ mensagem: 'Cliente atualizado.' });
});
r.delete('/clientes/:id', async (req, res) => {
  const id = u.idParam(req);
  const x = await query('DELETE FROM cliente WHERE id_cliente = $1 RETURNING id_cliente', [id]);
  if (!x.rows.length) return res.status(404).json({ erro: 'Cliente não encontrado.' });
  res.json({ mensagem: 'Cliente excluído.' });
});

// ---------------------------- Pontos de coleta ----------------------------
const pontoSchema = z.object({
  codigo_ponto: u.texto(30, 'Código do ponto'),
  nome_ponto: u.texto(100, 'Nome do ponto'),
  descricao: u.textoOpc(150, 'Descrição'),
  latitude: u.opc(z.coerce.number().min(-90, 'Latitude entre -90 e 90.').max(90, 'Latitude entre -90 e 90.')),
  longitude: u.opc(z.coerce.number().min(-180, 'Longitude entre -180 e 180.').max(180, 'Longitude entre -180 e 180.')),
  ativo: u.booleano.default(true),
  bairro: u.textoOpc(100, 'Bairro'),
  cidade: u.textoOpc(100, 'Cidade'),
  uf: u.textoOpc(20, 'UF'),
  fk_cliente_id_cliente: u.inteiro('Cliente'),
});

r.get('/pontos', async (req, res) => {
  const cliente = req.query.cliente ? Number(req.query.cliente) : null;
  const x = await query(
    `SELECT p.*, c.razao_social,
            (SELECT count(*)::int FROM amostra a WHERE a.fk_ponto_coleta_id_ponto_coleta = p.id_ponto_coleta) AS qtd_amostras
       FROM ponto_coleta p JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente
      WHERE ($1::int IS NULL OR p.fk_cliente_id_cliente = $1)
      ORDER BY c.razao_social, p.codigo_ponto`, [cliente]);
  res.json(x.rows);
});
r.get('/pontos/:id', async (req, res) => {
  const id = u.idParam(req);
  res.json(await u.buscarOu404(
    'SELECT p.*, c.razao_social FROM ponto_coleta p JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente WHERE id_ponto_coleta = $1',
    [id], 'Ponto de coleta não encontrado.'));
});
r.post('/pontos', async (req, res) => {
  const d = pontoSchema.parse(req.body);
  const s = u.sqlInsert('ponto_coleta', d, 'id_ponto_coleta');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_ponto_coleta: x.rows[0].id_ponto_coleta, mensagem: 'Ponto de coleta cadastrado.' });
});
r.put('/pontos/:id', async (req, res) => {
  const id = u.idParam(req);
  const s = u.sqlUpdate('ponto_coleta', pontoSchema.parse(req.body), 'id_ponto_coleta', id);
  const x = await query(s.sql, s.params);
  if (!x.rows.length) return res.status(404).json({ erro: 'Ponto de coleta não encontrado.' });
  res.json({ mensagem: 'Ponto de coleta atualizado.' });
});
r.delete('/pontos/:id', async (req, res) => {
  const x = await query('DELETE FROM ponto_coleta WHERE id_ponto_coleta = $1 RETURNING 1', [u.idParam(req)]);
  if (!x.rows.length) return res.status(404).json({ erro: 'Ponto de coleta não encontrado.' });
  res.json({ mensagem: 'Ponto de coleta excluído.' });
});

// -------------------------------- Ensaios --------------------------------
const ensaioSchema = z.object({
  codigo_ensaio: u.texto(20, 'Código do ensaio'),
  descricao: u.texto(150, 'Descrição'),
  tipo_ensaio: u.textoOpc(50, 'Tipo'),
  ativo: u.booleano.default(true),
  fk_unidade_medida_id_unidade_medida: u.opc(u.inteiro('Unidade')),
});
r.get('/ensaios', async (req, res) => {
  const busca = req.query.busca ? `%${req.query.busca}%` : null;
  const limite = Math.min(Number(req.query.limite) || 500, 1000);
  const x = await query(
    `SELECT e.*, u.sigla AS unidade,
            (SELECT count(*)::int FROM criterio_regulatorio c WHERE c.fk_ensaio_id_ensaio = e.id_ensaio) AS qtd_criterios
       FROM ensaio e LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
      WHERE ($1::text IS NULL OR e.descricao ILIKE $1 OR e.codigo_ensaio ILIKE $1)
      ORDER BY e.descricao, e.codigo_ensaio LIMIT $2`, [busca, limite]);
  res.json(x.rows);
});
r.post('/ensaios', async (req, res) => {
  const s = u.sqlInsert('ensaio', ensaioSchema.parse(req.body), 'id_ensaio');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_ensaio: x.rows[0].id_ensaio, mensagem: 'Ensaio cadastrado.' });
});
r.put('/ensaios/:id', async (req, res) => {
  const s = u.sqlUpdate('ensaio', ensaioSchema.parse(req.body), 'id_ensaio', u.idParam(req));
  const x = await query(s.sql, s.params);
  if (!x.rows.length) return res.status(404).json({ erro: 'Ensaio não encontrado.' });
  res.json({ mensagem: 'Ensaio atualizado.' });
});

// ------------------------- Tabelas de apoio (consulta) -------------------------
r.get('/unidades', async (_req, res) => res.json((await query('SELECT * FROM unidade_medida ORDER BY sigla')).rows));
r.get('/celulas', async (_req, res) => res.json((await query('SELECT * FROM celula_realizacao ORDER BY sigla')).rows));
r.get('/profissionais', async (_req, res) => res.json((await query(
  'SELECT id_profissional, nome, matricula, registro_profissional, funcao, email, perfil_acesso, ativo FROM profissional ORDER BY nome')).rows));
r.get('/origens', async (_req, res) => res.json((await query(
  `SELECT o.id_origem, o.descricao, m.id_matriz, m.nome_matriz FROM origem_amostra o
     JOIN matriz m ON m.id_matriz = o.fk_matriz_id_matriz ORDER BY m.nome_matriz, o.descricao`)).rows));

module.exports = r;
