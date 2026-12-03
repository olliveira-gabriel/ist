-- =====================================================================
-- IST Ambiental — 1/4: estrutura, segurança e API
-- Execute primeiro, no SQL Editor do Supabase (cole tudo e clique em Run).
-- ATENÇÃO: recria as tabelas do sistema; se já houver dados, eles são apagados.
-- Gerado por scripts/gerar-supabase.js (npm run supabase:sql). Não edite à mão.
-- =====================================================================

-- Começa do zero: apaga as tabelas do sistema, se já existirem (e os dados delas).
DROP TABLE IF EXISTS cliente, matriz, origem_amostra, ponto_coleta, amostra, unidade_medida, celula_realizacao, profissional, legislacao, orgao_emissor, classe_legislacao, legislacao_classe_possui, criterio_regulatorio, ensaio, proposta_comercial, item_proposta, resultado_ensaio, relatorio, contem, avaliacao_conformidade, alerta_desvio CASCADE;

-- ---------------- 01_schema.sql ----------------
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

-- ---------------- 02_extensoes.sql ----------------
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

-- ---------------- 03_indices.sql ----------------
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

-- ---------------- 06_seguranca.sql ----------------
-- =====================================================================
-- 06_seguranca.sql — credenciais de acesso e proteção das tabelas.
-- Idempotente: o servidor executa este script a cada inicialização,
-- o que também atualiza bancos criados antes desta versão.
-- =====================================================================

-- E8. Credenciais de acesso (tela de login). O modelo lógico não previa senha;
-- o e-mail do profissional passa a ser o login e deve ser único.
-- A senha nunca é gravada: só o hash scrypt com sal aleatório.
ALTER TABLE profissional ADD COLUMN IF NOT EXISTS senha_hash VARCHAR(255);
CREATE UNIQUE INDEX IF NOT EXISTS uq_profissional_email ON profissional (lower(email));

-- Row Level Security em todas as tabelas, sem políticas.
-- No Supabase, isso bloqueia o acesso direto pela API REST pública (papéis anon e
-- authenticated). O servidor da aplicação conecta como dono das tabelas e não é afetado.
-- No PostgreSQL comum e no PGlite não muda nada para o servidor.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

-- ---------------- 07_api_nucleo.sql ----------------
-- =====================================================================
-- 07_api_nucleo.sql — base da API dentro do banco (Supabase / PostgREST).
--
-- O front chama UMA função pública, public.ist_api(metodo, rota, corpo, consulta)
-- (arquivo 09). Ela identifica o usuário pelo JWT do Supabase Auth, confere o perfil,
-- valida os dados e devolve o mesmo JSON que a antiga API Node devolvia.
-- As funções internas ficam no esquema "ist", que não é exposto pela API REST.
--
-- Erros de negócio usam SQLSTATE "PTnnn": o PostgREST responde com o status HTTP nnn
-- (ex.: PT422 -> 422). A mensagem vai em "message" e os detalhes (JSON) em "details".
--
-- Pode ser executado de novo para atualizar a API: recria o esquema "ist".
-- =====================================================================
DROP SCHEMA IF EXISTS ist CASCADE;
CREATE SCHEMA ist;

-- ------------------------------------------------------------------
-- Parâmetros da análise histórica (propostos pela equipe; validar com o IST)
-- ------------------------------------------------------------------
CREATE TABLE ist.parametro (
    chave      text PRIMARY KEY,
    valor      numeric NOT NULL,
    descricao  text
);
INSERT INTO ist.parametro VALUES
  ('minPontosTendencia', 5,    'Mínimo de valores numéricos para avaliar tendência (Mann-Kendall)'),
  ('alfaTendencia',      0.05, 'Nível de significância do teste de tendência'),
  ('minPontosDesvio',    4,    'Mínimo de resultados anteriores para avaliar desvio do último'),
  ('zDesvio',            3,    'Escore z a partir do qual o último resultado é considerado desvio'),
  ('minRecorrencia',     2,    'Quantidade de resultados fora do limite que caracteriza recorrência');

CREATE FUNCTION ist.parametros() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_object_agg(chave, valor) FROM ist.parametro
$$;

-- ------------------------------------------------------------------
-- Erros, status HTTP e contexto do usuário
-- ------------------------------------------------------------------
CREATE FUNCTION ist.erro(p_status int, p_mensagem text, p_detalhes jsonb DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'PT' || p_status::text, MESSAGE = p_mensagem, DETAIL = coalesce(p_detalhes::text, '');
END $$;

-- Status HTTP de sucesso da resposta (padrão 200; criação usa 201).
CREATE FUNCTION ist.status(p int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('ist.status', p::text, true);
END $$;

CREATE FUNCTION ist.id_profissional() RETURNS int LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('ist.id_profissional', true), '')::int
$$;
CREATE FUNCTION ist.perfil() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('ist.perfil', true), '')
$$;

CREATE FUNCTION ist.exigir_perfil(VARIADIC p_perfis text[]) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ist.perfil() IS NULL THEN
    PERFORM ist.erro(401, 'Sessão expirada ou inválida. Entre novamente.');
  END IF;
  IF NOT (ist.perfil() = ANY (p_perfis)) THEN
    PERFORM ist.erro(403, 'Ação permitida apenas para: ' || lower(replace(array_to_string(p_perfis, ', '), '_', ' ')) || '.');
  END IF;
END $$;

-- Identificador da rota (/clientes/12): inteiro positivo, senão 400.
CREATE FUNCTION ist.id(p text) RETURNS int LANGUAGE plpgsql AS $$
BEGIN
  IF p IS NULL OR p !~ '^[0-9]{1,9}$' THEN
    PERFORM ist.erro(400, 'Identificador inválido.');
  END IF;
  IF p::int <= 0 THEN
    PERFORM ist.erro(400, 'Identificador inválido.');
  END IF;
  RETURN p::int;
END $$;

-- ------------------------------------------------------------------
-- Texto e números
-- ------------------------------------------------------------------
-- Remove espaços, tabulações e quebras de linha das pontas (como String.trim do JavaScript).
CREATE FUNCTION ist.aparar(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(p, '^\s+|\s+$', '', 'g')
$$;

-- Número no formato brasileiro, sem zeros à direita: 1234.5 -> "1.234,5".
CREATE FUNCTION ist.fmt(p numeric, p_casas int DEFAULT 6) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p IS NULL THEN '' ELSE
    translate(
      CASE WHEN round(p, p_casas) = trunc(round(p, p_casas))
           THEN to_char(round(p, p_casas), 'FM999,999,999,999,990')
           ELSE rtrim(to_char(round(p, p_casas), 'FM999,999,999,999,990.' || repeat('9', p_casas)), '0')
      END, ',.', '.,')
  END
$$;

-- "2026-03-15..." -> "15/03/2026"
CREATE FUNCTION ist.data_br(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT array_to_string(ARRAY[substr(p, 9, 2), substr(p, 6, 2), substr(p, 1, 4)], '/')
$$;

-- Junta nomes como em português: "A", "A e B", "A, B e C".
CREATE FUNCTION ist.listar(p text[]) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN coalesce(cardinality(p), 0) <= 1 THEN coalesce(array_to_string(p, ''), '')
              ELSE array_to_string(p[1:cardinality(p) - 1], ', ') || ' e ' || p[cardinality(p)] END
$$;

-- ------------------------------------------------------------------
-- Validação dos dados recebidos (equivalente aos esquemas zod da API Node)
--
-- p_spec: lista de campos. Cada campo: {"c": coluna, "t": tipo, "r": rótulo, ...}
--   texto      obrigatório; "max"                      textoOpc  opcional; "max"
--   int        inteiro positivo obrigatório            intOpc    inteiro positivo opcional
--              (mensagens próprias: "msg_num", "msg_int", "msg_pos")
--   num        número opcional; "min"/"max" + "msg" para faixa
--   data       AAAA-MM-DD obrigatória                  dataOpc   opcional
--   datahora   AAAA-MM-DDTHH:MM obrigatória            datahoraOpc opcional
--   bool       booleano; "padrao"
--   enum       um dos "valores"; "msg"; "padrao" quando ausente
--   email      e-mail opcional (até 150 caracteres)
--   regex      texto opcional que casa com "re"; "msg"
-- Devolve os valores tratados. Com erro, responde 422 "Dados inválidos." e a lista
-- [{campo, mensagem}] (mesmo formato da API Node).
-- ------------------------------------------------------------------
CREATE FUNCTION ist.validar(p_corpo jsonb, p_spec jsonb, p_prefixo text DEFAULT '', p_lancar boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  f jsonb; c text; t text; r text; v jsonb; tipo text; s text; n numeric; msg text;
  saida jsonb := '{}'; erros jsonb := '[]';
BEGIN
  p_corpo := coalesce(p_corpo, '{}');
  IF jsonb_typeof(p_corpo) <> 'object' THEN p_corpo := '{}'; END IF;
  FOR f IN SELECT value FROM jsonb_array_elements(p_spec) LOOP
    c := f ->> 'c'; t := f ->> 't'; r := coalesce(f ->> 'r', c);
    v := p_corpo -> c;
    tipo := CASE WHEN v IS NULL THEN 'ausente' ELSE jsonb_typeof(v) END;
    s := CASE WHEN tipo IN ('string', 'number', 'boolean') THEN v #>> '{}' END;
    IF tipo = 'string' THEN s := ist.aparar(s); END IF;
    msg := NULL;

    IF t IN ('textoOpc', 'intOpc', 'num', 'dataOpc', 'datahoraOpc', 'email', 'regex')
       AND (tipo IN ('ausente', 'null') OR (tipo = 'string' AND s = '')) THEN
      saida := saida || jsonb_build_object(c, NULL);
      CONTINUE;
    END IF;

    CASE
      WHEN t = 'texto' THEN
        IF tipo <> 'string' OR s = '' THEN msg := r || ' é obrigatório.';
        ELSIF length(s) > (f ->> 'max')::int THEN msg := r || ': máximo de ' || (f ->> 'max') || ' caracteres.';
        ELSE saida := saida || jsonb_build_object(c, s); END IF;

      WHEN t = 'textoOpc' THEN
        IF tipo <> 'string' THEN msg := r || ': valor inválido.';
        ELSIF length(s) > (f ->> 'max')::int THEN msg := r || ': máximo de ' || (f ->> 'max') || ' caracteres.';
        ELSE saida := saida || jsonb_build_object(c, s); END IF;

      WHEN t IN ('int', 'intOpc') THEN
        n := NULL;
        IF tipo = 'null' OR (tipo = 'string' AND s = '') THEN n := 0;
        ELSIF tipo = 'number' THEN n := s::numeric;
        ELSIF tipo = 'string' AND s ~ '^-?[0-9]+(\.[0-9]+)?$' THEN n := s::numeric;
        END IF;
        IF n IS NULL THEN msg := coalesce(f ->> 'msg_num', r || ' deve ser numérico.');
        ELSIF n <> trunc(n) THEN msg := coalesce(f ->> 'msg_int', r || ' deve ser inteiro.');
        ELSIF n <= 0 THEN msg := coalesce(f ->> 'msg_pos', r || ' inválido.');
        ELSE saida := saida || jsonb_build_object(c, n::bigint); END IF;

      WHEN t = 'num' THEN
        n := NULL;
        IF tipo = 'number' THEN n := s::numeric;
        ELSIF tipo = 'string' AND s ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$' THEN n := s::numeric;
        END IF;
        IF n IS NULL THEN msg := r || ' deve ser numérico.';
        ELSIF (f ? 'min' AND n < (f ->> 'min')::numeric) OR (f ? 'max' AND n > (f ->> 'max')::numeric) THEN msg := f ->> 'msg';
        ELSE saida := saida || jsonb_build_object(c, n); END IF;

      WHEN t IN ('data', 'dataOpc') THEN
        IF tipo <> 'string' OR s !~ '^\d{4}-\d{2}-\d{2}$' THEN msg := r || ': use o formato AAAA-MM-DD.';
        ELSE saida := saida || jsonb_build_object(c, s); END IF;

      WHEN t IN ('datahora', 'datahoraOpc') THEN
        IF tipo <> 'string' OR s !~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$' THEN msg := r || ': use data e hora (AAAA-MM-DDTHH:MM).';
        ELSE saida := saida || jsonb_build_object(c, s); END IF;

      WHEN t = 'bool' THEN
        IF tipo = 'ausente' THEN saida := saida || jsonb_build_object(c, f -> 'padrao');
        ELSIF tipo = 'boolean' THEN saida := saida || jsonb_build_object(c, v);
        ELSIF tipo = 'string' AND s IN ('true', 'false') THEN saida := saida || jsonb_build_object(c, s = 'true');
        ELSE msg := r || ': valor inválido.'; END IF;

      WHEN t = 'enum' THEN
        IF tipo = 'ausente' AND f ? 'padrao' THEN saida := saida || jsonb_build_object(c, f -> 'padrao');
        ELSIF tipo = 'string' AND (f -> 'valores') ? s THEN saida := saida || jsonb_build_object(c, s);
        ELSE msg := coalesce(f ->> 'msg', 'Opção inválida: use ' || (SELECT string_agg(x, ', ') FROM jsonb_array_elements_text(f -> 'valores') x) || '.'); END IF;

      WHEN t = 'email' THEN
        IF tipo <> 'string' THEN msg := 'E-mail inválido.';
        ELSIF length(s) > 150 THEN msg := r || ': máximo de 150 caracteres.';
        ELSIF s !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN msg := 'E-mail inválido.';
        ELSE saida := saida || jsonb_build_object(c, s); END IF;

      WHEN t = 'regex' THEN
        IF tipo <> 'string' OR s !~ (f ->> 're') THEN msg := f ->> 'msg';
        ELSE saida := saida || jsonb_build_object(c, s); END IF;

      ELSE
        RAISE EXCEPTION 'Tipo de campo desconhecido na validação: %', t;
    END CASE;

    IF msg IS NOT NULL THEN
      erros := erros || jsonb_build_array(jsonb_build_object('campo', p_prefixo || c, 'mensagem', msg));
    END IF;
  END LOOP;

  IF jsonb_array_length(erros) > 0 THEN
    IF p_lancar THEN PERFORM ist.erro(422, 'Dados inválidos.', erros); END IF;
    RETURN jsonb_build_object('_erros', erros);
  END IF;
  RETURN saida;
END $$;

-- Erro de validação de um campo específico (regras entre campos, como datas).
CREATE FUNCTION ist.erro_campo(p_campo text, p_mensagem text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ist.erro(422, 'Dados inválidos.', jsonb_build_array(jsonb_build_object('campo', p_campo, 'mensagem', p_mensagem)));
END $$;

-- ------------------------------------------------------------------
-- INSERT / UPDATE a partir de um objeto já validado (chaves = colunas)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.inserir(p_tabela text, p_pk text, p_dados jsonb) RETURNS int LANGUAGE plpgsql AS $$
DECLARE cols text; v_id int;
BEGIN
  SELECT string_agg(quote_ident(k), ', ') INTO cols FROM jsonb_object_keys(p_dados) k;
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1) RETURNING %I',
                 p_tabela, cols, cols, p_tabela, p_pk)
    INTO v_id USING p_dados;
  RETURN v_id;
END $$;

CREATE FUNCTION ist.atualizar(p_tabela text, p_pk text, p_id int, p_dados jsonb) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE sets text; n int;
BEGIN
  SELECT string_agg(format('%1$I = r.%1$I', k), ', ') INTO sets FROM jsonb_object_keys(p_dados) k;
  IF sets IS NULL THEN PERFORM ist.erro(422, 'Nenhum campo para atualizar.'); END IF;
  EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I, $1) r WHERE t.%I = $2',
                 p_tabela, sets, p_tabela, p_pk)
    USING p_dados, p_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $$;

