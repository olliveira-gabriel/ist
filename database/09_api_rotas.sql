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
