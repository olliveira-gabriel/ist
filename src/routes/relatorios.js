'use strict';
/** Conferência, parecer e emissão de relatórios (UC14, UC15, UC16, UC17). */
const express = require('express');
const { query, transaction } = require('../db');
const u = require('./_util');
const { z } = u;
const { ErroNegocio } = require('../middleware/erros');
const { avaliarRelatorio, avaliacoesGravadas } = require('../services/avaliacao');
const { gerarParecer } = require('../services/parecer');

const r = express.Router();

const SELECT_RELATORIO = `
  SELECT rl.*, a.codigo_interno, a.codigo_externo, a.data_hora_coleta, a.data_hora_recebimento, a.status_amostra,
         p.id_ponto_coleta, p.codigo_ponto, p.nome_ponto, p.descricao AS descricao_ponto, p.cidade, p.uf,
         o.descricao AS origem, m.nome_matriz, c.razao_social, c.cnpj, pr.nome AS profissional, pr.registro_profissional
    FROM relatorio rl
    JOIN amostra a ON a.id_amostra = rl.fk_amostra_id_amostra
    JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
    JOIN origem_amostra o ON o.id_origem = a.fk_origem_amostra_id_origem
    JOIN matriz m ON m.id_matriz = o.fk_matriz_id_matriz
    JOIN cliente c ON c.id_cliente = rl.fk_cliente_id_cliente
    LEFT JOIN profissional pr ON pr.id_profissional = rl.fk_profissional_id_profissional`;

r.get('/relatorios', async (req, res) => {
  const busca = req.query.busca ? `%${req.query.busca}%` : null;
  const x = await query(`${SELECT_RELATORIO}
     WHERE ($1::text IS NULL OR rl.status_relatorio = $1)
       AND ($2::text IS NULL OR rl.numero_relatorio ILIKE $2 OR c.razao_social ILIKE $2 OR a.codigo_interno::text ILIKE $2)
     ORDER BY rl.id_relatorio DESC LIMIT 500`, [req.query.status || null, busca]);
  res.json(x.rows);
});

async function legislacoesDo(idRelatorio) {
  const x = await query(
    `SELECT c.ordem, l.id_legislacao, l.nome_legislacao, cl.id_classe_legislacao, cl.nome_classe
       FROM contem c JOIN legislacao l ON l.id_legislacao = c.fk_legislacao_id_legislacao
       JOIN classe_legislacao cl ON cl.id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
      WHERE c.fk_relatorio_id_relatorio = $1 ORDER BY c.ordem`, [idRelatorio]);
  return x.rows;
}

/** Detalhe do relatório com avaliações gravadas e parecer sugerido. */
r.get('/relatorios/:id', async (req, res) => {
  const id = u.idParam(req);
  const rel = await u.buscarOu404(`${SELECT_RELATORIO} WHERE rl.id_relatorio = $1`, [id], 'Relatório não encontrado.');
  const legislacoes = await legislacoesDo(id);
  const avaliacoes = await avaliacoesGravadas(id);
  const resultados = await query(
    `SELECT r.id_resultado, r.resultado_original, r.status_resultado, r.limite_quantificacao, r.limite_deteccao,
            r.data_inicio_ensaio, r.data_conclusao_ensaio, e.codigo_ensaio, e.descricao AS ensaio, un.sigla AS unidade, ce.sigla AS celula
       FROM resultado_ensaio r JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       LEFT JOIN celula_realizacao ce ON ce.id_celula = r.fk_celula_realizacao_id_celula
      WHERE r.fk_amostra_id_amostra = $1 ORDER BY e.descricao`, [rel.fk_amostra_id_amostra]);
  const parecer = avaliacoes.length ? gerarParecer(avaliacoes, legislacoes.length) : null;
  res.json({ ...rel, legislacoes, avaliacoes, resultados: resultados.rows, parecer_sugerido: parecer });
});

const selecaoSchema = z.array(z.object({
  id_legislacao: u.inteiro('Legislação'),
  id_classe_legislacao: u.inteiro('Classe'),
})).min(1, 'Selecione ao menos uma legislação.').max(3, 'No máximo três legislações por amostra.')
  .refine((xs) => new Set(xs.map((x) => x.id_legislacao)).size === xs.length, 'A mesma legislação foi selecionada mais de uma vez.');

