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
