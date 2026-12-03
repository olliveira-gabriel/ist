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
