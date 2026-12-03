# Dicionário de dados (banco implementado)

Gerado por `scripts/gerar-dicionario.js` a partir do `information_schema` do banco criado pelos scripts `database/01–03`. 
Coluna **Origem**: "Lógico" = consta no modelo lógico (Modelos/modelo.logico.brm3); "E1…E8" = extensão justificada em [decisoes-do-modelo.md](decisoes-do-modelo.md). 
Tipos não visíveis no diagrama seguem o Dicionário de Dados da equipe. Restrições CHECK estão em `database/01_schema.sql` e `02_extensoes.sql`. 
`*` = chave composta (várias colunas). Regra de exclusão omitida = NO ACTION (impede excluir registro referenciado).

## CLIENTE

Clientes/organizações atendidas. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_cliente | INTEGER | não | PK |  | Identificador do cliente. | Lógico |
| razao_social | VARCHAR(150) | não |  |  | Razão social ou nome empresarial. | Lógico |
| cnpj | VARCHAR(20) | sim | UQ |  | CNPJ (com pontuação). Único. | Lógico |
| email | VARCHAR(150) | sim |  |  | E-mail de contato (formato validado). | Lógico |
| telefone | VARCHAR(20) | sim |  |  | Telefone de contato. | Lógico |

## MATRIZ

Matriz analítica (ex.: Água - BNU, Efluente). 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_matriz | INTEGER | não | PK |  | Identificador. | Lógico |
| nome_matriz | VARCHAR(20) | não | UQ |  | Nome da matriz. Único. | Lógico |

## ORIGEM_AMOSTRA

Origem da amostra dentro da matriz (ex.: Água Tratada). Define quais critérios se aplicam. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_origem | INTEGER | não | PK |  | Identificador. | Lógico |
| descricao | TEXT | não | UQ* |  | Descrição da origem. | Lógico |
| fk_matriz_id_matriz | INTEGER | não | UQ*, FK | matriz.id_matriz | Matriz a que a origem pertence. | Lógico |

## PONTO_COLETA

Locais de coleta de cada cliente. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_ponto_coleta | INTEGER | não | PK |  | Identificador. | Lógico |
| codigo_ponto | VARCHAR(30) | não | UQ* |  | Código do ponto (único por cliente). | Lógico |
| nome_ponto | VARCHAR(100) | não |  |  | Nome do ponto. | Lógico |
| descricao | VARCHAR(150) | sim |  |  | Descrição do local. | Lógico |
| latitude | DECIMAL(10,6) | sim |  |  | Latitude em graus decimais (-90 a 90). | Lógico |
| longitude | DECIMAL(10,6) | sim |  |  | Longitude em graus decimais (-180 a 180). | Lógico |
| ativo | BOOLEAN | não |  |  | Ponto ativo. | Lógico |
| bairro | VARCHAR(100) | sim |  |  | Bairro. | Lógico |
| cidade | VARCHAR(100) | sim |  |  | Cidade. | Lógico |
| uf | VARCHAR(20) | sim |  |  | Unidade federativa. | Lógico |
| fk_cliente_id_cliente | INTEGER | não | UQ*, FK | cliente.id_cliente (CASCADE) | Cliente dono do ponto (ON DELETE CASCADE, conforme o modelo lógico). | Lógico |

## AMOSTRA

Amostra coletada, com condições de coleta, transporte e recebimento. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_amostra | INTEGER | não | PK |  | Identificador. | Lógico |
| codigo_interno | INTEGER | não | UQ |  | Código interno de rastreabilidade. Único. | Lógico |
| codigo_externo | VARCHAR(30) | sim |  |  | Código informado pelo cliente. | Lógico |
| data_hora_coleta | TIMESTAMP | não |  |  | Data e hora da coleta. | Lógico |
| data_hora_recebimento | TIMESTAMP | sim |  |  | Data e hora do recebimento (≥ coleta). | Lógico |
| temperatura_ambiente | DECIMAL(15,6) | sim |  |  | Temperatura ambiente (°C). | Lógico |
| temperatura_transporte | DECIMAL(15,6) | sim |  |  | Temperatura de transporte (°C). | Lógico |
| condicao_climatica | TEXT | sim |  |  | Condições climáticas na coleta. | Lógico |
| status_amostra | VARCHAR(20) | não |  |  | COLETADA, RECEBIDA, LIBERADA, EM_ENSAIO, EM_CONFERENCIA, CONCLUIDA, PENDENTE, CANCELADA. | Lógico |
| observacao | TEXT | sim |  |  | Observações (integridade, conservação). | Lógico |
| fk_ponto_coleta_id_ponto_coleta | INTEGER | não | FK | ponto_coleta.id_ponto_coleta | Ponto onde foi coletada. | Lógico |
| fk_origem_amostra_id_origem | INTEGER | não | FK | origem_amostra.id_origem | Origem da amostra (e, por ela, a matriz). | Lógico |

