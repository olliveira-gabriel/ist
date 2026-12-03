'use strict';
/** Amostras (UC07, UC09, UC10) e resultados de ensaio (UC12, UC13). */
const express = require('express');
const { query } = require('../db');
const u = require('./_util');
const { z } = u;
const { ErroNegocio } = require('../middleware/erros');
const { interpretarResultado } = require('../services/regras-avaliacao');

const r = express.Router();
const STATUS_AMOSTRA = ['COLETADA', 'RECEBIDA', 'LIBERADA', 'EM_ENSAIO', 'EM_CONFERENCIA', 'CONCLUIDA', 'PENDENTE', 'CANCELADA'];

const amostraSchema = z.object({
  codigo_interno: u.inteiro('Código interno'),
  codigo_externo: u.textoOpc(30, 'Código externo'),
  data_hora_coleta: u.dataHora('Data/hora da coleta'),
  data_hora_recebimento: u.opc(u.dataHora('Data/hora do recebimento')),
  temperatura_ambiente: u.decimal('Temperatura ambiente'),
  temperatura_transporte: u.decimal('Temperatura de transporte'),
  condicao_climatica: u.textoOpc(2000, 'Condição climática'),
  status_amostra: z.enum(STATUS_AMOSTRA, { error: 'Status inválido.' }).default('COLETADA'),
  observacao: u.textoOpc(5000, 'Observação'),
  fk_ponto_coleta_id_ponto_coleta: u.inteiro('Ponto de coleta'),
  fk_origem_amostra_id_origem: u.inteiro('Origem da amostra'),
}).refine((a) => !a.data_hora_recebimento || a.data_hora_recebimento.replace(' ', 'T') >= a.data_hora_coleta.replace(' ', 'T'),
  { message: 'A data de recebimento não pode ser anterior à data de coleta.', path: ['data_hora_recebimento'] });

const SELECT_AMOSTRA = `
  SELECT a.*, p.codigo_ponto, p.nome_ponto, c.id_cliente, c.razao_social, o.descricao AS origem, m.nome_matriz,
         (SELECT count(*)::int FROM resultado_ensaio r WHERE r.fk_amostra_id_amostra = a.id_amostra) AS qtd_resultados,
         (SELECT count(*)::int FROM resultado_ensaio r WHERE r.fk_amostra_id_amostra = a.id_amostra AND r.status_resultado = 'VALIDADO') AS qtd_validados,
         (SELECT max(id_relatorio) FROM relatorio rl WHERE rl.fk_amostra_id_amostra = a.id_amostra AND rl.status_relatorio <> 'CANCELADO') AS id_relatorio
    FROM amostra a
    JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
    JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente
    JOIN origem_amostra o ON o.id_origem = a.fk_origem_amostra_id_origem
    JOIN matriz m ON m.id_matriz = o.fk_matriz_id_matriz`;

r.get('/amostras', async (req, res) => {
  const busca = req.query.busca ? `%${req.query.busca}%` : null;
  const x = await query(`${SELECT_AMOSTRA}
     WHERE ($1::text IS NULL OR a.status_amostra = $1)
       AND ($2::int IS NULL OR a.fk_ponto_coleta_id_ponto_coleta = $2)
       AND ($3::int IS NULL OR c.id_cliente = $3)
       AND ($4::text IS NULL OR a.codigo_interno::text ILIKE $4 OR c.razao_social ILIKE $4 OR p.nome_ponto ILIKE $4)
     ORDER BY a.data_hora_coleta DESC LIMIT 500`,
  [req.query.status || null, req.query.ponto ? Number(req.query.ponto) : null, req.query.cliente ? Number(req.query.cliente) : null, busca]);
  res.json(x.rows);
});

r.get('/amostras/proximo-codigo', async (_req, res) => {
  const x = await query('SELECT COALESCE(max(codigo_interno), 26000) + 1 AS codigo FROM amostra');
  res.json(x.rows[0]);
});

r.get('/amostras/:id', async (req, res) => {
  const id = u.idParam(req);
  const a = await u.buscarOu404(`${SELECT_AMOSTRA} WHERE a.id_amostra = $1`, [id], 'Amostra não encontrada.');
  const resultados = await query(
    `SELECT r.*, e.codigo_ensaio, e.descricao AS ensaio, un.sigla AS unidade, ce.sigla AS celula, pr.nome AS profissional
       FROM resultado_ensaio r
       JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       LEFT JOIN celula_realizacao ce ON ce.id_celula = r.fk_celula_realizacao_id_celula
       LEFT JOIN profissional pr ON pr.id_profissional = r.fk_profissional_id_profissional
      WHERE r.fk_amostra_id_amostra = $1 ORDER BY e.descricao`, [id]);
  const relatorios = await query('SELECT * FROM relatorio WHERE fk_amostra_id_amostra = $1 ORDER BY id_relatorio DESC', [id]);
  res.json({ ...a, resultados: resultados.rows, relatorios: relatorios.rows });
});

r.post('/amostras', async (req, res) => {
  const s = u.sqlInsert('amostra', amostraSchema.parse(req.body), 'id_amostra');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_amostra: x.rows[0].id_amostra, mensagem: 'Amostra registrada.' });
});
r.put('/amostras/:id', async (req, res) => {
  const s = u.sqlUpdate('amostra', amostraSchema.parse(req.body), 'id_amostra', u.idParam(req));
  const x = await query(s.sql, s.params);
  if (!x.rows.length) return res.status(404).json({ erro: 'Amostra não encontrada.' });
  res.json({ mensagem: 'Amostra atualizada.' });
});
r.patch('/amostras/:id/status', async (req, res) => {
  const { status_amostra } = z.object({ status_amostra: z.enum(STATUS_AMOSTRA, { error: 'Status inválido.' }) }).parse(req.body);
  const x = await query('UPDATE amostra SET status_amostra = $1 WHERE id_amostra = $2 RETURNING 1', [status_amostra, u.idParam(req)]);
  if (!x.rows.length) return res.status(404).json({ erro: 'Amostra não encontrada.' });
  res.json({ mensagem: `Status da amostra alterado para ${status_amostra}.` });
});
r.delete('/amostras/:id', async (req, res) => {
  const x = await query('DELETE FROM amostra WHERE id_amostra = $1 RETURNING 1', [u.idParam(req)]);
  if (!x.rows.length) return res.status(404).json({ erro: 'Amostra não encontrada.' });
  res.json({ mensagem: 'Amostra excluída.' });
});