async function gravarLegislacoes(tx, idRelatorio, legislacoes) {
  await tx.query('DELETE FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = $1', [idRelatorio]);
  await tx.query('DELETE FROM contem WHERE fk_relatorio_id_relatorio = $1', [idRelatorio]);
  for (const [i, l] of legislacoes.entries()) {
    await tx.query(
      `INSERT INTO contem (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao, ordem)
       VALUES ($1,$2,$3,$4)`, [idRelatorio, l.id_legislacao, l.id_classe_legislacao, i + 1]);
  }
}

/** Abre o relatório da amostra (um por amostra enquanto não cancelado). */
r.post('/relatorios', async (req, res) => {
  const d = z.object({
    fk_amostra_id_amostra: u.inteiro('Amostra'),
    legislacoes: selecaoSchema,
    data_validade_analise: u.opc(u.data('Validade da análise')),
  }).parse(req.body);
  const id = await transaction(async (tx) => {
    const a = await tx.query(
      `SELECT a.id_amostra, a.codigo_interno, a.data_hora_coleta, p.fk_cliente_id_cliente,
              (SELECT count(*) FROM relatorio r WHERE r.fk_amostra_id_amostra = a.id_amostra AND r.status_relatorio <> 'CANCELADO')::int AS abertos
         FROM amostra a JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta WHERE a.id_amostra = $1`,
      [d.fk_amostra_id_amostra]);
    if (!a.rows.length) throw new ErroNegocio(404, 'Amostra não encontrada.');
    if (a.rows[0].abertos) throw new ErroNegocio(409, 'A amostra já possui relatório; abra-o na conferência.');
    const prefixo = `R-${new Date().getFullYear()}-`;
    const seq = await tx.query(
      "SELECT COALESCE(max(substring(numero_relatorio FROM '\\d+$')::int), 0) + 1 AS n FROM relatorio WHERE numero_relatorio LIKE $1",
      [`${prefixo}%`]);
    const numero = `${prefixo}${String(seq.rows[0].n).padStart(4, '0')}`;
    const x = await tx.query(
      `INSERT INTO relatorio (numero_relatorio, data_inicio, data_validade_analise, fk_amostra_id_amostra, fk_cliente_id_cliente)
       VALUES ($1, CURRENT_DATE, $2, $3, $4) RETURNING id_relatorio`,
      [numero, d.data_validade_analise, d.fk_amostra_id_amostra, a.rows[0].fk_cliente_id_cliente]);
    await gravarLegislacoes(tx, x.rows[0].id_relatorio, d.legislacoes);
    await tx.query("UPDATE amostra SET status_amostra = 'EM_CONFERENCIA' WHERE id_amostra = $1 AND status_amostra NOT IN ('CONCLUIDA','CANCELADA')", [d.fk_amostra_id_amostra]);
    return x.rows[0].id_relatorio;
  });
  res.status(201).json({ id_relatorio: id, mensagem: 'Relatório aberto para conferência.' });
});

async function exigirEditavel(executor, id) {
  const x = await executor.query('SELECT status_relatorio FROM relatorio WHERE id_relatorio = $1', [id]);
  if (!x.rows.length) throw new ErroNegocio(404, 'Relatório não encontrado.');
  if (['LIBERADO', 'CANCELADO'].includes(x.rows[0].status_relatorio)) throw new ErroNegocio(409, `Relatório ${x.rows[0].status_relatorio.toLowerCase()} não pode ser alterado.`);
}

r.put('/relatorios/:id/legislacoes', async (req, res) => {
  const id = u.idParam(req);
  const legislacoes = selecaoSchema.parse(req.body.legislacoes);
  await transaction(async (tx) => {
    await exigirEditavel(tx, id);
    await gravarLegislacoes(tx, id, legislacoes);
    await tx.query("UPDATE relatorio SET status_relatorio = 'EM_ELABORACAO' WHERE id_relatorio = $1", [id]);
  });
  res.json({ mensagem: 'Legislações atualizadas. Execute a avaliação novamente.' });
});

/** Executa a comparação automática e grava as avaliações (RF-04). */
r.post('/relatorios/:id/avaliar', async (req, res) => {
  const id = u.idParam(req);
  await exigirEditavel({ query }, id);
  const out = await avaliarRelatorio(id, { gravar: true });
  res.json({ ...out, mensagem: 'Avaliação concluída.' });
});