## PROPOSTA_COMERCIAL

Propostas comerciais por cliente. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_proposta | INTEGER | não | PK |  | Identificador. | Lógico |
| numero_proposta | VARCHAR(20) | não | UQ |  | Número da proposta. Único. | Lógico |
| data_inicio | DATE | não |  |  | Início da proposta. | Lógico |
| data_fim | DATE | sim |  |  | Fim/validade (≥ início). | Lógico |
| status_proposta | VARCHAR(30) | não |  |  | EM_ELABORACAO, ENVIADA, APROVADA, RECUSADA, ENCERRADA. | Lógico |
| observacoes | TEXT | sim |  |  | Finalidade, legislações aplicáveis e condições. | Lógico |
| fk_cliente_id_cliente | INTEGER | não | FK | cliente.id_cliente | Cliente. | Lógico |

## ITEM_PROPOSTA

Ensaios contratados em cada proposta. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_item_proposta | INTEGER | não | PK |  | Identificador. | Lógico |
| quantidade_prevista | INTEGER | não |  |  | Quantidade prevista (> 0). | Lógico |
| frequencia | VARCHAR(50) | sim |  |  | Frequência de atendimento. | Lógico |
| prazo_previsto | VARCHAR(50) | sim |  |  | Prazo previsto (texto, como no modelo lógico). | Lógico |
| observacao | TEXT | sim |  |  | Observações. | Lógico |
| status_item | VARCHAR(30) | não |  |  | PREVISTO, EM_EXECUCAO, CONCLUIDO, CANCELADO. | Lógico |
| fk_proposta_comercial_id_proposta | INTEGER | não | FK | proposta_comercial.id_proposta (CASCADE) | Proposta (ON DELETE CASCADE). | Lógico |
| fk_ensaio_id_ensaio | INTEGER | não | FK | ensaio.id_ensaio | Ensaio contratado. | Lógico |

## ENSAIO

Catálogo de ensaios (códigos do UltraLIMS). 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_ensaio | INTEGER | não | PK |  | Identificador. | Lógico |
| codigo_ensaio | VARCHAR(20) | não | UQ |  | Código do ensaio no UltraLIMS. Único. | Lógico |
| descricao | VARCHAR(150) | não |  |  | Descrição. | Lógico |
| tipo_ensaio | VARCHAR(50) | sim |  |  | Tipo/célula usual. | Lógico |
| ativo | BOOLEAN | não |  |  | Ensaio ativo. | Lógico |
| fk_unidade_medida_id_unidade_medida | INTEGER | sim | FK | unidade_medida.id_unidade_medida | Unidade de trabalho em que os resultados são expressos. | Lógico |

## UNIDADE_MEDIDA

Unidades de medida. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_unidade_medida | INTEGER | não | PK |  | Identificador. | Lógico |
| sigla | VARCHAR(20) | não | UQ |  | Sigla. Única. | Lógico |
| nome | VARCHAR(80) | sim |  |  | Nome por extenso. | Lógico |
| ativo | BOOLEAN | não |  |  | Unidade ativa. | Lógico |

## CELULA_REALIZACAO

Células/setores que executam ensaios. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_celula | INTEGER | não | PK |  | Identificador. | Lógico |
| sigla | VARCHAR(20) | não | UQ |  | Sigla (FQ, ION, ME, MIC, TOX, AM). Única. | Lógico |
| descricao | VARCHAR(100) | sim |  |  | Descrição. | Lógico |
| ativo | BOOLEAN | não |  |  | Célula ativa. | Lógico |

