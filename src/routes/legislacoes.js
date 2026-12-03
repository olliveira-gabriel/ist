'use strict';
/** Legislações, classes e critérios regulatórios (UC05). */
const express = require('express');
const { query, transaction } = require('../db');
const u = require('./_util');
const { z } = u;
const { ErroNegocio } = require('../middleware/erros');
const { descreverLimite } = require('../services/regras-avaliacao');

const r = express.Router();
const EDITORES = ['GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO'];

r.get('/legislacoes', async (_req, res) => {
  const x = await query(
    `SELECT l.*,
            (SELECT string_agg(o.sigla, ', ') FROM orgao_emissor o WHERE o.fk_legislacao_id_legislacao = l.id_legislacao) AS orgaos,
            (SELECT count(*)::int FROM legislacao_classe_possui p WHERE p.fk_legislacao_id_legislacao = l.id_legislacao) AS qtd_classes,
            (SELECT count(*)::int FROM criterio_regulatorio c JOIN legislacao_classe_possui p
                ON p.fk_classe_legislacao_id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
              WHERE p.fk_legislacao_id_legislacao = l.id_legislacao) AS qtd_criterios
       FROM legislacao l ORDER BY qtd_criterios DESC, l.nome_legislacao`);
  res.json(x.rows);
});

/** Legislações com suas classes — usado na seleção da conferência. */
r.get('/legislacoes/classes', async (_req, res) => {
  const x = await query(
    `SELECT l.id_legislacao, l.nome_legislacao, l.data_inicio_vigencia, l.data_fim_vigencia,
            c.id_classe_legislacao, c.nome_classe,
            (SELECT count(*)::int FROM criterio_regulatorio cr WHERE cr.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao) AS qtd_criterios
       FROM legislacao l
       JOIN legislacao_classe_possui p ON p.fk_legislacao_id_legislacao = l.id_legislacao
       JOIN classe_legislacao c ON c.id_classe_legislacao = p.fk_classe_legislacao_id_classe_legislacao
      ORDER BY l.nome_legislacao, c.nome_classe`);
  res.json(x.rows);
});

r.get('/legislacoes/:id', async (req, res) => {
  const id = u.idParam(req);
  const l = await u.buscarOu404('SELECT * FROM legislacao WHERE id_legislacao = $1', [id], 'Legislação não encontrada.');
  const classes = await query(
    `SELECT c.*, (SELECT count(*)::int FROM criterio_regulatorio cr WHERE cr.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao) AS qtd_criterios
       FROM classe_legislacao c JOIN legislacao_classe_possui p ON p.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao
      WHERE p.fk_legislacao_id_legislacao = $1 ORDER BY c.nome_classe`, [id]);
  const orgaos = await query('SELECT * FROM orgao_emissor WHERE fk_legislacao_id_legislacao = $1', [id]);
  res.json({ ...l, classes: classes.rows, orgaos: orgaos.rows });
});

const legislacaoSchema = z.object({
  nome_legislacao: u.texto(150, 'Nome da legislação'),
  numero_legislacao: u.textoOpc(50, 'Número'),
  descricao: u.textoOpc(10000, 'Descrição'),
  data_inicio_vigencia: u.opc(u.data('Início da vigência')),
  data_fim_vigencia: u.opc(u.data('Fim da vigência')),
}).refine((l) => !l.data_fim_vigencia || !l.data_inicio_vigencia || l.data_fim_vigencia >= l.data_inicio_vigencia,
  { message: 'O fim da vigência não pode ser anterior ao início.', path: ['data_fim_vigencia'] });

r.post('/legislacoes', u.exigirPerfil(...EDITORES), async (req, res) => {
  const s = u.sqlInsert('legislacao', legislacaoSchema.parse(req.body), 'id_legislacao');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_legislacao: x.rows[0].id_legislacao, mensagem: 'Legislação cadastrada.' });
});
r.put('/legislacoes/:id', u.exigirPerfil(...EDITORES), async (req, res) => {
  const s = u.sqlUpdate('legislacao', legislacaoSchema.parse(req.body), 'id_legislacao', u.idParam(req));
  const x = await query(s.sql, s.params);
  if (!x.rows.length) throw new ErroNegocio(404, 'Legislação não encontrada.');
  res.json({ mensagem: 'Legislação atualizada.' });
});

r.post('/legislacoes/:id/classes', u.exigirPerfil(...EDITORES), async (req, res) => {
  const id = u.idParam(req);
  const d = z.object({ nome_classe: u.texto(50, 'Nome da classe'), descricao: u.textoOpc(5000, 'Descrição') }).parse(req.body);
  const idClasse = await transaction(async (tx) => {
    const c = await tx.query('INSERT INTO classe_legislacao (nome_classe, descricao) VALUES ($1,$2) RETURNING id_classe_legislacao', [d.nome_classe, d.descricao]);
    await tx.query('INSERT INTO legislacao_classe_possui VALUES ($1,$2)', [id, c.rows[0].id_classe_legislacao]);
    return c.rows[0].id_classe_legislacao;
  });
  res.status(201).json({ id_classe_legislacao: idClasse, mensagem: 'Classe cadastrada.' });
});

