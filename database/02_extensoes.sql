-- =====================================================================
-- 02_extensoes.sql — ALTERAÇÕES AO MODELO LÓGICO (justificadas)
-- Cada bloco tem um código (E1..E6) explicado em docs/decisoes-do-modelo.md.
-- Para voltar ao modelo lógico literal, basta não executar este arquivo
-- (o sistema, porém, depende dele para a avaliação regulatória).
-- =====================================================================

-- E1. O critério passa a ser definido POR ENSAIO (e não o ensaio por critério).
-- No lógico, ENSAIO tem uma única FK para CRITERIO_REGULATORIO: um ensaio só
-- poderia ter um limite em todo o sistema. As listas do UltraLIMS mostram o
-- mesmo ensaio com limites diferentes por legislação, classe e origem.
ALTER TABLE ensaio DROP COLUMN fk_criterio_regulatorio_id_criterio;

ALTER TABLE criterio_regulatorio
    ADD COLUMN fk_ensaio_id_ensaio INT NOT NULL REFERENCES ensaio (id_ensaio),
    -- E2. Unidade do limite (as listas trazem a unidade por linha; pode diferir da unidade de trabalho).
    ADD COLUMN fk_unidade_medida_id_unidade_medida INT REFERENCES unidade_medida (id_unidade_medida),
    -- E3. Origem da amostra a que o limite se aplica (NULL = qualquer origem).
    --     As listas são emitidas por Legislação + Matriz + Origem da amostra.
    ADD COLUMN fk_origem_amostra_id_origem INT REFERENCES origem_amostra (id_origem);

ALTER TABLE criterio_regulatorio
    ADD CONSTRAINT uq_criterio_classe_ensaio_origem
    UNIQUE NULLS NOT DISTINCT (fk_classe_legislacao_id_classe_legislacao, fk_ensaio_id_ensaio, fk_origem_amostra_id_origem);

-- E4. Cada classe pertence a UMA legislação (como no modelo conceitual, 1:N).
-- Sem isso, um critério ligado à classe "Sem classe" não identificaria a legislação.
-- A tabela associativa do lógico é mantida; apenas se impede a classe em duas legislações.
ALTER TABLE legislacao_classe_possui
    ADD CONSTRAINT uq_classe_uma_legislacao UNIQUE (fk_classe_legislacao_id_classe_legislacao);

-- E5. CONTEM (relatório × legislação) registra a classe escolhida e a ordem (1ª, 2ª, 3ª),
-- como na tela de conferência do UltraLIMS (até três legislações por amostra).
ALTER TABLE contem
    ADD COLUMN fk_classe_legislacao_id_classe_legislacao INT NOT NULL
        REFERENCES classe_legislacao (id_classe_legislacao),
    ADD COLUMN ordem SMALLINT NOT NULL,
    ADD CONSTRAINT ck_contem_ordem CHECK (ordem BETWEEN 1 AND 3),
    ADD CONSTRAINT uq_contem_ordem UNIQUE (fk_relatorio_id_relatorio, ordem),
    ADD CONSTRAINT fk_contem_classe_da_legislacao
        FOREIGN KEY (fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao)
        REFERENCES legislacao_classe_possui (fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao);

-- E6. Registro rastreável da avaliação (RF-04, pós-condição: "classificação registrada e
-- vinculada ao dispositivo legal que a originou"). Substitui a coluna atendimento_criterio
-- proposta no dicionário, que não comporta até três legislações por resultado.
-- limite_*_aplicado e unidade_aplicada são um retrato do critério no momento da avaliação
-- (exigência de rastreabilidade: se o critério mudar depois, o parecer emitido não muda).
CREATE TABLE avaliacao_conformidade (
    id_avaliacao                 SERIAL        PRIMARY KEY,
    fk_relatorio_id_relatorio    INT           NOT NULL,
    fk_legislacao_id_legislacao  INT           NOT NULL,
    fk_resultado_id_resultado    INT           NOT NULL REFERENCES resultado_ensaio (id_resultado) ON DELETE CASCADE,
    fk_criterio_id_criterio      INT           REFERENCES criterio_regulatorio (id_criterio),
    situacao                     VARCHAR(20)   NOT NULL,
    em_alarme                    BOOLEAN       NOT NULL DEFAULT FALSE,
    valor_comparado              DECIMAL(15,6),
    limite_min_aplicado          DECIMAL(15,6),
    limite_max_aplicado          DECIMAL(15,6),
    unidade_aplicada             VARCHAR(20),
    justificativa                TEXT          NOT NULL,
    data_avaliacao               TIMESTAMP     NOT NULL DEFAULT now(),
    CONSTRAINT fk_avaliacao_contem FOREIGN KEY (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao)
        REFERENCES contem (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao) ON DELETE CASCADE,
    CONSTRAINT uq_avaliacao UNIQUE (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao, fk_resultado_id_resultado),
    CONSTRAINT ck_avaliacao_situacao CHECK (situacao IN ('ATENDE','NAO_ATENDE','INCONCLUSIVO','NAO_AVALIADO')),
    CONSTRAINT ck_avaliacao_criterio CHECK (situacao = 'NAO_AVALIADO' OR fk_criterio_id_criterio IS NOT NULL)
);

-- E7. Alertas de desvio histórico (UC18/UC19: "registrar o alerta" e "vincular ao ponto,
-- amostra, ensaio e avaliação"). Ponto, amostra e ensaio são obtidos pelo resultado (3FN).
CREATE TABLE alerta_desvio (
    id_alerta                  SERIAL       PRIMARY KEY,
    fk_resultado_id_resultado  INT          NOT NULL REFERENCES resultado_ensaio (id_resultado) ON DELETE CASCADE,
    tipo_alerta                VARCHAR(20)  NOT NULL,
    severidade                 VARCHAR(10)  NOT NULL,
    descricao                  TEXT         NOT NULL,
    evidencias                 JSONB,
    status_alerta              VARCHAR(15)  NOT NULL DEFAULT 'ABERTO',
    data_geracao               TIMESTAMP    NOT NULL DEFAULT now(),
    CONSTRAINT ck_alerta_tipo CHECK (tipo_alerta IN ('TENDENCIA','RECORRENCIA','DESVIO','MUDANCA_RELEVANTE')),
    CONSTRAINT ck_alerta_severidade CHECK (severidade IN ('BAIXA','MEDIA','ALTA')),
    CONSTRAINT ck_alerta_status CHECK (status_alerta IN ('ABERTO','CIENTE','ENCERRADO')),
    CONSTRAINT uq_alerta_resultado_tipo UNIQUE (fk_resultado_id_resultado, tipo_alerta)
);