## PROFISSIONAL

Profissionais e perfil de acesso. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_profissional | INTEGER | não | PK |  | Identificador. | Lógico |
| nome | VARCHAR(150) | não |  |  | Nome. | Lógico |
| matricula | VARCHAR(30) | sim | UQ |  | Matrícula. Única. | Lógico |
| registro_profissional | VARCHAR(50) | sim |  |  | Registro em conselho. | Lógico |
| funcao | VARCHAR(80) | sim |  |  | Função. | Lógico |
| email | VARCHAR(150) | sim |  |  | E-mail. | Lógico |
| perfil_acesso | VARCHAR(50) | não |  |  | ATENDIMENTO, RECEPCAO, ANALISTA, RESPONSAVEL_TECNICO, GESTOR_QUALIDADE. | Lógico |
| ativo | BOOLEAN | não |  |  | Profissional ativo. | Lógico |
| senha_hash | VARCHAR(255) | sim |  |  | Hash scrypt da senha de acesso (com sal). A senha nunca é gravada. | E8 |

## RESULTADO_ENSAIO

Resultado de um ensaio em uma amostra. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_resultado | INTEGER | não | PK |  | Identificador. | Lógico |
| resultado_original | TEXT | não |  |  | Texto como registrado (ex.: "7,91", "<5,00", "Ausente"). | Lógico |
| operador_resultado | VARCHAR(20) | sim |  |  | Operador interpretado: =, <, >, <=, >= ("<" = abaixo do LQ); nulo para resultado qualitativo. | Lógico |
| valor_numerico | DECIMAL(15,6) | sim |  |  | Valor numérico interpretado (para "<LQ", o próprio LQ). | Lógico |
| limite_quantificacao | DECIMAL(15,6) | sim |  |  | LQ do método. | Lógico |
| limite_deteccao | DECIMAL(15,6) | sim |  |  | LD do método (≤ LQ). | Lógico |
| lote | VARCHAR(20) | sim |  |  | Lote analítico. | Lógico |
| data_inicio_ensaio | DATE | sim |  |  | Início do ensaio (data de referência da vigência). | Lógico |
| data_conclusao_ensaio | DATE | sim |  |  | Conclusão do ensaio. | Lógico |
| status_resultado | VARCHAR(20) | não |  |  | LANCADO, VALIDADO, REPROVADO. | Lógico |
| fk_ensaio_id_ensaio | INTEGER | não | FK | ensaio.id_ensaio | Ensaio. | Lógico |
| fk_amostra_id_amostra | INTEGER | não | FK | amostra.id_amostra | Amostra. | Lógico |
| fk_celula_realizacao_id_celula | INTEGER | sim | FK | celula_realizacao.id_celula | Célula que executou. | Lógico |
| fk_profissional_id_profissional | INTEGER | sim | FK | profissional.id_profissional | Analista. | Lógico |

## RELATORIO

Relatório de ensaio da amostra (conferência, parecer e liberação). 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_relatorio | INTEGER | não | PK |  | Identificador. | Lógico |
| numero_relatorio | VARCHAR(20) | não | UQ |  | Número (R-AAAA-NNNN). Único. | Lógico |
| data_inicio | DATE | sim |  |  | Abertura. | Lógico |
| data_conclusao | DATE | sim |  |  | Conclusão. | Lógico |
| data_validade_analise | DATE | sim |  |  | Validade da análise. | Lógico |
| data_conferencia | DATE | sim |  |  | Data da conferência/aprovação. | Lógico |
| data_emissao | DATE | sim |  |  | Data de emissão. | Lógico |
| conclusao_geral | TEXT | sim |  |  | Conclusão (parecer) da amostra. | Lógico |
| diagnostico | TEXT | sim |  |  | Diagnóstico/recomendações e pendências. | Lógico |
| status_aprovacao | VARCHAR(20) | não |  |  | PENDENTE, APROVADO, REPROVADO. | Lógico |
| status_relatorio | VARCHAR(20) | não |  |  | EM_ELABORACAO, CONFERIDO, LIBERADO, CANCELADO. | Lógico |
| fk_amostra_id_amostra | INTEGER | não | FK | amostra.id_amostra | Amostra. | Lógico |
| fk_cliente_id_cliente | INTEGER | não | FK | cliente.id_cliente | Cliente destinatário ("Cliente Resultado" do UltraLIMS). | Lógico |
| fk_profissional_id_profissional | INTEGER | sim | FK | profissional.id_profissional | Responsável técnico que aprovou. | Lógico |