// ------------------------------- Critérios -------------------------------
r.get('/criterios', async (req, res) => {
  const busca = req.query.busca ? `%${req.query.busca}%` : null;
  const x = await query(
    `SELECT cr.*, e.codigo_ensaio, e.descricao AS ensaio, un.sigla AS unidade, o.descricao AS origem,
            cl.nome_classe, l.id_legislacao, l.nome_legislacao,
            (SELECT count(*)::int FROM avaliacao_conformidade av WHERE av.fk_criterio_id_criterio = cr.id_criterio) AS qtd_avaliacoes
       FROM criterio_regulatorio cr
       JOIN ensaio e ON e.id_ensaio = cr.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida un ON un.id_unidade_medida = cr.fk_unidade_medida_id_unidade_medida
       LEFT JOIN origem_amostra o ON o.id_origem = cr.fk_origem_amostra_id_origem
       JOIN classe_legislacao cl ON cl.id_classe_legislacao = cr.fk_classe_legislacao_id_classe_legislacao
       JOIN legislacao_classe_possui p ON p.fk_classe_legislacao_id_classe_legislacao = cl.id_classe_legislacao
       JOIN legislacao l ON l.id_legislacao = p.fk_legislacao_id_legislacao
      WHERE ($1::int IS NULL OR l.id_legislacao = $1) AND ($2::int IS NULL OR cl.id_classe_legislacao = $2)
        AND ($3::int IS NULL OR cr.fk_origem_amostra_id_origem = $3) AND ($4::int IS NULL OR e.id_ensaio = $4)
        AND ($5::text IS NULL OR e.descricao ILIKE $5 OR e.codigo_ensaio ILIKE $5)
      ORDER BY l.nome_legislacao, o.descricao NULLS FIRST, e.descricao LIMIT 1000`,
    [req.query.legislacao ? Number(req.query.legislacao) : null, req.query.classe ? Number(req.query.classe) : null,
      req.query.origem ? Number(req.query.origem) : null, req.query.ensaio ? Number(req.query.ensaio) : null, busca]);
  res.json(x.rows.map((c) => ({ ...c, limite_texto: c.valor_min_permitido === null && c.valor_max_permitido === null ? (c.texto_detalhado || 'sem limite numérico') : descreverLimite(c.valor_min_permitido, c.valor_max_permitido, c.unidade) })));
});

const criterioSchema = z.object({
  fk_classe_legislacao_id_classe_legislacao: u.inteiro('Classe'),
  fk_ensaio_id_ensaio: u.inteiro('Ensaio'),
  fk_unidade_medida_id_unidade_medida: u.opc(u.inteiro('Unidade')),
  fk_origem_amostra_id_origem: u.opc(u.inteiro('Origem')),
  valor_min_permitido: u.decimal('Valor mínimo permitido'),
  valor_max_permitido: u.decimal('Valor máximo permitido'),
  valor_min_alarme: u.decimal('Valor mínimo de alarme'),
  valor_max_alarme: u.decimal('Valor máximo de alarme'),
  texto_detalhado: u.textoOpc(10000, 'Texto detalhado'),
  parecer_favoravel: u.textoOpc(10000, 'Parecer favorável'),
  parecer_desfavoravel: u.textoOpc(10000, 'Parecer desfavorável'),
})
  .refine((c) => c.valor_min_permitido === null || c.valor_max_permitido === null || c.valor_min_permitido <= c.valor_max_permitido,
    { message: 'O mínimo permitido não pode ser maior que o máximo.', path: ['valor_max_permitido'] })
  .refine((c) => c.valor_min_alarme === null || c.valor_max_alarme === null || c.valor_min_alarme <= c.valor_max_alarme,
    { message: 'O mínimo de alarme não pode ser maior que o máximo de alarme.', path: ['valor_max_alarme'] })
  .refine((c) => c.valor_min_permitido !== null || c.valor_max_permitido !== null || c.texto_detalhado,
    { message: 'Informe um limite numérico ou descreva o critério no texto detalhado.', path: ['texto_detalhado'] });

r.post('/criterios', u.exigirPerfil(...EDITORES), async (req, res) => {
  const s = u.sqlInsert('criterio_regulatorio', criterioSchema.parse(req.body), 'id_criterio');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_criterio: x.rows[0].id_criterio, mensagem: 'Critério cadastrado.' });
});
r.put('/criterios/:id', u.exigirPerfil(...EDITORES), async (req, res) => {
  const s = u.sqlUpdate('criterio_regulatorio', criterioSchema.parse(req.body), 'id_criterio', u.idParam(req));
  const x = await query(s.sql, s.params);
  if (!x.rows.length) throw new ErroNegocio(404, 'Critério não encontrado.');
  res.json({ mensagem: 'Critério atualizado. Avaliações já gravadas mantêm os limites usados na época.' });
});
r.delete('/criterios/:id', u.exigirPerfil(...EDITORES), async (req, res) => {
  const x = await query('DELETE FROM criterio_regulatorio WHERE id_criterio = $1 RETURNING 1', [u.idParam(req)]);
  if (!x.rows.length) throw new ErroNegocio(404, 'Critério não encontrado.');
  res.json({ mensagem: 'Critério excluído.' });
});

module.exports = r;
