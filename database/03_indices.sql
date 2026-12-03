-- =====================================================================
-- 03_indices.sql — índices de apoio às consultas mais frequentes.
-- O PostgreSQL já cria índice para PK e UNIQUE; aqui só entram as FKs
-- e filtros usados pela API (justificativa ao lado de cada um).
-- =====================================================================

-- Histórico por ponto e ensaio (UC18): resultado -> amostra -> ponto, ordenado por coleta.
CREATE INDEX ix_amostra_ponto_coleta     ON amostra (fk_ponto_coleta_id_ponto_coleta, data_hora_coleta);
CREATE INDEX ix_resultado_ensaio_amostra ON resultado_ensaio (fk_ensaio_id_ensaio, fk_amostra_id_amostra);
CREATE INDEX ix_resultado_amostra        ON resultado_ensaio (fk_amostra_id_amostra);

-- Busca do critério aplicável na avaliação (classe + ensaio é coberto pela UNIQUE de E1).
CREATE INDEX ix_criterio_ensaio          ON criterio_regulatorio (fk_ensaio_id_ensaio);

-- Listagens filtradas por status (painel inicial e filas de trabalho).
CREATE INDEX ix_amostra_status           ON amostra (status_amostra);
CREATE INDEX ix_relatorio_status         ON relatorio (status_relatorio);
CREATE INDEX ix_relatorio_amostra        ON relatorio (fk_amostra_id_amostra);
CREATE INDEX ix_alerta_status            ON alerta_desvio (status_alerta);

-- Navegação cliente -> propostas e pontos.
CREATE INDEX ix_proposta_cliente         ON proposta_comercial (fk_cliente_id_cliente);
CREATE INDEX ix_ponto_cliente            ON ponto_coleta (fk_cliente_id_cliente);
CREATE INDEX ix_avaliacao_resultado      ON avaliacao_conformidade (fk_resultado_id_resultado);
