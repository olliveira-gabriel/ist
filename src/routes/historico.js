'use strict';
/** Análise histórica (UC18), alertas de desvio (UC19) e painel inicial. */
const express = require('express');
const { query } = require('../db');
const u = require('./_util');
const { z } = u;
const { avaliarHistorico, registrarAlertas } = require('../services/historico');
const { ErroNegocio } = require('../middleware/erros');

const r = express.Router();

function filtros(src) {
  const f = z.object({
    ponto: u.inteiro('Ponto de coleta'),
    ensaio: u.inteiro('Ensaio'),
    classe: u.opc(u.inteiro('Classe')),
    de: u.opc(u.data('Data inicial')),
    ate: u.opc(u.data('Data final')),
  }).parse(src);
  if (f.de && f.ate && f.ate < f.de) throw new ErroNegocio(422, 'A data final não pode ser anterior à inicial.');
  return { idPonto: f.ponto, idEnsaio: f.ensaio, idClasse: f.classe, de: f.de, ate: f.ate };
}

/** Ensaios com resultados no ponto (para o seletor da tela). */
r.get('/historico/ensaios', async (req, res) => {
  const ponto = u.inteiro('Ponto').parse(req.query.ponto);
  const x = await query(
    `SELECT e.id_ensaio, e.codigo_ensaio, e.descricao, un.sigla AS unidade, count(*)::int AS qtd,
            min(a.data_hora_coleta) AS primeira, max(a.data_hora_coleta) AS ultima
       FROM resultado_ensaio r JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
       JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
      WHERE a.fk_ponto_coleta_id_ponto_coleta = $1
      GROUP BY e.id_ensaio, e.codigo_ensaio, e.descricao, un.sigla ORDER BY qtd DESC, e.descricao`, [ponto]);
  // legislação/classe mais usada nos relatórios deste ponto (sugestão inicial do seletor)
  const sug = await query(
    `SELECT c.fk_classe_legislacao_id_classe_legislacao AS id_classe, count(*) AS n
       FROM contem c JOIN relatorio rl ON rl.id_relatorio = c.fk_relatorio_id_relatorio
       JOIN amostra a ON a.id_amostra = rl.fk_amostra_id_amostra
      WHERE a.fk_ponto_coleta_id_ponto_coleta = $1 AND c.ordem = 1
      GROUP BY 1 ORDER BY n DESC LIMIT 1`, [ponto]);
  res.json({ ensaios: x.rows, classe_sugerida: sug.rows[0] ? sug.rows[0].id_classe : null });
});

r.get('/historico', async (req, res) => res.json(await avaliarHistorico(filtros(req.query))));

r.post('/historico/alertas', async (req, res) => {
  const out = await registrarAlertas(filtros(req.body));
  res.status(out.alertas_gravados.length ? 201 : 200).json({
    ...out,
    mensagem: out.alertas_gravados.length ? `${out.alertas_gravados.length} alerta(s) registrado(s).` : 'Nenhum padrão histórico relevante: nenhum alerta registrado.',
  });
});

// --------------------------------- Alertas ---------------------------------
r.get('/alertas', async (req, res) => {
  const x = await query(
    `SELECT al.*, r.resultado_original, e.id_ensaio, e.descricao AS ensaio, un.sigla AS unidade, a.id_amostra, a.codigo_interno,
            a.data_hora_coleta, p.id_ponto_coleta, p.codigo_ponto, p.nome_ponto, c.razao_social
       FROM alerta_desvio al
       JOIN resultado_ensaio r ON r.id_resultado = al.fk_resultado_id_resultado
       JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
       JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
       JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente
      WHERE ($1::text IS NULL OR al.status_alerta = $1)
      ORDER BY CASE al.severidade WHEN 'ALTA' THEN 1 WHEN 'MEDIA' THEN 2 ELSE 3 END, al.data_geracao DESC`,
  [req.query.status || null]);
  res.json(x.rows);
});
r.patch('/alertas/:id', async (req, res) => {
  const { status_alerta } = z.object({ status_alerta: z.enum(['ABERTO', 'CIENTE', 'ENCERRADO']) }).parse(req.body);
  const x = await query('UPDATE alerta_desvio SET status_alerta = $1 WHERE id_alerta = $2 RETURNING 1', [status_alerta, u.idParam(req)]);
  if (!x.rows.length) throw new ErroNegocio(404, 'Alerta não encontrado.');
  res.json({ mensagem: 'Alerta atualizado.' });
});

// --------------------------------- Painel ---------------------------------
r.get('/painel', async (_req, res) => {
  const contagens = await query(`
    SELECT (SELECT count(*)::int FROM amostra WHERE status_amostra = 'EM_CONFERENCIA') AS em_conferencia,
           (SELECT count(*)::int FROM amostra WHERE status_amostra IN ('COLETADA','RECEBIDA','LIBERADA','EM_ENSAIO')) AS em_andamento,
           (SELECT count(*)::int FROM resultado_ensaio WHERE status_resultado = 'LANCADO') AS resultados_a_validar,
           (SELECT count(*)::int FROM relatorio WHERE status_relatorio = 'LIBERADO') AS relatorios_liberados,
           (SELECT count(*)::int FROM alerta_desvio WHERE status_alerta = 'ABERTO') AS alertas_abertos,
           (SELECT count(*)::int FROM cliente) AS clientes,
           (SELECT count(*)::int FROM criterio_regulatorio) AS criterios`);
  const fila = await query(
    `SELECT a.id_amostra, a.codigo_interno, a.data_hora_coleta, a.status_amostra, p.nome_ponto, c.razao_social,
            (SELECT max(id_relatorio) FROM relatorio rl WHERE rl.fk_amostra_id_amostra = a.id_amostra AND rl.status_relatorio <> 'CANCELADO') AS id_relatorio,
            (SELECT count(*)::int FROM resultado_ensaio r WHERE r.fk_amostra_id_amostra = a.id_amostra AND r.status_resultado <> 'VALIDADO') AS pendentes
       FROM amostra a JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
       JOIN cliente c ON c.id_cliente = p.fk_cliente_id_cliente
      WHERE a.status_amostra = 'EM_CONFERENCIA' ORDER BY a.data_hora_coleta`);
  const naoConf = await query(
    `SELECT av.situacao, e.descricao AS ensaio, res.resultado_original, un.sigla AS unidade, l.nome_legislacao, rl.id_relatorio, rl.numero_relatorio,
            a.codigo_interno, a.data_hora_coleta, p.nome_ponto
       FROM avaliacao_conformidade av
       JOIN relatorio rl ON rl.id_relatorio = av.fk_relatorio_id_relatorio
       JOIN resultado_ensaio res ON res.id_resultado = av.fk_resultado_id_resultado
       JOIN ensaio e ON e.id_ensaio = res.fk_ensaio_id_ensaio
       LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       JOIN legislacao l ON l.id_legislacao = av.fk_legislacao_id_legislacao
       JOIN amostra a ON a.id_amostra = rl.fk_amostra_id_amostra
       JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
      WHERE av.situacao = 'NAO_ATENDE' ORDER BY a.data_hora_coleta DESC LIMIT 8`);
  res.json({ contagens: contagens.rows[0], fila_conferencia: fila.rows, nao_conformidades: naoConf.rows });
});

module.exports = r;