-- ------------------------------------------------------------------
-- Tradução dos erros do PostgreSQL para mensagens úteis (sempre lança)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.traduzir_erro(p_estado text, p_restricao text, p_coluna text, p_mensagem text, p_detalhe text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  r := CASE p_restricao
    WHEN 'uq_ponto_codigo_cliente' THEN 'Já existe um ponto com este código para o cliente.'
    WHEN 'cliente_cnpj_key' THEN 'Já existe um cliente com este CNPJ.'
    WHEN 'amostra_codigo_interno_key' THEN 'Já existe uma amostra com este código interno.'
    WHEN 'proposta_comercial_numero_proposta_key' THEN 'Já existe uma proposta com este número.'
    WHEN 'relatorio_numero_relatorio_key' THEN 'Já existe um relatório com este número.'
    WHEN 'ensaio_codigo_ensaio_key' THEN 'Já existe um ensaio com este código.'
    WHEN 'uq_criterio_classe_ensaio_origem' THEN 'Já existe um critério para este ensaio nesta classe e origem.'
    WHEN 'uq_contem_ordem' THEN 'Ordem de legislação repetida no relatório.'
    WHEN 'ck_contem_ordem' THEN 'Um relatório aceita no máximo três legislações.'
    WHEN 'ck_amostra_datas' THEN 'A data de recebimento não pode ser anterior à data de coleta.'
    WHEN 'ck_proposta_datas' THEN 'A data de fim não pode ser anterior à data de início.'
    WHEN 'ck_criterio_faixa' THEN 'O valor mínimo não pode ser maior que o valor máximo.'
    WHEN 'ck_resultado_datas' THEN 'A data de conclusão do ensaio não pode ser anterior à de início.'
    WHEN 'ck_resultado_limites' THEN 'O limite de detecção não pode ser maior que o limite de quantificação.'
    WHEN 'fk_contem_classe_da_legislacao' THEN 'A classe escolhida não pertence à legislação.'
    WHEN 'uq_profissional_email' THEN 'Já existe um profissional com este e-mail.'
  END;
  CASE p_estado
    WHEN '23505' THEN PERFORM ist.erro(409, coalesce(r, 'Registro duplicado.'));
    WHEN '23503' THEN
      IF p_mensagem LIKE '%update or delete%' OR coalesce(p_detalhe, '') LIKE '%is still referenced%' THEN
        PERFORM ist.erro(409, 'Não é possível excluir: o registro está em uso por outros cadastros.');
      END IF;
      PERFORM ist.erro(422, coalesce(r, 'Referência inválida: o registro relacionado não existe.'));
    WHEN '23502' THEN PERFORM ist.erro(422, 'Campo obrigatório não informado: ' || coalesce(p_coluna, '?') || '.');
    WHEN '23514' THEN PERFORM ist.erro(422, coalesce(r, 'Valor inválido (' || coalesce(p_restricao, '?') || ').'));
    WHEN '22P02', '22007', '22008' THEN PERFORM ist.erro(400, 'Formato de valor inválido.');
    WHEN '22001' THEN PERFORM ist.erro(422, 'Texto maior que o permitido para o campo.');
    WHEN '22003' THEN PERFORM ist.erro(422, 'Número fora da faixa permitida.');
    ELSE NULL;
  END CASE;
  RAISE EXCEPTION USING ERRCODE = p_estado, MESSAGE = p_mensagem, DETAIL = coalesce(p_detalhe, '');
END $$;

-- ---------------- 08_api_regras.sql ----------------
-- =====================================================================
-- 08_api_regras.sql — regras de negócio no banco.
--   * motor da avaliação regulatória (RF-04, UC14; RN-AV-01 a RN-AV-12)
--   * texto sugerido do parecer
--   * estatística e análise histórica (UC18) e alertas (UC19)
--   * preparação dos dados de demonstração e criação de logins no Supabase
-- Tradução fiel dos antigos serviços Node (regras-avaliacao, avaliacao, parecer,
-- estatistica, historico); os testes automatizados são os mesmos.
-- =====================================================================

-- ------------------------------------------------------------------
-- Motor da avaliação (funções puras)
-- ------------------------------------------------------------------

-- "<5,00" -> {operador "<", valor 5}; "68,4" -> {"=", 68.4}; "Ausente" -> {qualitativo 0}
CREATE FUNCTION ist.interpretar_resultado(p_texto text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE t text := ist.aparar(coalesce(p_texto, '')); m text[]; q int;
BEGIN
  IF t = '' THEN RETURN jsonb_build_object('valido', false, 'erro', 'Resultado vazio.'); END IF;
  q := CASE lower(t)
         WHEN 'ausente' THEN 0 WHEN 'ausência' THEN 0 WHEN 'ausencia' THEN 0 WHEN 'aus' THEN 0 WHEN 'não detectado' THEN 0
         WHEN 'presente' THEN 1 WHEN 'presença' THEN 1 WHEN 'presenca' THEN 1 WHEN 'pres' THEN 1
       END;
  IF q IS NOT NULL THEN
    RETURN jsonb_build_object('valido', true, 'operador', NULL, 'valor', NULL, 'qualitativo', q);
  END IF;
  m := regexp_match(t, '^(<=|>=|<|>|=)?\s*(-?\d+(?:[.,]\d+)?)$');
  IF m IS NULL THEN
    RETURN jsonb_build_object('valido', false, 'erro', format('Resultado "%s" não é numérico nem Ausente/Presente.', t));
  END IF;
  RETURN jsonb_build_object('valido', true, 'operador', coalesce(m[1], '='), 'valor', replace(m[2], ',', '.')::numeric, 'qualitativo', NULL);
END $$;

-- Conversão apenas entre concentrações mássicas por volume (fatores exatos).
CREATE FUNCTION ist.fator_mg_l(p text) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'g/L' THEN 1000 WHEN 'mg/L' THEN 1 WHEN 'µg/L' THEN 0.001 WHEN 'ug/L' THEN 0.001 WHEN 'ng/L' THEN 0.000001 END
$$;

CREATE FUNCTION ist.converter_unidade(p_valor numeric, p_de text, p_para text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE a text := nullif(ist.aparar(p_de), ''); b text := nullif(ist.aparar(p_para), '');
BEGIN
  IF a IS NOT DISTINCT FROM b THEN RETURN jsonb_build_object('ok', true, 'valor', p_valor); END IF;
  IF a IS NULL OR b IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo',
      format('unidade do resultado (%s) diferente da unidade do limite (%s)', coalesce(a, 'sem unidade'), coalesce(b, 'sem unidade')));
  END IF;
  IF ist.fator_mg_l(a) IS NOT NULL AND ist.fator_mg_l(b) IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'valor', trim_scale(round(p_valor * ist.fator_mg_l(a) / ist.fator_mg_l(b), 12)), 'convertido', true);
  END IF;
  RETURN jsonb_build_object('ok', false, 'motivo', format('não há conversão definida de %s para %s', a, b));
END $$;

-- Texto do limite no estilo do UltraLIMS ("de 5 a 9", "até 20 mg/L", "mín. 0,2 mg/L").
CREATE FUNCTION ist.descrever_limite(p_min numeric, p_max numeric, p_unidade text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_min IS NOT NULL AND p_min <> 0 AND p_max IS NOT NULL THEN 'de ' || ist.fmt(p_min) || ' a ' || ist.fmt(p_max)
    WHEN p_max IS NOT NULL THEN 'até ' || ist.fmt(p_max)
    WHEN p_min IS NOT NULL AND p_min <> 0 THEN 'mín. ' || ist.fmt(p_min)
    ELSE 'sem limite numérico' END
  || CASE WHEN (p_max IS NOT NULL OR (p_min IS NOT NULL AND p_min <> 0)) AND coalesce(p_unidade, '') <> '' THEN ' ' || p_unidade ELSE '' END
$$;

CREATE FUNCTION ist.legislacao_vigente(p_leg jsonb, p_data_ref text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_data_ref IS NULL OR (
        (p_leg ->> 'data_inicio_vigencia' IS NULL OR left(p_data_ref, 10) >= left(p_leg ->> 'data_inicio_vigencia', 10))
    AND (p_leg ->> 'data_fim_vigencia' IS NULL OR left(p_data_ref, 10) <= left(p_leg ->> 'data_fim_vigencia', 10)))
$$;

/*
 * Avalia UM resultado contra UM critério (ou ausência de critério).
 *  p_res:  {resultado_original, operador_resultado, valor_numerico, limite_quantificacao}
 *  p_unidade: sigla da unidade de trabalho do ensaio
 *  p_crit: {valor_min_permitido, valor_max_permitido, valor_min_alarme, valor_max_alarme, unidade, texto_detalhado} ou NULL
 *  p_leg:  {nome_legislacao, data_inicio_vigencia, data_fim_vigencia}
 *  Devolve {situacao, em_alarme, valor_comparado, justificativa, limite_texto}
 */
CREATE FUNCTION ist.avaliar(p_res jsonb, p_unidade text, p_crit jsonb, p_leg jsonb, p_data_ref text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  base jsonb := jsonb_build_object('em_alarme', false, 'valor_comparado', NULL, 'limite_texto', NULL);
  v_min numeric; v_max numeric; lim text; saida jsonb; op text; val numeric; qual int; i jsonb; conv jsonb;
  v numeric; nota text := ''; a_min numeric; a_max numeric; alarme boolean; atende boolean;
  sit text; just text;
BEGIN
  IF p_leg IS NOT NULL AND jsonb_typeof(p_leg) = 'object' AND NOT ist.legislacao_vigente(p_leg, p_data_ref) THEN
    RETURN base || jsonb_build_object('situacao', 'NAO_AVALIADO',
      'justificativa', format('Legislação fora de vigência na data de referência (%s).', left(p_data_ref, 10)));
  END IF;
  IF p_crit IS NULL OR jsonb_typeof(p_crit) = 'null' THEN
    RETURN base || jsonb_build_object('situacao', 'NAO_AVALIADO',
      'justificativa', 'Não há critério cadastrado para este ensaio na legislação, classe e origem da amostra.');
  END IF;

  v_min := (p_crit ->> 'valor_min_permitido')::numeric;
  v_max := (p_crit ->> 'valor_max_permitido')::numeric;
  lim := ist.descrever_limite(v_min, v_max, p_crit ->> 'unidade');
  saida := base || jsonb_build_object('limite_texto', lim);

  IF v_min IS NULL AND v_max IS NULL THEN
    RETURN saida || jsonb_build_object('limite_texto', coalesce(nullif(p_crit ->> 'texto_detalhado', ''), lim),
      'situacao', 'INCONCLUSIVO',
      'justificativa', 'O critério não tem limite numérico (ex.: limite condicional a eficiência de remoção); requer avaliação do responsável técnico.');
  END IF;

  -- O texto original prevalece quando operador/valor não foram gravados
  op := p_res ->> 'operador_resultado';
  val := (p_res ->> 'valor_numerico')::numeric;
  IF val IS NULL THEN
    i := ist.interpretar_resultado(p_res ->> 'resultado_original');
    IF NOT (i ->> 'valido')::boolean THEN
      RETURN saida || jsonb_build_object('situacao', 'INCONCLUSIVO', 'justificativa', i ->> 'erro');
    END IF;
    op := i ->> 'operador'; val := (i ->> 'valor')::numeric; qual := (i ->> 'qualitativo')::int;
  END IF;

  -- Resultado qualitativo (Ausente/Presente): a lista codifica "ausência" como máximo 0,000001.
  IF qual IS NOT NULL THEN
    IF lower(coalesce(p_crit ->> 'unidade', '')) NOT LIKE 'aus/pres%' THEN
      RETURN saida || jsonb_build_object('situacao', 'INCONCLUSIVO',
        'justificativa', 'Resultado qualitativo (Ausente/Presente) para um critério quantitativo.');
    END IF;
    atende := (v_min IS NULL OR qual >= v_min) AND (v_max IS NULL OR qual <= v_max);
    RETURN saida || jsonb_build_object('limite_texto', 'Ausência em 100 mL', 'valor_comparado', qual,
      'situacao', CASE WHEN atende THEN 'ATENDE' ELSE 'NAO_ATENDE' END,
      'justificativa', CASE WHEN atende THEN 'Resultado "Ausente", conforme exigido.' ELSE 'Resultado "Presente"; o critério exige ausência.' END);
  END IF;

  conv := ist.converter_unidade(val, p_unidade, p_crit ->> 'unidade');
  IF NOT (conv ->> 'ok')::boolean THEN
    RETURN saida || jsonb_build_object('situacao', 'INCONCLUSIVO', 'justificativa', 'Unidades incompatíveis: ' || (conv ->> 'motivo') || '.');
  END IF;
  v := (conv ->> 'valor')::numeric;
  IF coalesce((conv ->> 'convertido')::boolean, false) THEN
    nota := format(' (convertido de %s %s)', ist.fmt(val), p_unidade);
  END IF;
  saida := saida || jsonb_build_object('valor_comparado', v);

  -- Resultado abaixo do LQ ("<LQ"): o valor verdadeiro é menor que v.
  IF op IN ('<', '<=') THEN
    IF v_min IS NOT NULL AND v_min > 0 THEN
      IF v <= v_min THEN
        sit := 'NAO_ATENDE'; just := format('Resultado < %s%s, abaixo do mínimo permitido (%s).', ist.fmt(v), nota, ist.fmt(v_min));
      ELSE
        sit := 'INCONCLUSIVO'; just := format('Resultado < %s%s: o limite de quantificação é maior que o mínimo permitido (%s); não é possível concluir.', ist.fmt(v), nota, ist.fmt(v_min));
      END IF;
    ELSIF v_max IS NOT NULL AND v > v_max THEN
      sit := 'INCONCLUSIVO'; just := format('Resultado < %s%s: o limite de quantificação é maior que o máximo permitido (%s); não é possível concluir.', ist.fmt(v), nota, ist.fmt(v_max));
    ELSE
      sit := 'ATENDE'; just := format('Resultado < %s%s, dentro do limite (%s).', ist.fmt(v), nota, lim);
    END IF;
    RETURN saida || jsonb_build_object('situacao', sit, 'justificativa', just);
  END IF;

  -- Resultado acima da faixa de trabalho (">X"): o valor verdadeiro é maior que v.
  IF op IN ('>', '>=') THEN
    IF v_max IS NOT NULL AND v >= v_max THEN
      sit := 'NAO_ATENDE'; just := format('Resultado > %s%s, acima do máximo permitido (%s).', ist.fmt(v), nota, ist.fmt(v_max));
    ELSIF v_max IS NOT NULL THEN
      sit := 'INCONCLUSIVO'; just := format('Resultado > %s%s: não é possível concluir em relação ao máximo (%s).', ist.fmt(v), nota, ist.fmt(v_max));
    ELSIF v_min IS NOT NULL AND v >= v_min THEN
      sit := 'ATENDE'; just := format('Resultado > %s%s, acima do mínimo exigido (%s).', ist.fmt(v), nota, ist.fmt(v_min));
    ELSE
      sit := 'INCONCLUSIVO'; just := format('Resultado > %s%s: não é possível concluir.', ist.fmt(v), nota);
    END IF;
    RETURN saida || jsonb_build_object('situacao', sit, 'justificativa', just);
  END IF;

  -- Valor numérico exato: limites inclusivos ("até X" admite X).
  IF (v_max IS NOT NULL AND v > v_max) THEN
    RETURN saida || jsonb_build_object('situacao', 'NAO_ATENDE',
      'justificativa', format('Resultado %s%s acima do máximo permitido (%s).', ist.fmt(v), nota, ist.fmt(v_max)));
  END IF;
  IF (v_min IS NOT NULL AND v < v_min) THEN
    RETURN saida || jsonb_build_object('situacao', 'NAO_ATENDE',
      'justificativa', format('Resultado %s%s abaixo do mínimo permitido (%s).', ist.fmt(v), nota, ist.fmt(v_min)));
  END IF;
  a_min := (p_crit ->> 'valor_min_alarme')::numeric;
  a_max := (p_crit ->> 'valor_max_alarme')::numeric;
  alarme := coalesce(a_min IS NOT NULL AND v < a_min, false) OR coalesce(a_max IS NOT NULL AND v > a_max, false);
  RETURN saida || jsonb_build_object('situacao', 'ATENDE', 'em_alarme', alarme,
    'justificativa', format('Resultado %s%s dentro do limite (%s)%s.', ist.fmt(v), nota, lim,
                            CASE WHEN alarme THEN '; ATENÇÃO: fora da faixa de alarme' ELSE '' END));
END $$;

-- Critério aplicável: classe + ensaio, origem específica antes da genérica (NULL).
CREATE FUNCTION ist.buscar_criterio(p_classe int, p_ensaio int, p_origem int) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT to_jsonb(x) FROM (
    SELECT cr.*, u.sigla AS unidade
      FROM criterio_regulatorio cr
      LEFT JOIN unidade_medida u ON u.id_unidade_medida = cr.fk_unidade_medida_id_unidade_medida
     WHERE cr.fk_classe_legislacao_id_classe_legislacao = p_classe AND cr.fk_ensaio_id_ensaio = p_ensaio
       AND (cr.fk_origem_amostra_id_origem = p_origem OR cr.fk_origem_amostra_id_origem IS NULL)
     ORDER BY cr.fk_origem_amostra_id_origem IS NULL, cr.id_criterio
     LIMIT 1) x
$$;

-- ------------------------------------------------------------------
-- Texto sugerido do parecer (o RT pode editar antes de aprovar)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.gerar_parecer(p_av jsonb, p_qtd_legislacoes int DEFAULT 1) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  e record; legs text[]; nao_atende text[] := '{}'; inconclusivos text[] := '{}'; nao_avaliados text[] := '{}'; atende text[] := '{}';
  frases text[] := '{}'; extras text[] := '{}'; x record; avaliados int; plural boolean;
BEGIN
  -- ensaios na ordem em que aparecem
  FOR e IN
    SELECT a ->> 'ensaio' AS ensaio,
           bool_or(a ->> 'situacao' = 'NAO_ATENDE') AS falha,
           bool_or(a ->> 'situacao' = 'INCONCLUSIVO') AS inconclusivo,
           bool_and(a ->> 'situacao' = 'NAO_AVALIADO') AS sem_criterio,
           min(o) AS ordem
      FROM jsonb_array_elements(coalesce(p_av, '[]')) WITH ORDINALITY t(a, o)
     GROUP BY a ->> 'ensaio' ORDER BY min(o)
  LOOP
    IF e.falha THEN
      SELECT array_agg(l ORDER BY o) INTO legs FROM (
        SELECT a ->> 'legislacao' AS l, min(o) AS o
          FROM jsonb_array_elements(p_av) WITH ORDINALITY t(a, o)
         WHERE a ->> 'ensaio' = e.ensaio AND a ->> 'situacao' = 'NAO_ATENDE'
         GROUP BY a ->> 'legislacao') q;
      nao_atende := nao_atende || CASE WHEN p_qtd_legislacoes > 1 THEN e.ensaio || ' (' || array_to_string(legs, '; ') || ')' ELSE e.ensaio END;
    ELSIF e.inconclusivo THEN inconclusivos := inconclusivos || e.ensaio;
    ELSIF e.sem_criterio THEN nao_avaliados := nao_avaliados || e.ensaio;
    ELSE atende := atende || e.ensaio;
    END IF;
  END LOOP;

  avaliados := cardinality(nao_atende) + cardinality(inconclusivos) + cardinality(atende);
  IF avaliados = 0 THEN
    frases := frases || 'Não foi possível realizar a avaliação: não há critérios aplicáveis cadastrados para os ensaios desta amostra nas legislações e classes selecionadas.'::text;
  ELSIF cardinality(nao_atende) = 0 THEN
    frases := frases || CASE WHEN cardinality(inconclusivos) > 0 OR cardinality(nao_avaliados) > 0
      THEN 'Os resultados de ensaio avaliados atendem às especificações aplicadas neste documento.'
      ELSE 'Os resultados de ensaio atendem às especificações aplicadas neste documento.' END;
  ELSIF cardinality(atende) = 0 AND cardinality(inconclusivos) = 0 THEN
    frases := frases || format('Os resultados de ensaio não atendem às especificações aplicadas neste documento para %s %s.',
      CASE WHEN cardinality(nao_atende) > 1 THEN 'os parâmetros' ELSE 'o parâmetro' END, ist.listar(nao_atende));
  ELSE
    frases := frases || format('Os resultados de ensaio atendem às especificações aplicadas neste documento, exceto %s %s.',
      CASE WHEN cardinality(nao_atende) > 1 THEN 'os parâmetros' ELSE 'o parâmetro' END, ist.listar(nao_atende));
  END IF;
  IF cardinality(inconclusivos) > 0 THEN
    plural := cardinality(inconclusivos) > 1;
    frases := frases || format('%s %s não %s ser avaliado%s de forma conclusiva e requer%s análise do responsável técnico.',
      CASE WHEN plural THEN 'Os parâmetros' ELSE 'O parâmetro' END, ist.listar(inconclusivos),
      CASE WHEN plural THEN 'puderam' ELSE 'pôde' END, CASE WHEN plural THEN 's' ELSE '' END, CASE WHEN plural THEN 'em' ELSE '' END);
  END IF;
  IF cardinality(nao_avaliados) > 0 AND avaliados > 0 THEN
    frases := frases || ('Sem critério aplicável cadastrado para: ' || ist.listar(nao_avaliados) || '.');
  END IF;
  -- Textos de parecer cadastrados no próprio critério, quando houver (sem repetir)
  FOR x IN
    SELECT txt FROM (
      SELECT CASE WHEN a ->> 'situacao' = 'NAO_ATENDE' THEN nullif(a ->> 'parecer_desfavoravel', '')
                  WHEN a ->> 'situacao' = 'ATENDE' THEN nullif(a ->> 'parecer_favoravel', '') END AS txt, o
        FROM jsonb_array_elements(coalesce(p_av, '[]')) WITH ORDINALITY t(a, o)) q
     WHERE txt IS NOT NULL GROUP BY txt ORDER BY min(o)
  LOOP
    extras := extras || x.txt;
  END LOOP;
  frases := frases || extras;

  RETURN jsonb_build_object(
    'texto', array_to_string(frases, ' '),
    'favoravel', CASE WHEN cardinality(nao_atende) > 0 THEN to_jsonb(false)
                      WHEN cardinality(inconclusivos) > 0 OR avaliados = 0 THEN 'null'::jsonb ELSE to_jsonb(true) END,
    'resumo', jsonb_build_object('atende', to_jsonb(atende), 'naoAtende', to_jsonb(nao_atende),
                                 'inconclusivos', to_jsonb(inconclusivos), 'naoAvaliados', to_jsonb(nao_avaliados)));
END $$;

-- ------------------------------------------------------------------
-- Avaliação de um relatório: cada legislação escolhida × cada resultado da amostra
-- ------------------------------------------------------------------
CREATE FUNCTION ist.avaliar_relatorio(p_id int, p_gravar boolean DEFAULT true, p_forcar boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  rel record; leg record; res record; crit jsonb; av jsonb; linha jsonb;
  linhas jsonb := '[]'; legs jsonb; n_legs int; n_res int; pendentes int;
BEGIN
  SELECT r.*, a.fk_origem_amostra_id_origem AS id_origem, a.data_hora_coleta, a.codigo_interno INTO rel
    FROM relatorio r JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra WHERE r.id_relatorio = p_id;
  IF NOT FOUND THEN PERFORM ist.erro(404, 'Relatório não encontrado.'); END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.ordem), '[]'), count(*) INTO legs, n_legs FROM (
    SELECT c.ordem, l.id_legislacao, l.nome_legislacao, l.data_inicio_vigencia, l.data_fim_vigencia,
           cl.id_classe_legislacao, cl.nome_classe
      FROM contem c
      JOIN legislacao l ON l.id_legislacao = c.fk_legislacao_id_legislacao
      JOIN classe_legislacao cl ON cl.id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
     WHERE c.fk_relatorio_id_relatorio = p_id) x;
  SELECT count(*), count(*) FILTER (WHERE status_resultado <> 'VALIDADO') INTO n_res, pendentes
    FROM resultado_ensaio WHERE fk_amostra_id_amostra = rel.fk_amostra_id_amostra;

  IF n_legs = 0 THEN PERFORM ist.erro(422, 'Selecione ao menos uma legislação e classe antes de avaliar.'); END IF;
  IF n_res = 0 THEN PERFORM ist.erro(422, 'A amostra não possui resultados lançados.'); END IF;
  IF rel.status_relatorio = 'LIBERADO' AND p_gravar AND NOT p_forcar THEN
    PERFORM ist.erro(409, 'Relatório já liberado: a avaliação não pode ser refeita.');
  END IF;

  FOR leg IN SELECT * FROM jsonb_to_recordset(legs) AS l(ordem int, id_legislacao int, nome_legislacao text, data_inicio_vigencia text,
                                                          data_fim_vigencia text, id_classe_legislacao int, nome_classe text)
             ORDER BY ordem LOOP
    FOR res IN
      SELECT r.*, e.codigo_ensaio, e.descricao AS ensaio, u.sigla AS unidade
        FROM resultado_ensaio r
        JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
        LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       WHERE r.fk_amostra_id_amostra = rel.fk_amostra_id_amostra
       ORDER BY e.descricao, r.id_resultado
    LOOP
      crit := ist.buscar_criterio(leg.id_classe_legislacao, res.fk_ensaio_id_ensaio, rel.id_origem);
      av := ist.avaliar(to_jsonb(res), res.unidade, crit,
                        jsonb_build_object('nome_legislacao', leg.nome_legislacao, 'data_inicio_vigencia', leg.data_inicio_vigencia,
                                           'data_fim_vigencia', leg.data_fim_vigencia),
                        coalesce(res.data_inicio_ensaio::text, rel.data_hora_coleta::text));
      linha := jsonb_build_object(
        'id_resultado', res.id_resultado, 'id_ensaio', res.fk_ensaio_id_ensaio, 'codigo_ensaio', res.codigo_ensaio,
        'ensaio', res.ensaio, 'resultado_original', res.resultado_original, 'unidade_resultado', res.unidade,
        'status_resultado', res.status_resultado, 'limite_quantificacao', res.limite_quantificacao,
        'id_legislacao', leg.id_legislacao, 'legislacao', leg.nome_legislacao, 'classe', leg.nome_classe, 'ordem', leg.ordem,
        'id_criterio', crit -> 'id_criterio', 'limite_min_aplicado', crit -> 'valor_min_permitido',
        'limite_max_aplicado', crit -> 'valor_max_permitido', 'unidade_aplicada', crit -> 'unidade',
        'fonte_criterio', crit -> 'texto_detalhado', 'parecer_favoravel', crit -> 'parecer_favoravel',
        'parecer_desfavoravel', crit -> 'parecer_desfavoravel') || av;
      linhas := linhas || jsonb_build_array(linha);
    END LOOP;
  END LOOP;

  IF p_gravar THEN
    DELETE FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = p_id;
    INSERT INTO avaliacao_conformidade (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao, fk_resultado_id_resultado,
           fk_criterio_id_criterio, situacao, em_alarme, valor_comparado, limite_min_aplicado, limite_max_aplicado,
           unidade_aplicada, justificativa)
    SELECT p_id, (l ->> 'id_legislacao')::int, (l ->> 'id_resultado')::int, (l ->> 'id_criterio')::int, l ->> 'situacao',
           (l ->> 'em_alarme')::boolean, (l ->> 'valor_comparado')::numeric, (l ->> 'limite_min_aplicado')::numeric,
           (l ->> 'limite_max_aplicado')::numeric, l ->> 'unidade_aplicada', l ->> 'justificativa'
      FROM jsonb_array_elements(linhas) l;
  END IF;

  RETURN jsonb_build_object('linhas', linhas, 'parecer', ist.gerar_parecer(linhas, n_legs), 'legislacoes', legs,
                            'pendentesValidacao', pendentes);
END $$;

-- Avaliações já gravadas (para relatórios liberados: o que foi efetivamente usado).
CREATE FUNCTION ist.avaliacoes_gravadas(p_id int) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
    SELECT av.*, e.codigo_ensaio, e.descricao AS ensaio, res.resultado_original, res.status_resultado,
           res.limite_quantificacao, u.sigla AS unidade_resultado, l.nome_legislacao AS legislacao,
           cl.nome_classe AS classe, c.ordem, cr.texto_detalhado AS fonte_criterio,
           cr.parecer_favoravel, cr.parecer_desfavoravel,
           av.fk_resultado_id_resultado AS id_resultado, av.fk_legislacao_id_legislacao AS id_legislacao,
           av.fk_criterio_id_criterio AS id_criterio,
           CASE WHEN av.fk_criterio_id_criterio IS NULL THEN NULL
                WHEN av.limite_min_aplicado IS NULL AND av.limite_max_aplicado IS NULL THEN cr.texto_detalhado
                ELSE ist.descrever_limite(av.limite_min_aplicado, av.limite_max_aplicado, av.unidade_aplicada) END AS limite_texto
      FROM avaliacao_conformidade av
      JOIN resultado_ensaio res ON res.id_resultado = av.fk_resultado_id_resultado
      JOIN ensaio e ON e.id_ensaio = res.fk_ensaio_id_ensaio
      LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
      JOIN contem c ON c.fk_relatorio_id_relatorio = av.fk_relatorio_id_relatorio AND c.fk_legislacao_id_legislacao = av.fk_legislacao_id_legislacao
      JOIN legislacao l ON l.id_legislacao = av.fk_legislacao_id_legislacao
      JOIN classe_legislacao cl ON cl.id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
      LEFT JOIN criterio_regulatorio cr ON cr.id_criterio = av.fk_criterio_id_criterio
     WHERE av.fk_relatorio_id_relatorio = p_id
     ORDER BY e.descricao, c.ordem) x
$$;

-- ------------------------------------------------------------------
-- Estatística da análise histórica
--   Mann-Kendall (tendência, com correção de empates), inclinação de Sen (por mês)
--   e escore z do último valor (regra de 3 sigmas).
-- ------------------------------------------------------------------
-- Distribuição normal padrão (Abramowitz-Stegun 26.2.17).
CREATE FUNCTION ist.normal_cdf(z float8) RETURNS float8 LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE t float8 := 1 / (1 + 0.2316419 * abs(z)); d float8 := 0.3989422804014327 * exp(-z * z / 2); p float8;
BEGIN
  p := d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  RETURN CASE WHEN z > 0 THEN 1 - p ELSE p END;
END $$;

CREATE FUNCTION ist.mann_kendall(ys float8[]) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE n int := coalesce(cardinality(ys), 0); s int := 0; correcao float8; variancia float8; z float8; p float8;
BEGIN
  FOR i IN 1 .. n - 1 LOOP
    FOR j IN i + 1 .. n LOOP
      s := s + sign(ys[j] - ys[i])::int;
    END LOOP;
  END LOOP;
  SELECT coalesce(sum(t * (t - 1) * (2 * t + 5)), 0) INTO correcao
    FROM (SELECT count(*)::float8 AS t FROM unnest(ys) y GROUP BY y) g WHERE t > 1;
  variancia := (n::float8 * (n - 1) * (2 * n + 5) - correcao) / 18;
  z := CASE WHEN variancia = 0 THEN 0 WHEN s > 0 THEN (s - 1) / sqrt(variancia) WHEN s < 0 THEN (s + 1) / sqrt(variancia) ELSE 0 END;
  p := CASE WHEN z = 0 THEN 1 ELSE least(1, greatest(0, 2 * (1 - ist.normal_cdf(abs(z))))) END;
  RETURN jsonb_build_object('s', s, 'variancia', variancia, 'z', z, 'p', p,
                            'tau', CASE WHEN n > 1 THEN s / (n::float8 * (n - 1) / 2) END);
END $$;

-- Inclinação de Sen em unidades por mês (30 dias). p_pontos: [{data, valor}]
CREATE FUNCTION ist.inclinacao_sen(p_pontos jsonb) RETURNS float8 LANGUAGE sql IMMUTABLE AS $$
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY inc) FROM (
    SELECT ((b.p ->> 'valor')::float8 - (a.p ->> 'valor')::float8)
           / (extract(epoch FROM ((b.p ->> 'data')::timestamp - (a.p ->> 'data')::timestamp)) / (30 * 86400)) AS inc
      FROM jsonb_array_elements(p_pontos) WITH ORDINALITY a(p, i)
      JOIN jsonb_array_elements(p_pontos) WITH ORDINALITY b(p, j) ON b.j > a.i
     WHERE (b.p ->> 'data')::timestamp > (a.p ->> 'data')::timestamp) q
$$;

-- ------------------------------------------------------------------
-- Análise histórica por ponto de coleta e ensaio
-- ------------------------------------------------------------------
-- Série do ponto/ensaio, com a avaliação de cada resultado na legislação/classe escolhida.
CREATE FUNCTION ist.serie(p_ponto int, p_ensaio int, p_classe int, p_de date, p_ate date) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE
  leg jsonb; x record; crit jsonb; av jsonb; op text; val numeric; i jsonb; pontos jsonb := '[]';
BEGIN
  IF p_classe IS NOT NULL THEN
    SELECT to_jsonb(q) INTO leg FROM (
      SELECT l.*, cl.nome_classe FROM legislacao_classe_possui p
        JOIN legislacao l ON l.id_legislacao = p.fk_legislacao_id_legislacao
        JOIN classe_legislacao cl ON cl.id_classe_legislacao = p.fk_classe_legislacao_id_classe_legislacao
       WHERE p.fk_classe_legislacao_id_classe_legislacao = p_classe) q;
  END IF;
  FOR x IN
    SELECT r.id_resultado, r.resultado_original, r.operador_resultado, r.valor_numerico, r.limite_quantificacao,
           r.status_resultado, r.data_inicio_ensaio, a.id_amostra, a.codigo_interno, a.data_hora_coleta,
           a.fk_origem_amostra_id_origem AS id_origem, o.descricao AS origem, u.sigla AS unidade
      FROM resultado_ensaio r
      JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
      JOIN origem_amostra o ON o.id_origem = a.fk_origem_amostra_id_origem
      JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
      LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
     WHERE a.fk_ponto_coleta_id_ponto_coleta = p_ponto AND r.fk_ensaio_id_ensaio = p_ensaio
       AND r.status_resultado <> 'REPROVADO' AND a.status_amostra <> 'CANCELADA'
       AND (p_de IS NULL OR a.data_hora_coleta >= p_de)
       AND (p_ate IS NULL OR a.data_hora_coleta < p_ate + 1)
     ORDER BY a.data_hora_coleta, r.id_resultado
  LOOP
    crit := NULL; av := NULL;
    IF leg IS NOT NULL THEN
      crit := ist.buscar_criterio(p_classe, p_ensaio, x.id_origem);
      av := ist.avaliar(to_jsonb(x), x.unidade, crit, leg, coalesce(x.data_inicio_ensaio::text, x.data_hora_coleta::text));
    END IF;
    op := x.operador_resultado; val := x.valor_numerico;
    IF val IS NULL THEN
      i := ist.interpretar_resultado(x.resultado_original);
      op := i ->> 'operador'; val := (i ->> 'valor')::numeric;
    END IF;
    pontos := pontos || jsonb_build_array(jsonb_build_object(
      'id_resultado', x.id_resultado, 'id_amostra', x.id_amostra, 'codigo_interno', x.codigo_interno,
      'data', x.data_hora_coleta, 'resultado_original', x.resultado_original, 'operador', op, 'valor', val,
      'unidade', x.unidade, 'origem', x.origem, 'status_resultado', x.status_resultado,
      'censurado', coalesce(op IN ('<', '<=', '>', '>='), false),
      'situacao', av -> 'situacao', 'justificativa', av -> 'justificativa',
      'limite_min', crit -> 'valor_min_permitido', 'limite_max', crit -> 'valor_max_permitido',
      'unidade_limite', crit -> 'unidade'));
  END LOOP;
  RETURN jsonb_build_object('pontos', pontos, 'legislacao', leg);
END $$;

-- Análise estatística da série + alertas candidatos (sem gravar).
CREATE FUNCTION ist.analisar(p_pontos jsonb, p jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  n int := jsonb_array_length(coalesce(p_pontos, '[]')); numericos jsonb; n_num int; valores float8[];
  ultimo jsonb; un text; mk jsonb; sen float8; signif boolean; direcao text; lim_max boolean; lim_min boolean; rumo boolean;
  anteriores float8[]; m float8; dp float8; z float8; fora jsonb; avaliados jsonb; a jsonb; b jsonb;
  saida jsonb; limitacoes jsonb := '[]'; alertas jsonb := '[]';
  min_tend int := (p ->> 'minPontosTendencia')::int; min_desv int := (p ->> 'minPontosDesvio')::int;
BEGIN
  SELECT coalesce(jsonb_agg(x ORDER BY o), '[]') INTO numericos
    FROM jsonb_array_elements(coalesce(p_pontos, '[]')) WITH ORDINALITY t(x, o)
   WHERE x ->> 'valor' IS NOT NULL AND NOT coalesce((x ->> 'censurado')::boolean, false);
  n_num := jsonb_array_length(numericos);
  SELECT array_agg((x ->> 'valor')::float8 ORDER BY o) INTO valores FROM jsonb_array_elements(numericos) WITH ORDINALITY t(x, o);
  ultimo := CASE WHEN n > 0 THEN p_pontos -> (n - 1) END;
  un := coalesce(ultimo ->> 'unidade', '');

  saida := jsonb_build_object(
    'n', n, 'n_numericos', n_num,
    'n_censurados', (SELECT count(*) FROM jsonb_array_elements(coalesce(p_pontos, '[]')) x WHERE coalesce((x ->> 'censurado')::boolean, false)),
    'estatisticas', CASE WHEN n_num > 0 THEN (
        SELECT jsonb_build_object('minimo', min(v), 'maximo', max(v), 'media', avg(v),
                                  'desvio_padrao', CASE WHEN count(*) > 1 THEN stddev_samp(v) END)
          FROM unnest(valores) v) END,
    'parametros', p, 'tendencia', NULL, 'desvio', NULL, 'recorrencia', NULL, 'mudanca', NULL);

  IF n = 0 THEN
    RETURN saida || jsonb_build_object('limitacoes', jsonb_build_array('Não há resultados para este ponto e ensaio no período.'), 'alertas', '[]'::jsonb);
  END IF;

  -- Tendência (Mann-Kendall + Sen)
  IF n_num >= min_tend THEN
    mk := ist.mann_kendall(valores);
    sen := ist.inclinacao_sen(numericos);
    signif := (mk ->> 'p')::float8 < (p ->> 'alfaTendencia')::float8;
    direcao := CASE WHEN NOT signif THEN 'SEM_TENDENCIA' WHEN (mk ->> 's')::int > 0 THEN 'AUMENTO' ELSE 'DIMINUICAO' END;
    saida := saida || jsonb_build_object('tendencia',
      jsonb_build_object('metodo', 'Mann-Kendall (aproximação normal) + inclinação de Sen') || mk
      || jsonb_build_object('significativa', signif, 'direcao', direcao, 'inclinacao_por_mes', sen));
    IF n_num < 10 THEN
      limitacoes := limitacoes || to_jsonb(format('Tendência calculada com %s valores: com menos de 10 pontos o teste tem baixo poder; interpretar com cautela.', n_num));
    END IF;
    IF signif THEN
      SELECT bool_or(x ->> 'limite_max' IS NOT NULL), bool_or(x ->> 'limite_min' IS NOT NULL AND (x ->> 'limite_min')::numeric > 0)
        INTO lim_max, lim_min FROM jsonb_array_elements(numericos) x;
      rumo := (direcao = 'AUMENTO' AND lim_max) OR (direcao = 'DIMINUICAO' AND lim_min);
      alertas := alertas || jsonb_build_array(jsonb_build_object(
        'tipo_alerta', 'TENDENCIA', 'severidade', CASE WHEN rumo THEN 'MEDIA' ELSE 'BAIXA' END,
        'descricao', format('Tendência de %s estatisticamente significativa (Mann-Kendall, %s; inclinação de Sen ≈ %s %s/mês)%s.',
           CASE WHEN direcao = 'AUMENTO' THEN 'aumento' ELSE 'diminuição' END,
           CASE WHEN (mk ->> 'p')::float8 < 0.001 THEN 'p < 0,001' ELSE 'p = ' || ist.fmt((mk ->> 'p')::numeric, 3) END,
           CASE WHEN sen IS NULL THEN '—' ELSE ist.fmt(sen::numeric, 3) END, un,
           CASE WHEN rumo THEN ', em direção ao limite aplicável' ELSE '' END),
        'evidencias', jsonb_build_object('p', mk -> 'p', 's', mk -> 's', 'tau', mk -> 'tau', 'inclinacao_por_mes', sen, 'n', n_num)));
    END IF;
  ELSE
    limitacoes := limitacoes || to_jsonb(format('Dados insuficientes para avaliar tendência: %s valor(es) numérico(s); mínimo %s.', n_num, min_tend));
  END IF;

  -- Desvio do último resultado em relação aos anteriores (regra de 3 sigmas)
  IF ultimo IS NOT NULL AND NOT coalesce((ultimo ->> 'censurado')::boolean, false) AND ultimo ->> 'valor' IS NOT NULL THEN
    SELECT array_agg((x ->> 'valor')::float8 ORDER BY o) INTO anteriores
      FROM jsonb_array_elements(numericos) WITH ORDINALITY t(x, o) WHERE x -> 'id_resultado' <> ultimo -> 'id_resultado';
    IF coalesce(cardinality(anteriores), 0) >= min_desv THEN
      SELECT avg(v), stddev_samp(v) INTO m, dp FROM unnest(anteriores) v;
      z := CASE WHEN dp IS NOT NULL AND dp <> 0 THEN ((ultimo ->> 'valor')::float8 - m) / dp END;
      saida := saida || jsonb_build_object('desvio', jsonb_build_object('media_anteriores', m, 'desvio_padrao_anteriores', dp,
                 'z', z, 'limiar_z', p -> 'zDesvio', 'n_anteriores', cardinality(anteriores)));
      IF z IS NOT NULL AND abs(z) >= (p ->> 'zDesvio')::float8 THEN
        alertas := alertas || jsonb_build_array(jsonb_build_object(
          'tipo_alerta', 'DESVIO', 'severidade', CASE WHEN ultimo ->> 'situacao' = 'NAO_ATENDE' THEN 'ALTA' ELSE 'MEDIA' END,
          'descricao', format('Último resultado (%s %s) está %s desvios-padrão %s da média dos %s anteriores (%s %s).',
             ultimo ->> 'resultado_original', un, ist.fmt(abs(z)::numeric, 1), CASE WHEN z > 0 THEN 'acima' ELSE 'abaixo' END,
             cardinality(anteriores), ist.fmt(m::numeric, 2), un),
          'evidencias', jsonb_build_object('z', z, 'media', m, 'desvio_padrao', dp, 'n', cardinality(anteriores))));
      END IF;
    ELSE
      limitacoes := limitacoes || to_jsonb(format('Dados insuficientes para avaliar desvio do último resultado: %s valor(es) anterior(es); mínimo %s.',
                                                  coalesce(cardinality(anteriores), 0), min_desv));
    END IF;
  END IF;

  -- Recorrência e mudança relevante (exigem legislação/classe escolhida)
  SELECT coalesce(jsonb_agg(x ORDER BY o), '[]') INTO avaliados
    FROM jsonb_array_elements(p_pontos) WITH ORDINALITY t(x, o) WHERE x ->> 'situacao' IN ('ATENDE', 'NAO_ATENDE');
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_pontos) x WHERE x ->> 'situacao' IS NOT NULL) THEN
    SELECT coalesce(jsonb_agg(x ORDER BY o), '[]') INTO fora
      FROM jsonb_array_elements(p_pontos) WITH ORDINALITY t(x, o) WHERE x ->> 'situacao' = 'NAO_ATENDE';
    saida := saida || jsonb_build_object('recorrencia', jsonb_build_object(
      'nao_atende', jsonb_array_length(fora), 'avaliados', jsonb_array_length(avaliados),
      'datas', (SELECT coalesce(jsonb_agg(x -> 'data' ORDER BY o), '[]') FROM jsonb_array_elements(fora) WITH ORDINALITY t(x, o)),
      'limiar', p -> 'minRecorrencia'));
    IF jsonb_array_length(fora) >= (p ->> 'minRecorrencia')::int THEN
      alertas := alertas || jsonb_build_array(jsonb_build_object(
        'tipo_alerta', 'RECORRENCIA', 'severidade', CASE WHEN ultimo ->> 'situacao' = 'NAO_ATENDE' THEN 'ALTA' ELSE 'MEDIA' END,
        'descricao', format('%s de %s resultados avaliados fora do limite no período (coletas de %s).',
           jsonb_array_length(fora), jsonb_array_length(avaliados),
           (SELECT string_agg(ist.data_br(x ->> 'data'), ', ' ORDER BY o) FROM jsonb_array_elements(fora) WITH ORDINALITY t(x, o))),
        'evidencias', jsonb_build_object('nao_atende', jsonb_array_length(fora), 'avaliados', jsonb_array_length(avaliados),
           'resultados', (SELECT jsonb_agg(x -> 'id_resultado' ORDER BY o) FROM jsonb_array_elements(fora) WITH ORDINALITY t(x, o)))));
    END IF;
    IF jsonb_array_length(avaliados) >= 2 THEN
      a := avaliados -> (jsonb_array_length(avaliados) - 2);
      b := avaliados -> (jsonb_array_length(avaliados) - 1);
      IF a ->> 'situacao' <> b ->> 'situacao' AND b -> 'id_resultado' = ultimo -> 'id_resultado' THEN
        saida := saida || jsonb_build_object('mudanca', jsonb_build_object('de', a -> 'situacao', 'para', b -> 'situacao'));
        alertas := alertas || jsonb_build_array(jsonb_build_object(
          'tipo_alerta', 'MUDANCA_RELEVANTE', 'severidade', CASE WHEN b ->> 'situacao' = 'NAO_ATENDE' THEN 'ALTA' ELSE 'BAIXA' END,
          'descricao', CASE WHEN b ->> 'situacao' = 'NAO_ATENDE'
             THEN format('O resultado passou a não atender ao limite (coleta anterior, de %s, atendia).', ist.data_br(a ->> 'data'))
             ELSE format('O resultado voltou a atender ao limite (coleta anterior, de %s, não atendia).', ist.data_br(a ->> 'data')) END,
          'evidencias', jsonb_build_object('anterior', a -> 'id_resultado', 'atual', b -> 'id_resultado')));
      END IF;
    END IF;
  ELSE
    limitacoes := limitacoes || to_jsonb('Escolha uma legislação e classe para avaliar recorrência e mudança de conformidade.'::text);
  END IF;

  RETURN saida || jsonb_build_object('limitacoes', limitacoes, 'alertas', alertas);
