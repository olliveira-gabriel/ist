-- =====================================================================
-- IST Ambiental — Sistema de apoio à conferência e ao parecer técnico
-- 01_schema.sql — MODELO LÓGICO (Modelos/modelo.logico.brm3, 23/10/2026)
--
-- Este arquivo reproduz o modelo lógico aprovado, tabela por tabela.
-- Convenções de transcrição (sem mudança de estrutura):
--   * nomes em minúsculas (PostgreSQL não preserva maiúsculas sem aspas);
--   * "_PROPOSTA_COMERCIAL" (sublinhado inicial é artefato do brModelo)
--     foi criada como proposta_comercial;
--   * tipos: os visíveis no diagrama prevalecem; onde o diagrama não mostra
--     o tipo, foi usado o tipo do Dicionário de Dados (docs/dicionario-de-dados.md);
--   * NOT NULL, UNIQUE, CHECK e regras ON DELETE não constam no diagrama;
--     foram definidos aqui a partir das regras de negócio (docs/regras-de-negocio.md).
-- As mudanças estruturais necessárias estão SEPARADAS em 02_extensoes.sql.
-- =====================================================================

CREATE TABLE cliente (
    id_cliente      SERIAL       PRIMARY KEY,
    razao_social    VARCHAR(150) NOT NULL,
    cnpj            VARCHAR(20)  UNIQUE,
    email           VARCHAR(150),
    telefone        VARCHAR(20),
    CONSTRAINT ck_cliente_razao_social CHECK (length(trim(razao_social)) > 0),
    CONSTRAINT ck_cliente_email CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

CREATE TABLE matriz (
    id_matriz    SERIAL      PRIMARY KEY,
    nome_matriz  VARCHAR(20) NOT NULL UNIQUE
);

CREATE TABLE origem_amostra (
    id_origem            SERIAL  PRIMARY KEY,
    descricao            TEXT    NOT NULL,
    fk_matriz_id_matriz  INT     NOT NULL REFERENCES matriz (id_matriz),
    CONSTRAINT uq_origem_matriz UNIQUE (descricao, fk_matriz_id_matriz)
);

CREATE TABLE ponto_coleta (
    id_ponto_coleta        SERIAL        PRIMARY KEY,
    codigo_ponto           VARCHAR(30)   NOT NULL,
    nome_ponto             VARCHAR(100)  NOT NULL,
    descricao              VARCHAR(150),
    latitude               DECIMAL(10,6),
    longitude              DECIMAL(10,6),
    ativo                  BOOLEAN       NOT NULL DEFAULT TRUE,
    bairro                 VARCHAR(100),
    cidade                 VARCHAR(100),
    uf                     VARCHAR(20),
    fk_cliente_id_cliente  INT           NOT NULL
        REFERENCES cliente (id_cliente) ON DELETE CASCADE,   -- CASCADE conforme o modelo lógico
    CONSTRAINT uq_ponto_codigo_cliente UNIQUE (fk_cliente_id_cliente, codigo_ponto),
    CONSTRAINT ck_ponto_latitude  CHECK (latitude  IS NULL OR latitude  BETWEEN -90  AND 90),
    CONSTRAINT ck_ponto_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);

CREATE TABLE amostra (
    id_amostra                       SERIAL        PRIMARY KEY,
    codigo_interno                   INT           NOT NULL UNIQUE,
    codigo_externo                   VARCHAR(30),
    data_hora_coleta                 TIMESTAMP     NOT NULL,
    data_hora_recebimento            TIMESTAMP,
    temperatura_ambiente             DECIMAL(15,6),
    temperatura_transporte           DECIMAL(15,6),
    condicao_climatica               TEXT,
    status_amostra                   VARCHAR(20)   NOT NULL DEFAULT 'COLETADA',
    observacao                       TEXT,
    fk_ponto_coleta_id_ponto_coleta  INT           NOT NULL REFERENCES ponto_coleta (id_ponto_coleta),
    fk_origem_amostra_id_origem      INT           NOT NULL REFERENCES origem_amostra (id_origem),
    CONSTRAINT ck_amostra_status CHECK (status_amostra IN
        ('COLETADA','RECEBIDA','LIBERADA','EM_ENSAIO','EM_CONFERENCIA','CONCLUIDA','PENDENTE','CANCELADA')),
    CONSTRAINT ck_amostra_datas CHECK (data_hora_recebimento IS NULL OR data_hora_recebimento >= data_hora_coleta)
);

CREATE TABLE unidade_medida (
    id_unidade_medida  SERIAL       PRIMARY KEY,
    sigla              VARCHAR(20)  NOT NULL UNIQUE,
    nome               VARCHAR(80),
    ativo              BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE celula_realizacao (
    id_celula  SERIAL        PRIMARY KEY,
    sigla      VARCHAR(20)   NOT NULL UNIQUE,
    descricao  VARCHAR(100),
    ativo      BOOLEAN       NOT NULL DEFAULT TRUE
);

CREATE TABLE profissional (
    id_profissional        SERIAL        PRIMARY KEY,
    nome                   VARCHAR(150)  NOT NULL,
    matricula              VARCHAR(30)   UNIQUE,
    registro_profissional  VARCHAR(50),
    funcao                 VARCHAR(80),
    email                  VARCHAR(150),
    perfil_acesso          VARCHAR(50)   NOT NULL,
    ativo                  BOOLEAN       NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_profissional_perfil CHECK (perfil_acesso IN
        ('ATENDIMENTO','RECEPCAO','ANALISTA','RESPONSAVEL_TECNICO','GESTOR_QUALIDADE'))
);

CREATE TABLE legislacao (
    id_legislacao         SERIAL        PRIMARY KEY,
    nome_legislacao       VARCHAR(150)  NOT NULL,
    numero_legislacao     VARCHAR(50),
    descricao             TEXT,
    data_inicio_vigencia  DATE,
    data_fim_vigencia     DATE,
    CONSTRAINT uq_legislacao_nome UNIQUE (nome_legislacao),
    CONSTRAINT ck_legislacao_vigencia CHECK (data_fim_vigencia IS NULL OR data_inicio_vigencia IS NULL
                                             OR data_fim_vigencia >= data_inicio_vigencia)
);

-- No modelo lógico a FK está em orgao_emissor (1 legislação : N órgãos), com RESTRICT.
CREATE TABLE orgao_emissor (
    id_orgao                     SERIAL        PRIMARY KEY,
    sigla                        VARCHAR(10)   NOT NULL,
    nome                         VARCHAR(100)  NOT NULL,
    fk_legislacao_id_legislacao  INT           NOT NULL
        REFERENCES legislacao (id_legislacao) ON DELETE RESTRICT
);

CREATE TABLE classe_legislacao (
    id_classe_legislacao  SERIAL       PRIMARY KEY,
    nome_classe           VARCHAR(50)  NOT NULL,
    descricao             TEXT
);

CREATE TABLE legislacao_classe_possui (
    fk_legislacao_id_legislacao                INT NOT NULL
        REFERENCES legislacao (id_legislacao) ON DELETE CASCADE,
    fk_classe_legislacao_id_classe_legislacao  INT NOT NULL
        REFERENCES classe_legislacao (id_classe_legislacao) ON DELETE CASCADE,
    PRIMARY KEY (fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao)
);

CREATE TABLE criterio_regulatorio (
    id_criterio                                SERIAL         PRIMARY KEY,
    valor_min_permitido                        DECIMAL(15,6),
    valor_max_permitido                        DECIMAL(15,6),
    valor_min_alarme                           DECIMAL(15,6),
    valor_max_alarme                           DECIMAL(15,6),
    texto_detalhado                            TEXT,
    parecer_favoravel                          TEXT,
    parecer_desfavoravel                       TEXT,
    fk_classe_legislacao_id_classe_legislacao  INT            NOT NULL
        REFERENCES classe_legislacao (id_classe_legislacao),
    CONSTRAINT ck_criterio_faixa CHECK (valor_min_permitido IS NULL OR valor_max_permitido IS NULL
                                        OR valor_min_permitido <= valor_max_permitido),
    CONSTRAINT ck_criterio_alarme CHECK (valor_min_alarme IS NULL OR valor_max_alarme IS NULL
                                         OR valor_min_alarme <= valor_max_alarme)
);

CREATE TABLE ensaio (
    id_ensaio                            SERIAL        PRIMARY KEY,
    codigo_ensaio                        VARCHAR(20)   NOT NULL UNIQUE,
    descricao                            VARCHAR(150)  NOT NULL,
    tipo_ensaio                          VARCHAR(50),
    ativo                                BOOLEAN       NOT NULL DEFAULT TRUE,
    fk_unidade_medida_id_unidade_medida  INT           REFERENCES unidade_medida (id_unidade_medida),
    -- Presente no modelo lógico; removida em 02_extensoes.sql (ver justificativa E1).
    fk_criterio_regulatorio_id_criterio  INT           REFERENCES criterio_regulatorio (id_criterio)
);

CREATE TABLE proposta_comercial (
    id_proposta            SERIAL       PRIMARY KEY,
    numero_proposta        VARCHAR(20)  NOT NULL UNIQUE,
    data_inicio            DATE         NOT NULL,
    data_fim               DATE,
    status_proposta        VARCHAR(30)  NOT NULL DEFAULT 'EM_ELABORACAO',
    observacoes            TEXT,
    fk_cliente_id_cliente  INT          NOT NULL REFERENCES cliente (id_cliente),
    CONSTRAINT ck_proposta_status CHECK (status_proposta IN
        ('EM_ELABORACAO','ENVIADA','APROVADA','RECUSADA','ENCERRADA')),
    CONSTRAINT ck_proposta_datas CHECK (data_fim IS NULL OR data_fim >= data_inicio)
);

CREATE TABLE item_proposta (
    id_item_proposta                   SERIAL       PRIMARY KEY,
    quantidade_prevista                INT          NOT NULL,
    frequencia                         VARCHAR(50),
    prazo_previsto                     VARCHAR(50),   -- varchar no modelo lógico (o dicionário indica DATE)
    observacao                         TEXT,
    status_item                        VARCHAR(30)  NOT NULL DEFAULT 'PREVISTO',
    fk_proposta_comercial_id_proposta  INT          NOT NULL
        REFERENCES proposta_comercial (id_proposta) ON DELETE CASCADE,
    fk_ensaio_id_ensaio                INT          NOT NULL REFERENCES ensaio (id_ensaio),
    CONSTRAINT ck_item_quantidade CHECK (quantidade_prevista > 0),
    CONSTRAINT ck_item_status CHECK (status_item IN ('PREVISTO','EM_EXECUCAO','CONCLUIDO','CANCELADO'))
);

CREATE TABLE resultado_ensaio (
    id_resultado                     SERIAL         PRIMARY KEY,
    resultado_original               TEXT           NOT NULL,
    operador_resultado               VARCHAR(20),
    valor_numerico                   DECIMAL(15,6),
    limite_quantificacao             DECIMAL(15,6),
    limite_deteccao                  DECIMAL(15,6),
    lote                             VARCHAR(20),
    data_inicio_ensaio               DATE,
    data_conclusao_ensaio            DATE,
    status_resultado                 VARCHAR(20)    NOT NULL DEFAULT 'LANCADO',
    fk_ensaio_id_ensaio              INT            NOT NULL REFERENCES ensaio (id_ensaio),
    fk_amostra_id_amostra            INT            NOT NULL REFERENCES amostra (id_amostra),
    fk_celula_realizacao_id_celula   INT            REFERENCES celula_realizacao (id_celula),
    fk_profissional_id_profissional  INT            REFERENCES profissional (id_profissional),
    CONSTRAINT ck_resultado_operador CHECK (operador_resultado IS NULL OR operador_resultado IN ('=','<','>','<=','>=')),
    CONSTRAINT ck_resultado_status CHECK (status_resultado IN ('LANCADO','VALIDADO','REPROVADO')),
    CONSTRAINT ck_resultado_datas CHECK (data_conclusao_ensaio IS NULL OR data_inicio_ensaio IS NULL
                                         OR data_conclusao_ensaio >= data_inicio_ensaio),
    CONSTRAINT ck_resultado_limites CHECK (limite_deteccao IS NULL OR limite_quantificacao IS NULL
                                           OR limite_deteccao <= limite_quantificacao)
);

CREATE TABLE relatorio (
    id_relatorio                     SERIAL       PRIMARY KEY,
    numero_relatorio                 VARCHAR(20)  NOT NULL UNIQUE,
    data_inicio                      DATE,
    data_conclusao                   DATE,
    data_validade_analise            DATE,
    data_conferencia                 DATE,
    data_emissao                     DATE,
    conclusao_geral                  TEXT,
    diagnostico                      TEXT,
    status_aprovacao                 VARCHAR(20)  NOT NULL DEFAULT 'PENDENTE',
    status_relatorio                 VARCHAR(20)  NOT NULL DEFAULT 'EM_ELABORACAO',
    fk_amostra_id_amostra            INT          NOT NULL REFERENCES amostra (id_amostra),
    -- "Cliente Resultado" do UltraLIMS: destinatário do relatório (pode diferir do dono do ponto).
    fk_cliente_id_cliente            INT          NOT NULL REFERENCES cliente (id_cliente),
    fk_profissional_id_profissional  INT          REFERENCES profissional (id_profissional),
    CONSTRAINT ck_relatorio_aprovacao CHECK (status_aprovacao IN ('PENDENTE','APROVADO','REPROVADO')),
    CONSTRAINT ck_relatorio_status CHECK (status_relatorio IN ('EM_ELABORACAO','CONFERIDO','LIBERADO','CANCELADO'))
);

CREATE TABLE contem (
    fk_relatorio_id_relatorio    INT NOT NULL REFERENCES relatorio (id_relatorio) ON DELETE CASCADE,
    fk_legislacao_id_legislacao  INT NOT NULL REFERENCES legislacao (id_legislacao),
    PRIMARY KEY (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao)
);