## LEGISLACAO

Normas e legislações. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_legislacao | INTEGER | não | PK |  | Identificador. | Lógico |
| nome_legislacao | VARCHAR(150) | não | UQ |  | Nome. Único. | Lógico |
| numero_legislacao | VARCHAR(50) | sim |  |  | Número. | Lógico |
| descricao | TEXT | sim |  |  | Descrição/observações. | Lógico |
| data_inicio_vigencia | DATE | sim |  |  | Início da vigência (nulo = não informado). | Lógico |
| data_fim_vigencia | DATE | sim |  |  | Fim da vigência (nulo = vigente). | Lógico |

## ORGAO_EMISSOR

Órgão emissor (FK em ORGAO_EMISSOR, como no modelo lógico). 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_orgao | INTEGER | não | PK |  | Identificador. | Lógico |
| sigla | VARCHAR(10) | não |  |  | Sigla. | Lógico |
| nome | VARCHAR(100) | não |  |  | Nome. | Lógico |
| fk_legislacao_id_legislacao | INTEGER | não | FK | legislacao.id_legislacao (RESTRICT) | Legislação emitida (ON DELETE RESTRICT). | Lógico |

## CLASSE_LEGISLACAO

Classes de enquadramento de cada legislação. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_classe_legislacao | INTEGER | não | PK |  | Identificador. | Lógico |
| nome_classe | VARCHAR(50) | não |  |  | Nome da classe. | Lógico |
| descricao | TEXT | sim |  |  | Descrição. | Lógico |

## LEGISLACAO_CLASSE_POSSUI

Associação legislação × classe. E4: cada classe pertence a uma única legislação. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| fk_legislacao_id_legislacao | INTEGER | não | PK*, FK | legislacao.id_legislacao (CASCADE) | Legislação. | Lógico |
| fk_classe_legislacao_id_classe_legislacao | INTEGER | não | PK*, FK, UQ | classe_legislacao.id_classe_legislacao (CASCADE) | Classe (única nesta tabela). | Lógico |

## CRITERIO_REGULATORIO

Limite de um ensaio numa classe (e origem) de legislação. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_criterio | INTEGER | não | PK |  | Identificador. | Lógico |
| valor_min_permitido | DECIMAL(15,6) | sim |  |  | Mínimo permitido (nulo = sem mínimo). | Lógico |
| valor_max_permitido | DECIMAL(15,6) | sim |  |  | Máximo permitido (nulo = sem máximo). | Lógico |
| valor_min_alarme | DECIMAL(15,6) | sim |  |  | Mínimo de alarme (opcional). | Lógico |
| valor_max_alarme | DECIMAL(15,6) | sim |  |  | Máximo de alarme (opcional). | Lógico |
| texto_detalhado | TEXT | sim |  |  | Fonte do limite / texto do critério condicional. | Lógico |
| parecer_favoravel | TEXT | sim |  |  | Texto opcional para o parecer quando atende. | Lógico |
| parecer_desfavoravel | TEXT | sim |  |  | Texto opcional para o parecer quando não atende. | Lógico |
| fk_classe_legislacao_id_classe_legislacao | INTEGER | não | FK, UQ* | classe_legislacao.id_classe_legislacao | Classe da legislação. | Lógico |
| fk_ensaio_id_ensaio | INTEGER | não | FK, UQ* | ensaio.id_ensaio | Ensaio a que o limite se aplica. | E1 |
| fk_unidade_medida_id_unidade_medida | INTEGER | sim | FK | unidade_medida.id_unidade_medida | Unidade do limite. | E2 |
| fk_origem_amostra_id_origem | INTEGER | sim | FK, UQ* | origem_amostra.id_origem | Origem da amostra (nulo = qualquer origem). | E3 |