END $$;

CREATE FUNCTION ist.avaliar_historico(p_ponto int, p_ensaio int, p_classe int, p_de date, p_ate date) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE s jsonb; n int;
BEGIN
  s := ist.serie(p_ponto, p_ensaio, p_classe, p_de, p_ate);
  n := jsonb_array_length(s -> 'pontos');
  RETURN jsonb_build_object('pontos', s -> 'pontos', 'legislacao', s -> 'legislacao',
    'analise', ist.analisar(s -> 'pontos', ist.parametros()),
    'id_resultado_atual', CASE WHEN n > 0 THEN s -> 'pontos' -> (n - 1) -> 'id_resultado' END);
END $$;

-- Grava (ou atualiza) os alertas candidatos vinculados ao resultado mais recente da série.
CREATE FUNCTION ist.registrar_alertas(p_ponto int, p_ensaio int, p_classe int, p_de date, p_ate date) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE h jsonb; al jsonb; gravados jsonb := '[]'; linha jsonb;
BEGIN
  h := ist.avaliar_historico(p_ponto, p_ensaio, p_classe, p_de, p_ate);
  FOR al IN SELECT x FROM jsonb_array_elements(h -> 'analise' -> 'alertas') x LOOP
    INSERT INTO alerta_desvio (fk_resultado_id_resultado, tipo_alerta, severidade, descricao, evidencias)
    VALUES ((h ->> 'id_resultado_atual')::int, al ->> 'tipo_alerta', al ->> 'severidade', al ->> 'descricao', al -> 'evidencias')
    ON CONFLICT (fk_resultado_id_resultado, tipo_alerta)
    DO UPDATE SET severidade = EXCLUDED.severidade, descricao = EXCLUDED.descricao, evidencias = EXCLUDED.evidencias
    RETURNING to_jsonb(alerta_desvio.*) INTO linha;
    gravados := gravados || jsonb_build_array(linha);
  END LOOP;
  RETURN h || jsonb_build_object('alertas_gravados', gravados);