// ------------------------------- Resultados -------------------------------
const resultadoSchema = z.object({
  fk_amostra_id_amostra: u.inteiro('Amostra'),
  fk_ensaio_id_ensaio: u.inteiro('Ensaio'),
  resultado_original: u.texto(50, 'Resultado'),
  limite_quantificacao: u.decimal('Limite de quantificação'),
  limite_deteccao: u.decimal('Limite de detecção'),
  lote: u.textoOpc(20, 'Lote'),
  data_inicio_ensaio: u.opc(u.data('Data de início do ensaio')),
  data_conclusao_ensaio: u.opc(u.data('Data de conclusão do ensaio')),
  fk_celula_realizacao_id_celula: u.opc(u.inteiro('Célula')),
  fk_profissional_id_profissional: u.opc(u.inteiro('Profissional')),
});

/** Interpreta o texto do resultado e preenche operador e valor (RN-RE-01). */
function prepararResultado(body) {
  const d = resultadoSchema.parse(body);
  const i = interpretarResultado(d.resultado_original);
  if (!i.valido) throw new ErroNegocio(422, i.erro, [{ campo: 'resultado_original', mensagem: i.erro }]);
  if (d.limite_deteccao !== null && d.limite_quantificacao !== null && d.limite_deteccao > d.limite_quantificacao) {
    throw new ErroNegocio(422, 'O limite de detecção não pode ser maior que o limite de quantificação.');
  }
  if (d.data_inicio_ensaio && d.data_conclusao_ensaio && d.data_conclusao_ensaio < d.data_inicio_ensaio) {
    throw new ErroNegocio(422, 'A data de conclusão do ensaio não pode ser anterior à de início.');
  }
  return { ...d, operador_resultado: i.operador, valor_numerico: i.valor };
}

async function exigirResultadoEditavel(id) {
  const x = await query(
    `SELECT r.status_resultado, EXISTS (SELECT 1 FROM avaliacao_conformidade av JOIN relatorio rl ON rl.id_relatorio = av.fk_relatorio_id_relatorio
              WHERE av.fk_resultado_id_resultado = r.id_resultado AND rl.status_relatorio = 'LIBERADO') AS em_relatorio_liberado
       FROM resultado_ensaio r WHERE r.id_resultado = $1`, [id]);
  if (!x.rows.length) throw new ErroNegocio(404, 'Resultado não encontrado.');
  if (x.rows[0].em_relatorio_liberado) throw new ErroNegocio(409, 'Resultado usado em relatório liberado não pode ser alterado.');
  if (x.rows[0].status_resultado === 'VALIDADO') throw new ErroNegocio(409, 'Resultado validado: reprove-o antes de alterar.');
}

r.post('/resultados', async (req, res) => {
  const s = u.sqlInsert('resultado_ensaio', { ...prepararResultado(req.body), status_resultado: 'LANCADO' }, 'id_resultado');
  const x = await query(s.sql, s.params);
  res.status(201).json({ id_resultado: x.rows[0].id_resultado, mensagem: 'Resultado lançado e encaminhado para validação.' });
});
r.put('/resultados/:id', async (req, res) => {
  const id = u.idParam(req);
  await exigirResultadoEditavel(id);
  const s = u.sqlUpdate('resultado_ensaio', { ...prepararResultado(req.body), status_resultado: 'LANCADO' }, 'id_resultado', id);
  await query(s.sql, s.params);
  res.json({ mensagem: 'Resultado atualizado.' });
});
r.delete('/resultados/:id', async (req, res) => {
  const id = u.idParam(req);
  await exigirResultadoEditavel(id);
  await query('DELETE FROM resultado_ensaio WHERE id_resultado = $1', [id]);
  res.json({ mensagem: 'Resultado excluído.' });
});
r.post('/resultados/:id/validacao', u.exigirPerfil('ANALISTA', 'RESPONSAVEL_TECNICO'), async (req, res) => {
  const id = u.idParam(req);
  const { status_resultado } = z.object({ status_resultado: z.enum(['VALIDADO', 'REPROVADO', 'LANCADO']) }).parse(req.body);
  const lib = await query(
    `SELECT 1 FROM avaliacao_conformidade av JOIN relatorio rl ON rl.id_relatorio = av.fk_relatorio_id_relatorio
      WHERE av.fk_resultado_id_resultado = $1 AND rl.status_relatorio = 'LIBERADO'`, [id]);
  if (lib.rows.length) throw new ErroNegocio(409, 'Resultado usado em relatório liberado não pode mudar de situação.');
  const x = await query('UPDATE resultado_ensaio SET status_resultado = $1 WHERE id_resultado = $2 RETURNING 1', [status_resultado, id]);
  if (!x.rows.length) throw new ErroNegocio(404, 'Resultado não encontrado.');
  res.json({ mensagem: status_resultado === 'VALIDADO' ? 'Resultado validado.' : status_resultado === 'REPROVADO' ? 'Resultado reprovado: corrija e lance novamente.' : 'Resultado reaberto.' });
});

module.exports = r;