## CONTEM

Legislações escolhidas para o relatório. 

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| fk_relatorio_id_relatorio | INTEGER | não | PK*, FK, UQ* | relatorio.id_relatorio (CASCADE) | Relatório (ON DELETE CASCADE). | Lógico |
| fk_legislacao_id_legislacao | INTEGER | não | PK*, FK, FK* | legislacao.id_legislacao<br>legislacao_classe_possui.fk_legislacao_id_legislacao* | Legislação. | Lógico |
| fk_classe_legislacao_id_classe_legislacao | INTEGER | não | FK, FK* | classe_legislacao.id_classe_legislacao<br>legislacao_classe_possui.fk_classe_legislacao_id_classe_legislacao* | Classe escolhida (deve pertencer à legislação). | E5 |
| ordem | SMALLINT | não | UQ* |  | Ordem 1ª, 2ª ou 3ª (máximo 3 por relatório). | E5 |

## AVALIACAO_CONFORMIDADE

E6 — Resultado da comparação automática, rastreável ao critério usado. **(Extensão E6)**

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_avaliacao | INTEGER | não | PK |  | Identificador. | E6 |
| fk_relatorio_id_relatorio | INTEGER | não | UQ*, FK* | contem.fk_relatorio_id_relatorio* (CASCADE) | Relatório (com fk_legislacao, referencia CONTEM). | E6 |
| fk_legislacao_id_legislacao | INTEGER | não | UQ*, FK* | contem.fk_legislacao_id_legislacao* (CASCADE) | Legislação comparada. | E6 |
| fk_resultado_id_resultado | INTEGER | não | UQ*, FK | resultado_ensaio.id_resultado (CASCADE) | Resultado avaliado. | E6 |
| fk_criterio_id_criterio | INTEGER | sim | FK | criterio_regulatorio.id_criterio | Critério aplicado (nulo quando NAO_AVALIADO). | E6 |
| situacao | VARCHAR(20) | não |  |  | ATENDE, NAO_ATENDE, INCONCLUSIVO, NAO_AVALIADO. | E6 |
| em_alarme | BOOLEAN | não |  |  | Atende, mas fora da faixa de alarme. | E6 |
| valor_comparado | DECIMAL(15,6) | sim |  |  | Valor efetivamente comparado (após conversão de unidade). | E6 |
| limite_min_aplicado | DECIMAL(15,6) | sim |  |  | Retrato do mínimo usado. | E6 |
| limite_max_aplicado | DECIMAL(15,6) | sim |  |  | Retrato do máximo usado. | E6 |
| unidade_aplicada | VARCHAR(20) | sim |  |  | Unidade do limite usado. | E6 |
| justificativa | TEXT | não |  |  | Explicação legível da classificação. | E6 |
| data_avaliacao | TIMESTAMP | não |  |  | Momento da avaliação. | E6 |

## ALERTA_DESVIO

E7 — Alerta de padrão histórico vinculado ao resultado mais recente da série. **(Extensão E7)**

| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |
|---|---|---|---|---|---|---|
| id_alerta | INTEGER | não | PK |  | Identificador. | E7 |
| fk_resultado_id_resultado | INTEGER | não | UQ*, FK | resultado_ensaio.id_resultado (CASCADE) | Resultado atual (dele se obtêm amostra, ponto e ensaio). | E7 |
| tipo_alerta | VARCHAR(20) | não | UQ* |  | TENDENCIA, RECORRENCIA, DESVIO, MUDANCA_RELEVANTE. | E7 |
| severidade | VARCHAR(10) | não |  |  | BAIXA, MEDIA, ALTA. | E7 |
| descricao | TEXT | não |  |  | Descrição do padrão. | E7 |
| evidencias | JSONB | sim |  |  | Evidências numéricas (JSON). | E7 |
| status_alerta | VARCHAR(15) | não |  |  | ABERTO, CIENTE, ENCERRADO. | E7 |
| data_geracao | TIMESTAMP | não |  |  | Momento do registro. | E7 |