END $$;

-- ------------------------------------------------------------------
-- Demonstração: avalia os relatórios já liberados, grava a conclusão sugerida
-- e registra os alertas históricos dos dois pontos com série longa.
-- ------------------------------------------------------------------
CREATE FUNCTION ist.preparar_demo() RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; s record;
BEGIN
  FOR r IN SELECT id_relatorio FROM relatorio WHERE status_relatorio = 'LIBERADO' ORDER BY id_relatorio LOOP
    UPDATE relatorio SET conclusao_geral = ist.avaliar_relatorio(r.id_relatorio, true, true) -> 'parecer' ->> 'texto'
     WHERE id_relatorio = r.id_relatorio;
  END LOOP;
  FOR s IN
    SELECT p.id_ponto_coleta, e.id_ensaio, cl.id_classe_legislacao
      FROM (VALUES ('ETE-SAIDA', '106', 'Resolução CONSEMA nº 299'), ('RIO-MONTANTE', '15161', 'Portaria SES nº 1468/2022')) v(ponto, ensaio, leg)
      JOIN ponto_coleta p ON p.codigo_ponto = v.ponto
      JOIN ensaio e ON e.codigo_ensaio = v.ensaio
      JOIN legislacao l ON l.nome_legislacao = v.leg
      JOIN legislacao_classe_possui lp ON lp.fk_legislacao_id_legislacao = l.id_legislacao
      JOIN classe_legislacao cl ON cl.id_classe_legislacao = lp.fk_classe_legislacao_id_classe_legislacao AND cl.nome_classe = 'Sem classe'
  LOOP
    PERFORM ist.registrar_alertas(s.id_ponto_coleta, s.id_ensaio, s.id_classe_legislacao, NULL, NULL);
  END LOOP;
END $$;