/** Salva conclusão e diagnóstico (texto sugerido ou editado pelo responsável técnico). */
r.put('/relatorios/:id/parecer', async (req, res) => {
  const id = u.idParam(req);
  const d = z.object({
    conclusao_geral: u.texto(10000, 'Conclusão'),
    diagnostico: u.textoOpc(10000, 'Diagnóstico'),
    data_validade_analise: u.opc(u.data('Validade da análise')),
  }).parse(req.body);
  await exigirEditavel({ query }, id);
  await query(
    `UPDATE relatorio SET conclusao_geral = $1, diagnostico = $2, data_validade_analise = COALESCE($3, data_validade_analise)
      WHERE id_relatorio = $4`, [d.conclusao_geral, d.diagnostico, d.data_validade_analise, id]);
  res.json({ mensagem: 'Parecer salvo.' });
});

/** Aprova e libera o relatório (UC16) — somente responsável técnico. */
r.post('/relatorios/:id/aprovar', u.exigirPerfil('RESPONSAVEL_TECNICO'), async (req, res) => {
  const id = u.idParam(req);
  await transaction(async (tx) => {
    await exigirEditavel(tx, id);
    const rel = (await tx.query('SELECT * FROM relatorio WHERE id_relatorio = $1', [id])).rows[0];
    const pend = await tx.query(
      "SELECT count(*)::int AS n FROM resultado_ensaio WHERE fk_amostra_id_amostra = $1 AND status_resultado <> 'VALIDADO'", [rel.fk_amostra_id_amostra]);
    const pendencias = [];
    if (pend.rows[0].n) pendencias.push(`${pend.rows[0].n} resultado(s) ainda não validado(s)`);
    const av = await tx.query('SELECT count(*)::int AS n FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = $1', [id]);
    if (!av.rows[0].n) pendencias.push('a avaliação de conformidade não foi executada');
    if (!rel.conclusao_geral) pendencias.push('a conclusão (parecer) não foi salva');
    // a avaliação precisa refletir os resultados atuais
    const desatual = await tx.query(
      `SELECT count(*)::int AS n FROM resultado_ensaio r
        WHERE r.fk_amostra_id_amostra = $1
          AND NOT EXISTS (SELECT 1 FROM avaliacao_conformidade av WHERE av.fk_resultado_id_resultado = r.id_resultado AND av.fk_relatorio_id_relatorio = $2)`,
      [rel.fk_amostra_id_amostra, id]);
    if (av.rows[0].n && desatual.rows[0].n) pendencias.push('há resultados lançados após a última avaliação (avalie novamente)');
    if (pendencias.length) throw new ErroNegocio(422, `Não é possível aprovar: ${pendencias.join('; ')}.`, pendencias);
    await tx.query(
      `UPDATE relatorio SET status_relatorio = 'LIBERADO', status_aprovacao = 'APROVADO', data_conferencia = CURRENT_DATE,
              data_conclusao = CURRENT_DATE, data_emissao = CURRENT_DATE, fk_profissional_id_profissional = $1
        WHERE id_relatorio = $2`, [req.profissional.id_profissional, id]);
    await tx.query("UPDATE amostra SET status_amostra = 'CONCLUIDA' WHERE id_amostra = $1", [rel.fk_amostra_id_amostra]);
  });
  res.json({ mensagem: 'Relatório aprovado e liberado.' });
});

/** Devolve para ajuste (UC16, "registrar pendência e devolver"). */
r.post('/relatorios/:id/devolver', u.exigirPerfil('RESPONSAVEL_TECNICO'), async (req, res) => {
  const id = u.idParam(req);
  const { motivo } = z.object({ motivo: u.texto(2000, 'Motivo') }).parse(req.body);
  await exigirEditavel({ query }, id);
  await query(
    `UPDATE relatorio SET status_aprovacao = 'REPROVADO', status_relatorio = 'EM_ELABORACAO',
            diagnostico = concat_ws(E'\n', diagnostico, $1::text) WHERE id_relatorio = $2`,
    [`[Pendência ${new Date().toISOString().slice(0, 10)}] ${motivo}`, id]);
  res.json({ mensagem: 'Relatório devolvido para ajuste.' });
});

module.exports = r;