-- ------------------------------------------------------------------
-- Supabase: cria o login (Supabase Auth) de cada profissional ativo que ainda não tem.
-- Execute no SQL Editor:  SELECT ist.criar_logins('SuaSenhaInicial');
-- O login é o e-mail do profissional. Cada um pode trocar a senha depois, na tela.
-- (Alternativa manual: Authentication → Users → Add user, com "Auto Confirm User".)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.criar_logins(p_senha text, p_email text DEFAULT NULL) RETURNS TABLE (email text, situacao text)
LANGUAGE plpgsql AS $$
DECLARE p record; uid uuid; col text;
BEGIN
  IF length(coalesce(p_senha, '')) < 8 THEN RAISE EXCEPTION 'Use uma senha com pelo menos 8 caracteres.'; END IF;
  IF to_regclass('auth.users') IS NULL THEN RAISE EXCEPTION 'Esta função é só para o Supabase (esquema auth não encontrado).'; END IF;
  FOR p IN SELECT lower(pr.email) AS email FROM profissional pr
            WHERE pr.ativo AND coalesce(pr.email, '') <> '' AND (p_email IS NULL OR lower(pr.email) = lower(p_email)) ORDER BY pr.nome LOOP
    EXECUTE 'SELECT id FROM auth.users WHERE lower(email) = $1' INTO uid USING p.email;
    IF uid IS NOT NULL THEN
      email := p.email; situacao := 'já tinha login'; RETURN NEXT; CONTINUE;
    END IF;
    uid := gen_random_uuid();
    EXECUTE $q$
      INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                              raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      VALUES ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2,
              extensions.crypt($3, extensions.gen_salt('bf')), now(),
              '{"provider":"email","providers":["email"]}', '{}', now(), now())$q$
      USING uid, p.email, p_senha;
    -- colunas de texto que o Supabase Auth não aceita nulas
    FOR col IN SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'auth' AND table_name = 'users'
                  AND column_name IN ('confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change',
                                      'email_change_token_current', 'reauthentication_token', 'phone_change', 'phone_change_token') LOOP
      EXECUTE format('UPDATE auth.users SET %1$I = coalesce(%1$I, '''') WHERE id = $1', col) USING uid;
    END LOOP;
    EXECUTE $q$
      INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      VALUES (gen_random_uuid(), $1, $1::text, jsonb_build_object('sub', $1::text, 'email', $2, 'email_verified', true),
              'email', now(), now(), now())$q$
      USING uid, p.email;
    email := p.email; situacao := 'login criado'; RETURN NEXT;
  END LOOP;
END $$;

-- ---------------- 09_api_rotas.sql ----------------
-- =====================================================================
-- 09_api_rotas.sql — rotas da API e função pública public.ist_api.
-- Cada bloco equivale a uma rota da antiga API Node (mesma validação, mesmas
-- mensagens e o mesmo JSON de resposta), agora executada dentro do banco.
-- =====================================================================

-- ------------------------------------------------------------------
-- Clientes, pontos, ensaios e tabelas de apoio (UC01–UC04)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.rotas_cadastros(metodo text, p text[], corpo jsonb, q jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  n int := cardinality(p); v_id int; d jsonb; v_busca text := CASE WHEN coalesce(q ->> 'busca', '') <> '' THEN '%' || (q ->> 'busca') || '%' END;
  spec_cliente jsonb := '[
    {"c":"razao_social","t":"texto","max":150,"r":"Razão social"},
    {"c":"cnpj","t":"regex","re":"^[0-9./-]{11,20}$","msg":"CNPJ inválido: use somente números, ponto, barra e hífen."},
    {"c":"email","t":"email","r":"E-mail"},
    {"c":"telefone","t":"textoOpc","max":20,"r":"Telefone"}]';
  spec_ponto jsonb := '[
    {"c":"codigo_ponto","t":"texto","max":30,"r":"Código do ponto"},
    {"c":"nome_ponto","t":"texto","max":100,"r":"Nome do ponto"},
    {"c":"descricao","t":"textoOpc","max":150,"r":"Descrição"},
    {"c":"latitude","t":"num","r":"Latitude","min":-90,"max":90,"msg":"Latitude entre -90 e 90."},
    {"c":"longitude","t":"num","r":"Longitude","min":-180,"max":180,"msg":"Longitude entre -180 e 180."},
    {"c":"ativo","t":"bool","r":"Ativo","padrao":true},
    {"c":"bairro","t":"textoOpc","max":100,"r":"Bairro"},
    {"c":"cidade","t":"textoOpc","max":100,"r":"Cidade"},
    {"c":"uf","t":"textoOpc","max":20,"r":"UF"},
    {"c":"fk_cliente_id_cliente","t":"int","r":"Cliente"}]';
  spec_ensaio jsonb := '[
    {"c":"codigo_ensaio","t":"texto","max":20,"r":"Código do ensaio"},
    {"c":"descricao","t":"texto","max":150,"r":"Descrição"},
    {"c":"tipo_ensaio","t":"textoOpc","max":50,"r":"Tipo"},
    {"c":"ativo","t":"bool","r":"Ativo","padrao":true},
    {"c":"fk_unidade_medida_id_unidade_medida","t":"intOpc","r":"Unidade"}]';
BEGIN
  -- Clientes
  IF p[1] = 'clientes' AND n = 1 AND metodo = 'GET' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT c.*, (SELECT count(*)::int FROM ponto_coleta pc WHERE pc.fk_cliente_id_cliente = c.id_cliente) AS qtd_pontos,
             (SELECT count(*)::int FROM proposta_comercial pp WHERE pp.fk_cliente_id_cliente = c.id_cliente) AS qtd_propostas
        FROM cliente c WHERE (v_busca IS NULL OR c.razao_social ILIKE v_busca OR c.cnpj ILIKE v_busca)
       ORDER BY c.razao_social) x);
  ELSIF p[1] = 'clientes' AND n = 1 AND metodo = 'POST' THEN
    v_id := ist.inserir('cliente', 'id_cliente', ist.validar(corpo, spec_cliente));
    PERFORM ist.status(201);
    RETURN jsonb_build_object('id_cliente', v_id, 'mensagem', 'Cliente cadastrado.');
  ELSIF p[1] = 'clientes' AND n = 2 THEN
    v_id := ist.id(p[2]);
    IF metodo = 'GET' THEN
      SELECT to_jsonb(c) INTO d FROM cliente c WHERE c.id_cliente = v_id;
      IF d IS NULL THEN PERFORM ist.erro(404, 'Cliente não encontrado.'); END IF;
      RETURN d || jsonb_build_object(
        'pontos', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.codigo_ponto), '[]') FROM ponto_coleta x WHERE x.fk_cliente_id_cliente = v_id),
        'propostas', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.data_inicio DESC), '[]') FROM proposta_comercial x WHERE x.fk_cliente_id_cliente = v_id));
    ELSIF metodo = 'PUT' THEN
      IF NOT ist.atualizar('cliente', 'id_cliente', v_id, ist.validar(corpo, spec_cliente)) THEN PERFORM ist.erro(404, 'Cliente não encontrado.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Cliente atualizado.');
    ELSIF metodo = 'DELETE' THEN
      DELETE FROM cliente WHERE id_cliente = v_id;
      IF NOT FOUND THEN PERFORM ist.erro(404, 'Cliente não encontrado.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Cliente excluído.');
    END IF;

  -- Pontos de coleta
  ELSIF p[1] = 'pontos' AND n = 1 AND metodo = 'GET' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT pc.*, c.razao_social,
             (SELECT count(*)::int FROM amostra a WHERE a.fk_ponto_coleta_id_ponto_coleta = pc.id_ponto_coleta) AS qtd_amostras
        FROM ponto_coleta pc JOIN cliente c ON c.id_cliente = pc.fk_cliente_id_cliente
       WHERE (nullif(q ->> 'cliente', '') IS NULL OR pc.fk_cliente_id_cliente = (q ->> 'cliente')::int)
       ORDER BY c.razao_social, pc.codigo_ponto) x);
  ELSIF p[1] = 'pontos' AND n = 1 AND metodo = 'POST' THEN
    v_id := ist.inserir('ponto_coleta', 'id_ponto_coleta', ist.validar(corpo, spec_ponto));
    PERFORM ist.status(201);
    RETURN jsonb_build_object('id_ponto_coleta', v_id, 'mensagem', 'Ponto de coleta cadastrado.');
  ELSIF p[1] = 'pontos' AND n = 2 THEN
    v_id := ist.id(p[2]);
    IF metodo = 'GET' THEN
      SELECT to_jsonb(x) INTO d FROM (SELECT pc.*, c.razao_social FROM ponto_coleta pc JOIN cliente c ON c.id_cliente = pc.fk_cliente_id_cliente
                                       WHERE pc.id_ponto_coleta = v_id) x;
      IF d IS NULL THEN PERFORM ist.erro(404, 'Ponto de coleta não encontrado.'); END IF;
      RETURN d;
    ELSIF metodo = 'PUT' THEN
      IF NOT ist.atualizar('ponto_coleta', 'id_ponto_coleta', v_id, ist.validar(corpo, spec_ponto)) THEN PERFORM ist.erro(404, 'Ponto de coleta não encontrado.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Ponto de coleta atualizado.');
    ELSIF metodo = 'DELETE' THEN
      DELETE FROM ponto_coleta WHERE id_ponto_coleta = v_id;
      IF NOT FOUND THEN PERFORM ist.erro(404, 'Ponto de coleta não encontrado.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Ponto de coleta excluído.');
    END IF;

  -- Ensaios
  ELSIF p[1] = 'ensaios' AND n = 1 AND metodo = 'GET' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT e.*, u.sigla AS unidade,
             (SELECT count(*)::int FROM criterio_regulatorio c WHERE c.fk_ensaio_id_ensaio = e.id_ensaio) AS qtd_criterios
        FROM ensaio e LEFT JOIN unidade_medida u ON u.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
       WHERE (v_busca IS NULL OR e.descricao ILIKE v_busca OR e.codigo_ensaio ILIKE v_busca)
       ORDER BY e.descricao, e.codigo_ensaio
       LIMIT least(coalesce(nullif(CASE WHEN q ->> 'limite' ~ '^[0-9]+$' THEN (q ->> 'limite')::int END, 0), 500), 1000)) x);
  ELSIF p[1] = 'ensaios' AND n = 1 AND metodo = 'POST' THEN
    v_id := ist.inserir('ensaio', 'id_ensaio', ist.validar(corpo, spec_ensaio));
    PERFORM ist.status(201);
    RETURN jsonb_build_object('id_ensaio', v_id, 'mensagem', 'Ensaio cadastrado.');
  ELSIF p[1] = 'ensaios' AND n = 2 AND metodo = 'PUT' THEN
    IF NOT ist.atualizar('ensaio', 'id_ensaio', ist.id(p[2]), ist.validar(corpo, spec_ensaio)) THEN PERFORM ist.erro(404, 'Ensaio não encontrado.'); END IF;
    RETURN jsonb_build_object('mensagem', 'Ensaio atualizado.');

  -- Tabelas de apoio
  ELSIF n = 1 AND metodo = 'GET' AND p[1] = 'unidades' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.sigla), '[]') FROM unidade_medida x);
  ELSIF n = 1 AND metodo = 'GET' AND p[1] = 'celulas' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.sigla), '[]') FROM celula_realizacao x);
  ELSIF n = 1 AND metodo = 'GET' AND p[1] = 'profissionais' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT id_profissional, nome, matricula, registro_profissional, funcao, email, perfil_acesso, ativo
        FROM profissional ORDER BY nome) x);
  ELSIF n = 1 AND metodo = 'GET' AND p[1] = 'origens' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT o.id_origem, o.descricao, m.id_matriz, m.nome_matriz FROM origem_amostra o
        JOIN matriz m ON m.id_matriz = o.fk_matriz_id_matriz ORDER BY m.nome_matriz, o.descricao) x);
  END IF;
  RETURN NULL;
END $$;

-- ------------------------------------------------------------------
-- Propostas comerciais e itens (UC06, UC08)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.validar_proposta(corpo jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  d jsonb; it jsonb; i int := 0; itens jsonb := '[]'; erros jsonb := '[]'; x jsonb;
  spec jsonb := '[
    {"c":"numero_proposta","t":"texto","max":20,"r":"Número da proposta"},
    {"c":"data_inicio","t":"data","r":"Data de início"},
    {"c":"data_fim","t":"dataOpc","r":"Data de fim"},
    {"c":"status_proposta","t":"enum","valores":["EM_ELABORACAO","ENVIADA","APROVADA","RECUSADA","ENCERRADA"],"msg":"Status inválido.","padrao":"EM_ELABORACAO"},
    {"c":"observacoes","t":"textoOpc","max":5000,"r":"Observações"},
    {"c":"fk_cliente_id_cliente","t":"int","r":"Cliente"}]';
  spec_item jsonb := '[
    {"c":"fk_ensaio_id_ensaio","t":"int","r":"Ensaio"},
    {"c":"quantidade_prevista","t":"int","r":"Quantidade","msg_num":"Quantidade deve ser numérica.","msg_int":"Quantidade deve ser um número inteiro.","msg_pos":"Quantidade deve ser maior que zero."},
    {"c":"frequencia","t":"textoOpc","max":50,"r":"Frequência"},
    {"c":"prazo_previsto","t":"textoOpc","max":50,"r":"Prazo previsto"},
    {"c":"observacao","t":"textoOpc","max":5000,"r":"Observação"},
    {"c":"status_item","t":"enum","valores":["PREVISTO","EM_EXECUCAO","CONCLUIDO","CANCELADO"],"padrao":"PREVISTO"}]';
BEGIN
  d := ist.validar(corpo, spec, '', false);
  IF d ? '_erros' THEN erros := d -> '_erros'; END IF;
  x := coalesce(corpo, '{}') -> 'itens';
  IF x IS NOT NULL AND jsonb_typeof(x) <> 'null' AND jsonb_typeof(x) <> 'array' THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'itens', 'mensagem', 'Itens: informe uma lista.'));
  ELSIF jsonb_typeof(x) = 'array' THEN
    FOR it IN SELECT v FROM jsonb_array_elements(x) v LOOP
      d := d; -- mantém o objeto principal
      x := ist.validar(it, spec_item, 'itens.' || i || '.', false);
      IF x ? '_erros' THEN erros := erros || (x -> '_erros'); ELSE itens := itens || jsonb_build_array(x); END IF;
      i := i + 1;
    END LOOP;
  END IF;
  IF jsonb_array_length(erros) > 0 THEN PERFORM ist.erro(422, 'Dados inválidos.', erros); END IF;
  IF d ->> 'data_fim' IS NOT NULL AND d ->> 'data_fim' < d ->> 'data_inicio' THEN
    PERFORM ist.erro_campo('data_fim', 'A data de fim não pode ser anterior à de início.');
  END IF;
  RETURN d || jsonb_build_object('itens', itens);
END $$;

CREATE FUNCTION ist.gravar_itens(p_proposta int, p_itens jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE it jsonb;
BEGIN
  DELETE FROM item_proposta WHERE fk_proposta_comercial_id_proposta = p_proposta;
  FOR it IN SELECT v FROM jsonb_array_elements(p_itens) v LOOP
    PERFORM ist.inserir('item_proposta', 'id_item_proposta', it || jsonb_build_object('fk_proposta_comercial_id_proposta', p_proposta));
  END LOOP;
END $$;

CREATE FUNCTION ist.rotas_propostas(metodo text, p text[], corpo jsonb, q jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE n int := cardinality(p); v_id int; d jsonb; v_status text;
BEGIN
  IF n = 1 AND metodo = 'GET' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT pp.*, c.razao_social,
             (SELECT count(*)::int FROM item_proposta i WHERE i.fk_proposta_comercial_id_proposta = pp.id_proposta) AS qtd_itens
        FROM proposta_comercial pp JOIN cliente c ON c.id_cliente = pp.fk_cliente_id_cliente
       WHERE (nullif(q ->> 'cliente', '') IS NULL OR pp.fk_cliente_id_cliente = (q ->> 'cliente')::int)
         AND (nullif(q ->> 'status', '') IS NULL OR pp.status_proposta = q ->> 'status')
       ORDER BY pp.data_inicio DESC, pp.numero_proposta) x);
  ELSIF n = 1 AND metodo = 'POST' THEN
    d := ist.validar_proposta(corpo);
    v_id := ist.inserir('proposta_comercial', 'id_proposta', d - 'itens');
    PERFORM ist.gravar_itens(v_id, d -> 'itens');
    PERFORM ist.status(201);
    RETURN jsonb_build_object('id_proposta', v_id, 'mensagem', 'Proposta cadastrada.');
  ELSIF n = 2 THEN
    v_id := ist.id(p[2]);
    IF metodo = 'GET' THEN
      SELECT to_jsonb(x) INTO d FROM (SELECT pp.*, c.razao_social FROM proposta_comercial pp
                                        JOIN cliente c ON c.id_cliente = pp.fk_cliente_id_cliente WHERE pp.id_proposta = v_id) x;
      IF d IS NULL THEN PERFORM ist.erro(404, 'Proposta não encontrada.'); END IF;
      RETURN d || jsonb_build_object('itens', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT i.*, e.codigo_ensaio, e.descricao AS ensaio FROM item_proposta i JOIN ensaio e ON e.id_ensaio = i.fk_ensaio_id_ensaio
         WHERE i.fk_proposta_comercial_id_proposta = v_id ORDER BY i.id_item_proposta) x));
    ELSIF metodo = 'PUT' THEN
      d := ist.validar_proposta(corpo);
      SELECT status_proposta INTO v_status FROM proposta_comercial WHERE id_proposta = v_id FOR UPDATE;
      IF NOT FOUND THEN PERFORM ist.erro(404, 'Proposta não encontrada.'); END IF;
      IF v_status = 'ENCERRADA' THEN PERFORM ist.erro(409, 'Proposta encerrada não pode ser alterada.'); END IF;
      PERFORM ist.atualizar('proposta_comercial', 'id_proposta', v_id, d - 'itens');
      PERFORM ist.gravar_itens(v_id, d -> 'itens');
      RETURN jsonb_build_object('mensagem', 'Proposta atualizada.');
    ELSIF metodo = 'DELETE' THEN
      DELETE FROM proposta_comercial WHERE id_proposta = v_id AND status_proposta IN ('EM_ELABORACAO', 'RECUSADA');
      IF NOT FOUND THEN PERFORM ist.erro(409, 'Só é possível excluir propostas em elaboração ou recusadas.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Proposta excluída.');
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ------------------------------------------------------------------
-- Amostras (UC07, UC09, UC10) e resultados de ensaio (UC12, UC13)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.amostras_consulta(p_id int, q jsonb) RETURNS SETOF jsonb LANGUAGE sql STABLE AS $$
  SELECT to_jsonb(x) FROM (
    SELECT a.*, pc.codigo_ponto, pc.nome_ponto, c.id_cliente, c.razao_social, o.descricao AS origem, m.nome_matriz,
           (SELECT count(*)::int FROM resultado_ensaio r WHERE r.fk_amostra_id_amostra = a.id_amostra) AS qtd_resultados,
           (SELECT count(*)::int FROM resultado_ensaio r WHERE r.fk_amostra_id_amostra = a.id_amostra AND r.status_resultado = 'VALIDADO') AS qtd_validados,
           (SELECT max(id_relatorio) FROM relatorio rl WHERE rl.fk_amostra_id_amostra = a.id_amostra AND rl.status_relatorio <> 'CANCELADO') AS id_relatorio
      FROM amostra a
      JOIN ponto_coleta pc ON pc.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
      JOIN cliente c ON c.id_cliente = pc.fk_cliente_id_cliente
      JOIN origem_amostra o ON o.id_origem = a.fk_origem_amostra_id_origem
      JOIN matriz m ON m.id_matriz = o.fk_matriz_id_matriz
     WHERE (p_id IS NULL OR a.id_amostra = p_id)
       AND (nullif(q ->> 'status', '') IS NULL OR a.status_amostra = q ->> 'status')
       AND (nullif(q ->> 'ponto', '') IS NULL OR a.fk_ponto_coleta_id_ponto_coleta = (q ->> 'ponto')::int)
       AND (nullif(q ->> 'cliente', '') IS NULL OR c.id_cliente = (q ->> 'cliente')::int)
       AND (nullif(q ->> 'busca', '') IS NULL OR a.codigo_interno::text ILIKE '%' || (q ->> 'busca') || '%'
            OR c.razao_social ILIKE '%' || (q ->> 'busca') || '%' OR pc.nome_ponto ILIKE '%' || (q ->> 'busca') || '%')
     ORDER BY a.data_hora_coleta DESC LIMIT 500) x
$$;

CREATE FUNCTION ist.validar_amostra(corpo jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d jsonb;
BEGIN
  d := ist.validar(corpo, '[
    {"c":"codigo_interno","t":"int","r":"Código interno"},
    {"c":"codigo_externo","t":"textoOpc","max":30,"r":"Código externo"},
    {"c":"data_hora_coleta","t":"datahora","r":"Data/hora da coleta"},
    {"c":"data_hora_recebimento","t":"datahoraOpc","r":"Data/hora do recebimento"},
    {"c":"temperatura_ambiente","t":"num","r":"Temperatura ambiente"},
    {"c":"temperatura_transporte","t":"num","r":"Temperatura de transporte"},
    {"c":"condicao_climatica","t":"textoOpc","max":2000,"r":"Condição climática"},
    {"c":"status_amostra","t":"enum","valores":["COLETADA","RECEBIDA","LIBERADA","EM_ENSAIO","EM_CONFERENCIA","CONCLUIDA","PENDENTE","CANCELADA"],"msg":"Status inválido.","padrao":"COLETADA"},
    {"c":"observacao","t":"textoOpc","max":5000,"r":"Observação"},
    {"c":"fk_ponto_coleta_id_ponto_coleta","t":"int","r":"Ponto de coleta"},
    {"c":"fk_origem_amostra_id_origem","t":"int","r":"Origem da amostra"}]');
  IF d ->> 'data_hora_recebimento' IS NOT NULL
     AND replace(d ->> 'data_hora_recebimento', ' ', 'T') < replace(d ->> 'data_hora_coleta', ' ', 'T') THEN
    PERFORM ist.erro_campo('data_hora_recebimento', 'A data de recebimento não pode ser anterior à data de coleta.');
  END IF;
  RETURN d;
END $$;

-- Interpreta o texto do resultado e preenche operador e valor (RN-RE-01).
CREATE FUNCTION ist.preparar_resultado(corpo jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d jsonb; i jsonb;
BEGIN
  d := ist.validar(corpo, '[
    {"c":"fk_amostra_id_amostra","t":"int","r":"Amostra"},
    {"c":"fk_ensaio_id_ensaio","t":"int","r":"Ensaio"},
    {"c":"resultado_original","t":"texto","max":50,"r":"Resultado"},
    {"c":"limite_quantificacao","t":"num","r":"Limite de quantificação"},
    {"c":"limite_deteccao","t":"num","r":"Limite de detecção"},
    {"c":"lote","t":"textoOpc","max":20,"r":"Lote"},
    {"c":"data_inicio_ensaio","t":"dataOpc","r":"Data de início do ensaio"},
    {"c":"data_conclusao_ensaio","t":"dataOpc","r":"Data de conclusão do ensaio"},
    {"c":"fk_celula_realizacao_id_celula","t":"intOpc","r":"Célula"},
    {"c":"fk_profissional_id_profissional","t":"intOpc","r":"Profissional"}]');
  i := ist.interpretar_resultado(d ->> 'resultado_original');
  IF NOT (i ->> 'valido')::boolean THEN
    PERFORM ist.erro(422, i ->> 'erro', jsonb_build_array(jsonb_build_object('campo', 'resultado_original', 'mensagem', i ->> 'erro')));
  END IF;
  IF (d ->> 'limite_deteccao')::numeric > (d ->> 'limite_quantificacao')::numeric THEN
    PERFORM ist.erro(422, 'O limite de detecção não pode ser maior que o limite de quantificação.');
  END IF;
  IF d ->> 'data_conclusao_ensaio' < d ->> 'data_inicio_ensaio' THEN
    PERFORM ist.erro(422, 'A data de conclusão do ensaio não pode ser anterior à de início.');
  END IF;
  RETURN d || jsonb_build_object('operador_resultado', i -> 'operador', 'valor_numerico', i -> 'valor', 'status_resultado', 'LANCADO');
END $$;

CREATE FUNCTION ist.exigir_resultado_editavel(p_id int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_status text; v_liberado boolean;
BEGIN
  SELECT r.status_resultado,
         EXISTS (SELECT 1 FROM avaliacao_conformidade av JOIN relatorio rl ON rl.id_relatorio = av.fk_relatorio_id_relatorio
                  WHERE av.fk_resultado_id_resultado = r.id_resultado AND rl.status_relatorio = 'LIBERADO')
    INTO v_status, v_liberado FROM resultado_ensaio r WHERE r.id_resultado = p_id;
  IF NOT FOUND THEN PERFORM ist.erro(404, 'Resultado não encontrado.'); END IF;
  IF v_liberado THEN PERFORM ist.erro(409, 'Resultado usado em relatório liberado não pode ser alterado.'); END IF;
  IF v_status = 'VALIDADO' THEN PERFORM ist.erro(409, 'Resultado validado: reprove-o antes de alterar.'); END IF;
END $$;

CREATE FUNCTION ist.rotas_amostras(metodo text, p text[], corpo jsonb, q jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE n int := cardinality(p); v_id int; d jsonb; v_status text;
BEGIN
  IF p[1] = 'amostras' THEN
    IF n = 1 AND metodo = 'GET' THEN
      RETURN (SELECT coalesce(jsonb_agg(x), '[]') FROM ist.amostras_consulta(NULL, q) x);
    ELSIF n = 1 AND metodo = 'POST' THEN
      v_id := ist.inserir('amostra', 'id_amostra', ist.validar_amostra(corpo));
      PERFORM ist.status(201);
      RETURN jsonb_build_object('id_amostra', v_id, 'mensagem', 'Amostra registrada.');
    ELSIF n = 2 AND p[2] = 'proximo-codigo' AND metodo = 'GET' THEN
      RETURN (SELECT jsonb_build_object('codigo', coalesce(max(codigo_interno), 26000) + 1) FROM amostra);
    ELSIF n = 2 THEN
      v_id := ist.id(p[2]);
      IF metodo = 'GET' THEN
        SELECT x INTO d FROM ist.amostras_consulta(v_id, '{}') x;
        IF d IS NULL THEN PERFORM ist.erro(404, 'Amostra não encontrada.'); END IF;
        RETURN d || jsonb_build_object(
          'resultados', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
            SELECT r.*, e.codigo_ensaio, e.descricao AS ensaio, un.sigla AS unidade, ce.sigla AS celula, pr.nome AS profissional
              FROM resultado_ensaio r
              JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
              LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
              LEFT JOIN celula_realizacao ce ON ce.id_celula = r.fk_celula_realizacao_id_celula
              LEFT JOIN profissional pr ON pr.id_profissional = r.fk_profissional_id_profissional
             WHERE r.fk_amostra_id_amostra = v_id ORDER BY e.descricao) x),
          'relatorios', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id_relatorio DESC), '[]') FROM relatorio x WHERE x.fk_amostra_id_amostra = v_id));
      ELSIF metodo = 'PUT' THEN
        IF NOT ist.atualizar('amostra', 'id_amostra', v_id, ist.validar_amostra(corpo)) THEN PERFORM ist.erro(404, 'Amostra não encontrada.'); END IF;
        RETURN jsonb_build_object('mensagem', 'Amostra atualizada.');
      ELSIF metodo = 'DELETE' THEN
        DELETE FROM amostra WHERE id_amostra = v_id;
        IF NOT FOUND THEN PERFORM ist.erro(404, 'Amostra não encontrada.'); END IF;
        RETURN jsonb_build_object('mensagem', 'Amostra excluída.');
      END IF;
    ELSIF n = 3 AND p[3] = 'status' AND metodo = 'PATCH' THEN
      v_id := ist.id(p[2]);
      d := ist.validar(corpo, '[{"c":"status_amostra","t":"enum","valores":["COLETADA","RECEBIDA","LIBERADA","EM_ENSAIO","EM_CONFERENCIA","CONCLUIDA","PENDENTE","CANCELADA"],"msg":"Status inválido."}]');
      UPDATE amostra SET status_amostra = d ->> 'status_amostra' WHERE id_amostra = v_id;
      IF NOT FOUND THEN PERFORM ist.erro(404, 'Amostra não encontrada.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Status da amostra alterado para ' || (d ->> 'status_amostra') || '.');
    END IF;

  ELSIF p[1] = 'resultados' THEN
    IF n = 1 AND metodo = 'POST' THEN
      v_id := ist.inserir('resultado_ensaio', 'id_resultado', ist.preparar_resultado(corpo));
      PERFORM ist.status(201);
      RETURN jsonb_build_object('id_resultado', v_id, 'mensagem', 'Resultado lançado e encaminhado para validação.');
    ELSIF n = 2 AND metodo = 'PUT' THEN
      v_id := ist.id(p[2]);
      PERFORM ist.exigir_resultado_editavel(v_id);
      PERFORM ist.atualizar('resultado_ensaio', 'id_resultado', v_id, ist.preparar_resultado(corpo));
      RETURN jsonb_build_object('mensagem', 'Resultado atualizado.');
    ELSIF n = 2 AND metodo = 'DELETE' THEN
      v_id := ist.id(p[2]);
      PERFORM ist.exigir_resultado_editavel(v_id);
      DELETE FROM resultado_ensaio WHERE id_resultado = v_id;
      RETURN jsonb_build_object('mensagem', 'Resultado excluído.');
    ELSIF n = 3 AND p[3] = 'validacao' AND metodo = 'POST' THEN
      PERFORM ist.exigir_perfil('ANALISTA', 'RESPONSAVEL_TECNICO');
      v_id := ist.id(p[2]);
      d := ist.validar(corpo, '[{"c":"status_resultado","t":"enum","valores":["VALIDADO","REPROVADO","LANCADO"]}]');
      IF EXISTS (SELECT 1 FROM avaliacao_conformidade av JOIN relatorio rl ON rl.id_relatorio = av.fk_relatorio_id_relatorio
                  WHERE av.fk_resultado_id_resultado = v_id AND rl.status_relatorio = 'LIBERADO') THEN
        PERFORM ist.erro(409, 'Resultado usado em relatório liberado não pode mudar de situação.');
      END IF;
      v_status := d ->> 'status_resultado';
      UPDATE resultado_ensaio SET status_resultado = v_status WHERE id_resultado = v_id;
      IF NOT FOUND THEN PERFORM ist.erro(404, 'Resultado não encontrado.'); END IF;
      RETURN jsonb_build_object('mensagem', CASE v_status WHEN 'VALIDADO' THEN 'Resultado validado.'
        WHEN 'REPROVADO' THEN 'Resultado reprovado: corrija e lance novamente.' ELSE 'Resultado reaberto.' END);
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ------------------------------------------------------------------
-- Legislações, classes e critérios regulatórios (UC05)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.validar_legislacao(corpo jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d jsonb;
BEGIN
  d := ist.validar(corpo, '[
    {"c":"nome_legislacao","t":"texto","max":150,"r":"Nome da legislação"},
    {"c":"numero_legislacao","t":"textoOpc","max":50,"r":"Número"},
    {"c":"descricao","t":"textoOpc","max":10000,"r":"Descrição"},
    {"c":"data_inicio_vigencia","t":"dataOpc","r":"Início da vigência"},
    {"c":"data_fim_vigencia","t":"dataOpc","r":"Fim da vigência"}]');
  IF d ->> 'data_fim_vigencia' < d ->> 'data_inicio_vigencia' THEN
    PERFORM ist.erro_campo('data_fim_vigencia', 'O fim da vigência não pode ser anterior ao início.');
  END IF;
  RETURN d;
END $$;

CREATE FUNCTION ist.validar_criterio(corpo jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE d jsonb; erros jsonb := '[]';
BEGIN
  d := ist.validar(corpo, '[
    {"c":"fk_classe_legislacao_id_classe_legislacao","t":"int","r":"Classe"},
    {"c":"fk_ensaio_id_ensaio","t":"int","r":"Ensaio"},
    {"c":"fk_unidade_medida_id_unidade_medida","t":"intOpc","r":"Unidade"},
    {"c":"fk_origem_amostra_id_origem","t":"intOpc","r":"Origem"},
    {"c":"valor_min_permitido","t":"num","r":"Valor mínimo permitido"},
    {"c":"valor_max_permitido","t":"num","r":"Valor máximo permitido"},
    {"c":"valor_min_alarme","t":"num","r":"Valor mínimo de alarme"},
    {"c":"valor_max_alarme","t":"num","r":"Valor máximo de alarme"},
    {"c":"texto_detalhado","t":"textoOpc","max":10000,"r":"Texto detalhado"},
    {"c":"parecer_favoravel","t":"textoOpc","max":10000,"r":"Parecer favorável"},
    {"c":"parecer_desfavoravel","t":"textoOpc","max":10000,"r":"Parecer desfavorável"}]');
  IF (d ->> 'valor_min_permitido')::numeric > (d ->> 'valor_max_permitido')::numeric THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'valor_max_permitido', 'mensagem', 'O mínimo permitido não pode ser maior que o máximo.'));
  END IF;
  IF (d ->> 'valor_min_alarme')::numeric > (d ->> 'valor_max_alarme')::numeric THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'valor_max_alarme', 'mensagem', 'O mínimo de alarme não pode ser maior que o máximo de alarme.'));
  END IF;
  IF d ->> 'valor_min_permitido' IS NULL AND d ->> 'valor_max_permitido' IS NULL AND d ->> 'texto_detalhado' IS NULL THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'texto_detalhado', 'mensagem', 'Informe um limite numérico ou descreva o critério no texto detalhado.'));
  END IF;
  IF jsonb_array_length(erros) > 0 THEN PERFORM ist.erro(422, 'Dados inválidos.', erros); END IF;
  RETURN d;
END $$;

CREATE FUNCTION ist.rotas_legislacoes(metodo text, p text[], corpo jsonb, q jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE n int := cardinality(p); v_id int; v_classe int; d jsonb;
BEGIN
  IF p[1] = 'legislacoes' THEN
    IF n = 1 AND metodo = 'GET' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT l.*,
               (SELECT string_agg(o.sigla, ', ') FROM orgao_emissor o WHERE o.fk_legislacao_id_legislacao = l.id_legislacao) AS orgaos,
               (SELECT count(*)::int FROM legislacao_classe_possui lp WHERE lp.fk_legislacao_id_legislacao = l.id_legislacao) AS qtd_classes,
               (SELECT count(*)::int FROM criterio_regulatorio c JOIN legislacao_classe_possui lp
                   ON lp.fk_classe_legislacao_id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
                 WHERE lp.fk_legislacao_id_legislacao = l.id_legislacao) AS qtd_criterios
          FROM legislacao l ORDER BY qtd_criterios DESC, l.nome_legislacao) x);
    ELSIF n = 1 AND metodo = 'POST' THEN
      PERFORM ist.exigir_perfil('GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO');
      v_id := ist.inserir('legislacao', 'id_legislacao', ist.validar_legislacao(corpo));
      PERFORM ist.status(201);
      RETURN jsonb_build_object('id_legislacao', v_id, 'mensagem', 'Legislação cadastrada.');
    ELSIF n = 2 AND p[2] = 'classes' AND metodo = 'GET' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT l.id_legislacao, l.nome_legislacao, l.data_inicio_vigencia, l.data_fim_vigencia,
               c.id_classe_legislacao, c.nome_classe,
               (SELECT count(*)::int FROM criterio_regulatorio cr WHERE cr.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao) AS qtd_criterios
          FROM legislacao l
          JOIN legislacao_classe_possui lp ON lp.fk_legislacao_id_legislacao = l.id_legislacao
          JOIN classe_legislacao c ON c.id_classe_legislacao = lp.fk_classe_legislacao_id_classe_legislacao
         ORDER BY l.nome_legislacao, c.nome_classe) x);
    ELSIF n = 2 THEN
      v_id := ist.id(p[2]);
      IF metodo = 'GET' THEN
        SELECT to_jsonb(l) INTO d FROM legislacao l WHERE l.id_legislacao = v_id;
        IF d IS NULL THEN PERFORM ist.erro(404, 'Legislação não encontrada.'); END IF;
        RETURN d || jsonb_build_object(
          'classes', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
            SELECT c.*, (SELECT count(*)::int FROM criterio_regulatorio cr WHERE cr.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao) AS qtd_criterios
              FROM classe_legislacao c JOIN legislacao_classe_possui lp ON lp.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao
             WHERE lp.fk_legislacao_id_legislacao = v_id ORDER BY c.nome_classe) x),
          'orgaos', (SELECT coalesce(jsonb_agg(to_jsonb(o)), '[]') FROM orgao_emissor o WHERE o.fk_legislacao_id_legislacao = v_id));
      ELSIF metodo = 'PUT' THEN
        PERFORM ist.exigir_perfil('GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO');
        IF NOT ist.atualizar('legislacao', 'id_legislacao', v_id, ist.validar_legislacao(corpo)) THEN PERFORM ist.erro(404, 'Legislação não encontrada.'); END IF;
        RETURN jsonb_build_object('mensagem', 'Legislação atualizada.');
      END IF;
    ELSIF n = 3 AND p[3] = 'classes' AND metodo = 'POST' THEN
      PERFORM ist.exigir_perfil('GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO');
      v_id := ist.id(p[2]);
      d := ist.validar(corpo, '[{"c":"nome_classe","t":"texto","max":50,"r":"Nome da classe"},{"c":"descricao","t":"textoOpc","max":5000,"r":"Descrição"}]');
      INSERT INTO classe_legislacao (nome_classe, descricao) VALUES (d ->> 'nome_classe', d ->> 'descricao') RETURNING id_classe_legislacao INTO v_classe;
      INSERT INTO legislacao_classe_possui VALUES (v_id, v_classe);
      PERFORM ist.status(201);
      RETURN jsonb_build_object('id_classe_legislacao', v_classe, 'mensagem', 'Classe cadastrada.');
    END IF;

  ELSIF p[1] = 'criterios' THEN
    IF n = 1 AND metodo = 'GET' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('limite_texto',
                CASE WHEN x.valor_min_permitido IS NULL AND x.valor_max_permitido IS NULL THEN coalesce(nullif(x.texto_detalhado, ''), 'sem limite numérico')
                     ELSE ist.descrever_limite(x.valor_min_permitido, x.valor_max_permitido, x.unidade) END)), '[]') FROM (
        SELECT cr.*, e.codigo_ensaio, e.descricao AS ensaio, un.sigla AS unidade, o.descricao AS origem,
               cl.nome_classe, l.id_legislacao, l.nome_legislacao,
               (SELECT count(*)::int FROM avaliacao_conformidade av WHERE av.fk_criterio_id_criterio = cr.id_criterio) AS qtd_avaliacoes
          FROM criterio_regulatorio cr
          JOIN ensaio e ON e.id_ensaio = cr.fk_ensaio_id_ensaio
          LEFT JOIN unidade_medida un ON un.id_unidade_medida = cr.fk_unidade_medida_id_unidade_medida
          LEFT JOIN origem_amostra o ON o.id_origem = cr.fk_origem_amostra_id_origem
          JOIN classe_legislacao cl ON cl.id_classe_legislacao = cr.fk_classe_legislacao_id_classe_legislacao
          JOIN legislacao_classe_possui lp ON lp.fk_classe_legislacao_id_classe_legislacao = cl.id_classe_legislacao
          JOIN legislacao l ON l.id_legislacao = lp.fk_legislacao_id_legislacao
         WHERE (nullif(q ->> 'legislacao', '') IS NULL OR l.id_legislacao = (q ->> 'legislacao')::int)
           AND (nullif(q ->> 'classe', '') IS NULL OR cl.id_classe_legislacao = (q ->> 'classe')::int)
           AND (nullif(q ->> 'origem', '') IS NULL OR cr.fk_origem_amostra_id_origem = (q ->> 'origem')::int)
           AND (nullif(q ->> 'ensaio', '') IS NULL OR e.id_ensaio = (q ->> 'ensaio')::int)
           AND (nullif(q ->> 'busca', '') IS NULL OR e.descricao ILIKE '%' || (q ->> 'busca') || '%' OR e.codigo_ensaio ILIKE '%' || (q ->> 'busca') || '%')
         ORDER BY l.nome_legislacao, o.descricao NULLS FIRST, e.descricao LIMIT 1000) x);
    ELSIF n = 1 AND metodo = 'POST' THEN
      PERFORM ist.exigir_perfil('GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO');
      v_id := ist.inserir('criterio_regulatorio', 'id_criterio', ist.validar_criterio(corpo));
      PERFORM ist.status(201);
      RETURN jsonb_build_object('id_criterio', v_id, 'mensagem', 'Critério cadastrado.');
    ELSIF n = 2 AND metodo = 'PUT' THEN
      PERFORM ist.exigir_perfil('GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO');
      IF NOT ist.atualizar('criterio_regulatorio', 'id_criterio', ist.id(p[2]), ist.validar_criterio(corpo)) THEN
        PERFORM ist.erro(404, 'Critério não encontrado.');
      END IF;
      RETURN jsonb_build_object('mensagem', 'Critério atualizado. Avaliações já gravadas mantêm os limites usados na época.');
    ELSIF n = 2 AND metodo = 'DELETE' THEN
      PERFORM ist.exigir_perfil('GESTOR_QUALIDADE', 'RESPONSAVEL_TECNICO');
      DELETE FROM criterio_regulatorio WHERE id_criterio = ist.id(p[2]);
      IF NOT FOUND THEN PERFORM ist.erro(404, 'Critério não encontrado.'); END IF;
      RETURN jsonb_build_object('mensagem', 'Critério excluído.');
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ------------------------------------------------------------------
-- Conferência, parecer e emissão de relatórios (UC14–UC17)
-- ------------------------------------------------------------------
CREATE FUNCTION ist.relatorios_consulta(p_id int, q jsonb) RETURNS SETOF jsonb LANGUAGE sql STABLE AS $$
  SELECT to_jsonb(x) FROM (
    SELECT rl.*, a.codigo_interno, a.codigo_externo, a.data_hora_coleta, a.data_hora_recebimento, a.status_amostra,
           pc.id_ponto_coleta, pc.codigo_ponto, pc.nome_ponto, pc.descricao AS descricao_ponto, pc.cidade, pc.uf,
           o.descricao AS origem, m.nome_matriz, c.razao_social, c.cnpj, pr.nome AS profissional, pr.registro_profissional
      FROM relatorio rl
      JOIN amostra a ON a.id_amostra = rl.fk_amostra_id_amostra
      JOIN ponto_coleta pc ON pc.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
      JOIN origem_amostra o ON o.id_origem = a.fk_origem_amostra_id_origem
      JOIN matriz m ON m.id_matriz = o.fk_matriz_id_matriz
      JOIN cliente c ON c.id_cliente = rl.fk_cliente_id_cliente
      LEFT JOIN profissional pr ON pr.id_profissional = rl.fk_profissional_id_profissional
     WHERE (p_id IS NULL OR rl.id_relatorio = p_id)
       AND (nullif(q ->> 'status', '') IS NULL OR rl.status_relatorio = q ->> 'status')
       AND (nullif(q ->> 'busca', '') IS NULL OR rl.numero_relatorio ILIKE '%' || (q ->> 'busca') || '%'
            OR c.razao_social ILIKE '%' || (q ->> 'busca') || '%' OR a.codigo_interno::text ILIKE '%' || (q ->> 'busca') || '%')
     ORDER BY rl.id_relatorio DESC LIMIT 500) x
$$;

CREATE FUNCTION ist.legislacoes_do_relatorio(p_id int) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.ordem), '[]') FROM (
    SELECT c.ordem, l.id_legislacao, l.nome_legislacao, cl.id_classe_legislacao, cl.nome_classe
      FROM contem c JOIN legislacao l ON l.id_legislacao = c.fk_legislacao_id_legislacao
      JOIN classe_legislacao cl ON cl.id_classe_legislacao = c.fk_classe_legislacao_id_classe_legislacao
     WHERE c.fk_relatorio_id_relatorio = p_id) x
$$;

-- Até 3 legislações, sem repetição; cada uma com a classe escolhida.
CREATE FUNCTION ist.validar_selecao(p_sel jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE el jsonb; i int := 0; v jsonb; saida jsonb := '[]'; erros jsonb := '[]';
  spec jsonb := '[{"c":"id_legislacao","t":"int","r":"Legislação"},{"c":"id_classe_legislacao","t":"int","r":"Classe"}]';
BEGIN
  IF p_sel IS NULL OR jsonb_typeof(p_sel) <> 'array' THEN
    PERFORM ist.erro_campo('legislacoes', 'Selecione ao menos uma legislação.');
  END IF;
  FOR el IN SELECT x FROM jsonb_array_elements(p_sel) x LOOP
    v := ist.validar(el, spec, 'legislacoes.' || i || '.', false);
    IF v ? '_erros' THEN erros := erros || (v -> '_erros'); ELSE saida := saida || jsonb_build_array(v); END IF;
    i := i + 1;
  END LOOP;
  IF jsonb_array_length(p_sel) < 1 THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'legislacoes', 'mensagem', 'Selecione ao menos uma legislação.'));
  END IF;
  IF jsonb_array_length(p_sel) > 3 THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'legislacoes', 'mensagem', 'No máximo três legislações por amostra.'));
  END IF;
  IF (SELECT count(DISTINCT x ->> 'id_legislacao') FROM jsonb_array_elements(saida) x) <> jsonb_array_length(saida) THEN
    erros := erros || jsonb_build_array(jsonb_build_object('campo', 'legislacoes', 'mensagem', 'A mesma legislação foi selecionada mais de uma vez.'));
  END IF;
  IF jsonb_array_length(erros) > 0 THEN PERFORM ist.erro(422, 'Dados inválidos.', erros); END IF;
  RETURN saida;
END $$;

CREATE FUNCTION ist.gravar_legislacoes(p_id int, p_legs jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = p_id;
  DELETE FROM contem WHERE fk_relatorio_id_relatorio = p_id;
  INSERT INTO contem (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao, ordem)
  SELECT p_id, (l ->> 'id_legislacao')::int, (l ->> 'id_classe_legislacao')::int, o
    FROM jsonb_array_elements(p_legs) WITH ORDINALITY t(l, o) ORDER BY o;
END $$;

CREATE FUNCTION ist.exigir_editavel(p_id int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  SELECT status_relatorio INTO v_status FROM relatorio WHERE id_relatorio = p_id;
  IF NOT FOUND THEN PERFORM ist.erro(404, 'Relatório não encontrado.'); END IF;
  IF v_status IN ('LIBERADO', 'CANCELADO') THEN
    PERFORM ist.erro(409, 'Relatório ' || lower(v_status) || ' não pode ser alterado.');
  END IF;
END $$;

CREATE FUNCTION ist.rotas_relatorios(metodo text, p text[], corpo jsonb, q jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  n int := cardinality(p); v_id int; d jsonb; legs jsonb; av jsonb; am record; v_numero text; rel record;
  pend int; n_av int; desatual int; pendencias text[] := '{}';
BEGIN
  IF n = 1 AND metodo = 'GET' THEN
    RETURN (SELECT coalesce(jsonb_agg(x), '[]') FROM ist.relatorios_consulta(NULL, q) x);

  ELSIF n = 1 AND metodo = 'POST' THEN
    d := ist.validar(corpo, '[{"c":"fk_amostra_id_amostra","t":"int","r":"Amostra"},{"c":"data_validade_analise","t":"dataOpc","r":"Validade da análise"}]', '', false);
    BEGIN
      legs := ist.validar_selecao(coalesce(corpo, '{}') -> 'legislacoes');
    EXCEPTION WHEN SQLSTATE 'PT422' THEN
      DECLARE v_det text; BEGIN
        GET STACKED DIAGNOSTICS v_det = PG_EXCEPTION_DETAIL;
        PERFORM ist.erro(422, 'Dados inválidos.', coalesce(d -> '_erros', '[]') || v_det::jsonb);
      END;
    END;
    IF d ? '_erros' THEN PERFORM ist.erro(422, 'Dados inválidos.', d -> '_erros'); END IF;
    SELECT a.id_amostra, pc.fk_cliente_id_cliente AS id_cliente,
           (SELECT count(*) FROM relatorio r WHERE r.fk_amostra_id_amostra = a.id_amostra AND r.status_relatorio <> 'CANCELADO')::int AS abertos
      INTO am FROM amostra a JOIN ponto_coleta pc ON pc.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
     WHERE a.id_amostra = (d ->> 'fk_amostra_id_amostra')::int;
    IF NOT FOUND THEN PERFORM ist.erro(404, 'Amostra não encontrada.'); END IF;
    IF am.abertos > 0 THEN PERFORM ist.erro(409, 'A amostra já possui relatório; abra-o na conferência.'); END IF;
    SELECT 'R-' || extract(year FROM current_date)::int || '-' ||
           lpad((coalesce(max(substring(numero_relatorio FROM '\d+$')::int), 0) + 1)::text, 4, '0')
      INTO v_numero FROM relatorio WHERE numero_relatorio LIKE 'R-' || extract(year FROM current_date)::int || '-%';
    INSERT INTO relatorio (numero_relatorio, data_inicio, data_validade_analise, fk_amostra_id_amostra, fk_cliente_id_cliente)
    VALUES (v_numero, current_date, (d ->> 'data_validade_analise')::date, am.id_amostra, am.id_cliente) RETURNING id_relatorio INTO v_id;
    PERFORM ist.gravar_legislacoes(v_id, legs);
    UPDATE amostra SET status_amostra = 'EM_CONFERENCIA' WHERE id_amostra = am.id_amostra AND status_amostra NOT IN ('CONCLUIDA', 'CANCELADA');
    PERFORM ist.status(201);
    RETURN jsonb_build_object('id_relatorio', v_id, 'mensagem', 'Relatório aberto para conferência.');

  ELSIF n = 2 AND metodo = 'GET' THEN
    v_id := ist.id(p[2]);
    SELECT x INTO d FROM ist.relatorios_consulta(v_id, '{}') x;
    IF d IS NULL THEN PERFORM ist.erro(404, 'Relatório não encontrado.'); END IF;
    legs := ist.legislacoes_do_relatorio(v_id);
    av := ist.avaliacoes_gravadas(v_id);
    RETURN d || jsonb_build_object(
      'legislacoes', legs, 'avaliacoes', av,
      'resultados', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT r.id_resultado, r.resultado_original, r.status_resultado, r.limite_quantificacao, r.limite_deteccao,
               r.data_inicio_ensaio, r.data_conclusao_ensaio, e.codigo_ensaio, e.descricao AS ensaio, un.sigla AS unidade, ce.sigla AS celula
          FROM resultado_ensaio r JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
          LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
          LEFT JOIN celula_realizacao ce ON ce.id_celula = r.fk_celula_realizacao_id_celula
         WHERE r.fk_amostra_id_amostra = (d ->> 'fk_amostra_id_amostra')::int ORDER BY e.descricao) x),
      'parecer_sugerido', CASE WHEN jsonb_array_length(av) > 0 THEN ist.gerar_parecer(av, jsonb_array_length(legs)) END);

  ELSIF n = 3 THEN
    v_id := ist.id(p[2]);
    IF p[3] = 'legislacoes' AND metodo = 'PUT' THEN
      legs := ist.validar_selecao(coalesce(corpo, '{}') -> 'legislacoes');
      PERFORM ist.exigir_editavel(v_id);
      PERFORM ist.gravar_legislacoes(v_id, legs);
      UPDATE relatorio SET status_relatorio = 'EM_ELABORACAO' WHERE id_relatorio = v_id;
      RETURN jsonb_build_object('mensagem', 'Legislações atualizadas. Execute a avaliação novamente.');

    ELSIF p[3] = 'avaliar' AND metodo = 'POST' THEN
      PERFORM ist.exigir_editavel(v_id);
      RETURN ist.avaliar_relatorio(v_id, true, false) || jsonb_build_object('mensagem', 'Avaliação concluída.');

    ELSIF p[3] = 'parecer' AND metodo = 'PUT' THEN
      d := ist.validar(corpo, '[
        {"c":"conclusao_geral","t":"texto","max":10000,"r":"Conclusão"},
        {"c":"diagnostico","t":"textoOpc","max":10000,"r":"Diagnóstico"},
        {"c":"data_validade_analise","t":"dataOpc","r":"Validade da análise"}]');
      PERFORM ist.exigir_editavel(v_id);
      UPDATE relatorio SET conclusao_geral = d ->> 'conclusao_geral', diagnostico = d ->> 'diagnostico',
             data_validade_analise = coalesce((d ->> 'data_validade_analise')::date, data_validade_analise)
       WHERE id_relatorio = v_id;
      RETURN jsonb_build_object('mensagem', 'Parecer salvo.');

    ELSIF p[3] = 'aprovar' AND metodo = 'POST' THEN
      PERFORM ist.exigir_perfil('RESPONSAVEL_TECNICO');
      PERFORM ist.exigir_editavel(v_id);
      SELECT * INTO rel FROM relatorio WHERE id_relatorio = v_id FOR UPDATE;
      SELECT count(*) INTO pend FROM resultado_ensaio WHERE fk_amostra_id_amostra = rel.fk_amostra_id_amostra AND status_resultado <> 'VALIDADO';
      IF pend > 0 THEN pendencias := pendencias || (pend || ' resultado(s) ainda não validado(s)'); END IF;
      SELECT count(*) INTO n_av FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = v_id;
      IF n_av = 0 THEN pendencias := pendencias || 'a avaliação de conformidade não foi executada'::text; END IF;
      IF coalesce(rel.conclusao_geral, '') = '' THEN pendencias := pendencias || 'a conclusão (parecer) não foi salva'::text; END IF;
      -- a avaliação precisa refletir os resultados atuais
      SELECT count(*) INTO desatual FROM resultado_ensaio r
       WHERE r.fk_amostra_id_amostra = rel.fk_amostra_id_amostra
         AND NOT EXISTS (SELECT 1 FROM avaliacao_conformidade av WHERE av.fk_resultado_id_resultado = r.id_resultado AND av.fk_relatorio_id_relatorio = v_id);
      IF n_av > 0 AND desatual > 0 THEN pendencias := pendencias || 'há resultados lançados após a última avaliação (avalie novamente)'::text; END IF;
      IF cardinality(pendencias) > 0 THEN
        PERFORM ist.erro(422, 'Não é possível aprovar: ' || array_to_string(pendencias, '; ') || '.', to_jsonb(pendencias));
      END IF;
      UPDATE relatorio SET status_relatorio = 'LIBERADO', status_aprovacao = 'APROVADO', data_conferencia = current_date,
             data_conclusao = current_date, data_emissao = current_date, fk_profissional_id_profissional = ist.id_profissional()
       WHERE id_relatorio = v_id;
      UPDATE amostra SET status_amostra = 'CONCLUIDA' WHERE id_amostra = rel.fk_amostra_id_amostra;
      RETURN jsonb_build_object('mensagem', 'Relatório aprovado e liberado.');

    ELSIF p[3] = 'devolver' AND metodo = 'POST' THEN
      PERFORM ist.exigir_perfil('RESPONSAVEL_TECNICO');
      d := ist.validar(corpo, '[{"c":"motivo","t":"texto","max":2000,"r":"Motivo"}]');
      PERFORM ist.exigir_editavel(v_id);
      UPDATE relatorio SET status_aprovacao = 'REPROVADO', status_relatorio = 'EM_ELABORACAO',
             diagnostico = concat_ws(E'\n', diagnostico, '[Pendência ' || to_char(current_date, 'YYYY-MM-DD') || '] ' || (d ->> 'motivo'))
       WHERE id_relatorio = v_id;
      RETURN jsonb_build_object('mensagem', 'Relatório devolvido para ajuste.');
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ------------------------------------------------------------------
-- Análise histórica (UC18), alertas (UC19) e painel inicial
-- ------------------------------------------------------------------
CREATE FUNCTION ist.filtros_historico(src jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE f jsonb;
BEGIN
  f := ist.validar(src, '[
    {"c":"ponto","t":"int","r":"Ponto de coleta"},
    {"c":"ensaio","t":"int","r":"Ensaio"},
    {"c":"classe","t":"intOpc","r":"Classe"},
    {"c":"de","t":"dataOpc","r":"Data inicial"},
    {"c":"ate","t":"dataOpc","r":"Data final"}]');
  IF f ->> 'ate' < f ->> 'de' THEN PERFORM ist.erro(422, 'A data final não pode ser anterior à inicial.'); END IF;
  RETURN f;
END $$;

CREATE FUNCTION ist.rotas_historico(metodo text, p text[], corpo jsonb, q jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE n int := cardinality(p); f jsonb; v_ponto int; d jsonb; v_gravados int;
BEGIN
  IF p[1] = 'historico' AND n = 1 AND metodo = 'GET' THEN
    f := ist.filtros_historico(q);
    RETURN ist.avaliar_historico((f ->> 'ponto')::int, (f ->> 'ensaio')::int, (f ->> 'classe')::int, (f ->> 'de')::date, (f ->> 'ate')::date);

  ELSIF p[1] = 'historico' AND n = 2 AND p[2] = 'ensaios' AND metodo = 'GET' THEN
    v_ponto := (ist.validar(q, '[{"c":"ponto","t":"int","r":"Ponto"}]') ->> 'ponto')::int;
    RETURN jsonb_build_object(
      'ensaios', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT e.id_ensaio, e.codigo_ensaio, e.descricao, un.sigla AS unidade, count(*)::int AS qtd,
               min(a.data_hora_coleta) AS primeira, max(a.data_hora_coleta) AS ultima
          FROM resultado_ensaio r JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
          JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
          LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
         WHERE a.fk_ponto_coleta_id_ponto_coleta = v_ponto
         GROUP BY e.id_ensaio, e.codigo_ensaio, e.descricao, un.sigla ORDER BY qtd DESC, e.descricao) x),
      -- legislação/classe mais usada nos relatórios deste ponto (sugestão inicial do seletor)
      'classe_sugerida', (SELECT c.fk_classe_legislacao_id_classe_legislacao
          FROM contem c JOIN relatorio rl ON rl.id_relatorio = c.fk_relatorio_id_relatorio
          JOIN amostra a ON a.id_amostra = rl.fk_amostra_id_amostra
         WHERE a.fk_ponto_coleta_id_ponto_coleta = v_ponto AND c.ordem = 1
         GROUP BY 1 ORDER BY count(*) DESC LIMIT 1));

  ELSIF p[1] = 'historico' AND n = 2 AND p[2] = 'alertas' AND metodo = 'POST' THEN
    f := ist.filtros_historico(corpo);
    d := ist.registrar_alertas((f ->> 'ponto')::int, (f ->> 'ensaio')::int, (f ->> 'classe')::int, (f ->> 'de')::date, (f ->> 'ate')::date);
    v_gravados := jsonb_array_length(d -> 'alertas_gravados');
    PERFORM ist.status(CASE WHEN v_gravados > 0 THEN 201 ELSE 200 END);
    RETURN d || jsonb_build_object('mensagem', CASE WHEN v_gravados > 0 THEN v_gravados || ' alerta(s) registrado(s).'
                                                    ELSE 'Nenhum padrão histórico relevante: nenhum alerta registrado.' END);

  ELSIF p[1] = 'alertas' AND n = 1 AND metodo = 'GET' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
      SELECT al.*, r.resultado_original, e.id_ensaio, e.descricao AS ensaio, un.sigla AS unidade, a.id_amostra, a.codigo_interno,
             a.data_hora_coleta, pc.id_ponto_coleta, pc.codigo_ponto, pc.nome_ponto, c.razao_social
        FROM alerta_desvio al
        JOIN resultado_ensaio r ON r.id_resultado = al.fk_resultado_id_resultado
        JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio
        LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
        JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
        JOIN ponto_coleta pc ON pc.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
        JOIN cliente c ON c.id_cliente = pc.fk_cliente_id_cliente
       WHERE (nullif(q ->> 'status', '') IS NULL OR al.status_alerta = q ->> 'status')
       ORDER BY CASE al.severidade WHEN 'ALTA' THEN 1 WHEN 'MEDIA' THEN 2 ELSE 3 END, al.data_geracao DESC) x);

  ELSIF p[1] = 'alertas' AND n = 2 AND metodo = 'PATCH' THEN
    d := ist.validar(corpo, '[{"c":"status_alerta","t":"enum","valores":["ABERTO","CIENTE","ENCERRADO"]}]');
    UPDATE alerta_desvio SET status_alerta = d ->> 'status_alerta' WHERE id_alerta = ist.id(p[2]);
    IF NOT FOUND THEN PERFORM ist.erro(404, 'Alerta não encontrado.'); END IF;
    RETURN jsonb_build_object('mensagem', 'Alerta atualizado.');

  ELSIF p[1] = 'painel' AND n = 1 AND metodo = 'GET' THEN
    RETURN jsonb_build_object(
      'contagens', jsonb_build_object(
        'em_conferencia', (SELECT count(*)::int FROM amostra WHERE status_amostra = 'EM_CONFERENCIA'),
        'em_andamento', (SELECT count(*)::int FROM amostra WHERE status_amostra IN ('COLETADA', 'RECEBIDA', 'LIBERADA', 'EM_ENSAIO')),
        'resultados_a_validar', (SELECT count(*)::int FROM resultado_ensaio WHERE status_resultado = 'LANCADO'),
        'relatorios_liberados', (SELECT count(*)::int FROM relatorio WHERE status_relatorio = 'LIBERADO'),
        'alertas_abertos', (SELECT count(*)::int FROM alerta_desvio WHERE status_alerta = 'ABERTO'),
        'clientes', (SELECT count(*)::int FROM cliente),
        'criterios', (SELECT count(*)::int FROM criterio_regulatorio)),
      'fila_conferencia', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT a.id_amostra, a.codigo_interno, a.data_hora_coleta, a.status_amostra, pc.nome_ponto, c.razao_social,
               (SELECT max(id_relatorio) FROM relatorio rl WHERE rl.fk_amostra_id_amostra = a.id_amostra AND rl.status_relatorio <> 'CANCELADO') AS id_relatorio,
               (SELECT count(*)::int FROM resultado_ensaio r WHERE r.fk_amostra_id_amostra = a.id_amostra AND r.status_resultado <> 'VALIDADO') AS pendentes
          FROM amostra a JOIN ponto_coleta pc ON pc.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
          JOIN cliente c ON c.id_cliente = pc.fk_cliente_id_cliente
         WHERE a.status_amostra = 'EM_CONFERENCIA' ORDER BY a.data_hora_coleta) x),
      'nao_conformidades', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT av.situacao, e.descricao AS ensaio, res.resultado_original, un.sigla AS unidade, l.nome_legislacao,
               rl.id_relatorio, rl.numero_relatorio, a.codigo_interno, a.data_hora_coleta, pc.nome_ponto
          FROM avaliacao_conformidade av
          JOIN relatorio rl ON rl.id_relatorio = av.fk_relatorio_id_relatorio
          JOIN resultado_ensaio res ON res.id_resultado = av.fk_resultado_id_resultado
          JOIN ensaio e ON e.id_ensaio = res.fk_ensaio_id_ensaio
          LEFT JOIN unidade_medida un ON un.id_unidade_medida = e.fk_unidade_medida_id_unidade_medida
          JOIN legislacao l ON l.id_legislacao = av.fk_legislacao_id_legislacao
          JOIN amostra a ON a.id_amostra = rl.fk_amostra_id_amostra
          JOIN ponto_coleta pc ON pc.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta
         WHERE av.situacao = 'NAO_ATENDE' ORDER BY a.data_hora_coleta DESC LIMIT 8) x));
  END IF;
  RETURN NULL;
END $$;

-- ------------------------------------------------------------------
-- Roteador interno
-- ------------------------------------------------------------------
CREATE FUNCTION ist.rotear(metodo text, rota text, corpo jsonb, q jsonb, eu jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE p text[] := string_to_array(btrim(rota, '/'), '/'); r jsonb;
BEGIN
  IF p IS NULL OR cardinality(p) = 0 THEN PERFORM ist.erro(404, 'Rota da API não encontrada.'); END IF;
  r := CASE
    WHEN p[1] = 'sessao' AND cardinality(p) = 1 AND metodo = 'GET' THEN jsonb_build_object('profissional', eu)
    WHEN p[1] IN ('clientes', 'pontos', 'ensaios', 'unidades', 'celulas', 'profissionais', 'origens') THEN ist.rotas_cadastros(metodo, p, corpo, q)
    WHEN p[1] = 'propostas' THEN ist.rotas_propostas(metodo, p, corpo, q)
    WHEN p[1] IN ('amostras', 'resultados') THEN ist.rotas_amostras(metodo, p, corpo, q)
    WHEN p[1] IN ('legislacoes', 'criterios') THEN ist.rotas_legislacoes(metodo, p, corpo, q)
    WHEN p[1] = 'relatorios' THEN ist.rotas_relatorios(metodo, p, corpo, q)
    WHEN p[1] IN ('historico', 'alertas', 'painel') THEN ist.rotas_historico(metodo, p, corpo, q)
  END;
  IF r IS NULL THEN PERFORM ist.erro(404, 'Rota da API não encontrada.'); END IF;
  RETURN r;
END $$;

-- ------------------------------------------------------------------
-- Função pública chamada pelo front:  POST /rest/v1/rpc/ist_api
--   {"metodo": "GET", "rota": "/clientes", "corpo": {...}, "consulta": {"busca": "..."}}
-- Resposta: {"status": 200, "corpo": <JSON da rota>}
-- O usuário vem do JWT do Supabase Auth (request.jwt.claims → e-mail), ligado ao
-- profissional ativo com o mesmo e-mail. Cada chamada é uma transação: se der erro,
-- nada é gravado.
-- ------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.ist_api(text, text, jsonb, jsonb);
CREATE FUNCTION public.ist_api(metodo text, rota text, corpo jsonb DEFAULT '{}', consulta jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_claims jsonb; v_email text; eu jsonb; resp jsonb;
  v_estado text; v_restricao text; v_coluna text; v_msg text; v_det text;
BEGIN
  PERFORM set_config('ist.status', '200', true);
  v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_email := lower(v_claims ->> 'email');
  IF v_email IS NULL OR v_email = '' THEN
    PERFORM ist.erro(401, 'Sessão expirada ou inválida. Entre novamente.');
  END IF;
  SELECT to_jsonb(x) INTO eu FROM (
    SELECT id_profissional, nome, email, funcao, perfil_acesso FROM profissional WHERE lower(email) = v_email AND ativo) x;
  IF eu IS NULL THEN
    PERFORM ist.erro(403, 'Seu usuário não está vinculado a um profissional ativo. Peça ao responsável pelo sistema para liberar o acesso.');
  END IF;
  PERFORM set_config('ist.id_profissional', eu ->> 'id_profissional', true);
  PERFORM set_config('ist.perfil', eu ->> 'perfil_acesso', true);

  BEGIN
    resp := ist.rotear(upper(coalesce(metodo, 'GET')), coalesce(rota, ''), coalesce(corpo, '{}'), coalesce(consulta, '{}'), eu);
  EXCEPTION WHEN integrity_constraint_violation OR data_exception THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_restricao = CONSTRAINT_NAME, v_coluna = COLUMN_NAME,
                            v_msg = MESSAGE_TEXT, v_det = PG_EXCEPTION_DETAIL;
    PERFORM ist.traduzir_erro(v_estado, v_restricao, v_coluna, v_msg, v_det);
  END;
  RETURN jsonb_build_object('status', coalesce(nullif(current_setting('ist.status', true), '')::int, 200), 'corpo', resp);
END $$;

-- ------------------------------------------------------------------
-- Permissões: só usuários logados chamam a API; o resto fica fechado.
-- ------------------------------------------------------------------
REVOKE ALL ON SCHEMA ist FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ist FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA ist FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ist_api(text, text, jsonb, jsonb) FROM PUBLIC;
DO $$
DECLARE papel text;
BEGIN
  FOREACH papel IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA ist FROM %I', papel);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ist FROM %I', papel);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA ist FROM %I', papel);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.ist_api(text, text, jsonb, jsonb) FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ist_api(text, text, jsonb, jsonb) TO authenticated';
  END IF;
END $$;

-- Avisa o PostgREST (Supabase) para recarregar a lista de funções.
NOTIFY pgrst, 'reload schema';
