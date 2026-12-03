# Decisões sobre o modelo de dados e inconsistências encontradas

## 1. Fontes analisadas e versão usada

| Material | Uso |
|---|---|
| `Modelos/modelo.logico.brm3` + `foto.modelo.logico.png` (23/10/2026) | **Referência principal** do banco. Os nomes de tabelas, colunas e tipos foram lidos do próprio arquivo do brModelo e da imagem. |
| `Modelos/modelo.conceitual.brM3` + foto | Consultado só para confirmar intenções (cardinalidades, atributos). |
| `dicionário de dados/Dicionario_de_Dados_conformidade.pdf` (10/11/2026) | Foi feito **sobre** o modelo lógico e aponta suas divergências com o conceitual. Usado para os tipos que o diagrama não mostra. |
| `Casos de usos/` (diagrama geral + 18 fluxos de atividade) | Fluxos, perfis e status. |
| `Entregavel_Aula02_Roteiro_de_Requisitos` (v3 e v4 — **arquivos idênticos**) | Persona, entrevista e ficha do RF-04 (comparação automática). |
| `UniSENAI - Relatórios IST Ambiental` (apresentação do IST) | Processo atual, telas do UltraLIMS, expectativa e exemplo de conclusão. |
| 5 listas `listaEnsaiosLegislacaoPdf_*` (UltraLIMS, 29/07/2026) | Limites legais (GM/MS 888 e SES 1468). Duas delas (SES 1468 – ASU) são o **mesmo arquivo** duplicado. |

Não foram fornecidos: a planilha `Requisitos_IST_Ambiental` (lista completa de RF/RNF citada na Entrega 02) e as listas de limites da CONAMA 430, CONSEMA 299 e demais legislações citadas pelo IST.

## 2. Convenções de transcrição (sem mudar a estrutura)

- Nomes em minúsculas (o PostgreSQL não preserva maiúsculas sem aspas). `_PROPOSTA_COMERCIAL` → `proposta_comercial` (o sublinhado inicial é artefato do brModelo) e `FK__PROPOSTA_COMERCIAL_id_proposta` → `fk_proposta_comercial_id_proposta`.
- **Tipos:** prevalece o que está visível no modelo lógico. Onde o dicionário diverge do diagrama, foi mantido o diagrama:

| Campo | Modelo lógico | Dicionário | Usado |
|---|---|---|---|
| cliente.razao_social | varchar(150) | VARCHAR(50) | VARCHAR(150) |
| profissional.email | varchar(150) | VARCHAR(30) | VARCHAR(150) |
| ensaio.descricao | varchar(150) | TEXT | VARCHAR(150) |
| item_proposta.prazo_previsto | varchar(50) | DATE | VARCHAR(50) |
| legislacao.nome_legislacao / numero | varchar(150) / varchar(50) | VARCHAR(25) / VARCHAR(25) | VARCHAR(150) / VARCHAR(50) |
| amostra.codigo_externo | (sem tipo no diagrama) | INT | **VARCHAR(30)**: o código do cliente pode ter letras |

- NOT NULL, UNIQUE, CHECK e regras ON DELETE não aparecem no diagrama (exceto `ponto_coleta → cliente` CASCADE e `orgao_emissor → legislacao` RESTRICT, mantidas). Foram definidas a partir das regras de negócio.

## 3. Alterações estruturais (arquivo `database/02_extensoes.sql`)

Todas estão num arquivo separado. O `01_schema.sql` reproduz o modelo lógico literalmente, inclusive a coluna que é removida em E1.

| Código | Alteração | Problema no modelo lógico | Evidência nos arquivos |
|---|---|---|---|
| **E1** | `criterio_regulatorio.fk_ensaio_id_ensaio` (NOT NULL); remoção de `ensaio.fk_criterio_regulatorio_id_criterio` | Com a FK em ENSAIO, cada ensaio teria **um único** critério no sistema inteiro. Assim não dá para comparar o mesmo pH com a GM/MS 888, a SES 1468 e a CONAMA 430. | Tela de conferência: o mesmo ensaio tem VMP 1, VMP 2 e VMP 3. As listas mostram o mesmo ensaio com limites diferentes. |
| **E2** | `criterio_regulatorio.fk_unidade_medida_id_unidade_medida` | O limite não tinha unidade. As listas trazem unidade por linha, que pode diferir da unidade de trabalho (ex.: 1,2-Diclorobenzeno em µg/L numa lista e mg/L na outra). | Listas; aviso do UltraLIMS: "Existem ensaios com unidade de medida de trabalho diferente da unidade de medida da legislação". |
| **E3** | `criterio_regulatorio.fk_origem_amostra_id_origem` (NULL = qualquer origem) | As listas são emitidas por **Legislação + Matriz + Origem** (a GM/MS 888 tem listas diferentes para Água Tratada e Água Consumo Humano). O roteiro também pede critérios "aplicáveis ao ensaio, à legislação, à classe e à origem". | Cabeçalho das 5 listas. |
| **E4** | UNIQUE em `legislacao_classe_possui.fk_classe_legislacao_id_classe_legislacao` | O critério aponta só para a classe. Se a classe "Sem classe" fosse compartilhada entre legislações, o critério não identificaria a legislação. A restrição faz a associação N:M funcionar como o **1:N do modelo conceitual**, sem remover a tabela. | Modelo conceitual (Legislação 1:N Classe); dicionário, seção 5. |
| **E5** | `contem.fk_classe_legislacao_id_classe_legislacao` + `contem.ordem` (1..3), FK composta para `legislacao_classe_possui` | O relatório guardava as legislações, mas não a **classe escolhida** nem a ordem (1ª, 2ª, 3ª). | Tela de conferência (Legislação/Classe, 2ª e 3ª); persona: "até três legislações". |
| **E6** | Tabela `avaliacao_conformidade` | O RF-04 exige "classificação registrada e vinculada ao dispositivo legal que a originou". A coluna `atendimento_criterio` proposta no dicionário **não foi criada**: um resultado tem até 3 avaliações (uma por legislação) e o valor é derivado. A tabela guarda um retrato do limite usado, para que um relatório emitido não mude se o critério for editado depois. Essa redundância é intencional e documentada (rastreabilidade ISO/IEC 17025), não uma violação da 3FN. | RF-04 (pós-condição); persona: "ver de onde veio cada limite". |
| **E7** | Tabela `alerta_desvio` | O UC19 manda "registrar o alerta" e "vinculá-lo ao ponto, amostra, ensaio e avaliação", mas o modelo não tinha onde guardá-lo. Só a FK do resultado é gravada: ponto, amostra e ensaio são obtidos por ela (3FN). | UC18 e UC19. |
| **E8** | Coluna `profissional.senha_hash` e índice único em `lower(email)` (arquivo `06_seguranca.sql`) | O modelo não tinha credenciais, e a sessão era simulada. Com a tela de login, o e-mail passa a ser o login e precisa ser único, sem diferenciar maiúsculas de minúsculas. A senha nunca é gravada: só o hash scrypt com sal aleatório. O mesmo script ativa Row Level Security em todas as tabelas, para bloquear a API REST pública quando o banco é o Supabase. O script é idempotente e roda a cada inicialização. | RNF001 (acesso restrito por perfil). |

## 4. Verificação de normalização (1FN, 2FN, 3FN)

- **1FN:** todos os atributos são atômicos. A única coluna estruturada é `alerta_desvio.evidencias` (JSONB), que guarda evidência numérica para leitura e nunca é usada em junções ou filtros.
- **2FN:** as tabelas com chave composta (`contem`, `legislacao_classe_possui`) não têm atributos que dependam de parte da chave. `contem.fk_classe` depende do par relatório+legislação.
- **3FN:** foram removidas ou evitadas as dependências transitivas:
  - unidade do resultado: vem do ensaio, sem coluna em `resultado_ensaio`;
  - cliente da amostra: vem do ponto;
  - ponto, amostra e ensaio do alerta: vêm do resultado;
  - legislação do critério: vem da classe (E4).
- **Pontos mantidos do modelo lógico, com observação:**
  - `relatorio.fk_cliente_id_cliente` pode parecer redundante com amostra → ponto → cliente. Ela foi mantida porque representa o **cliente destinatário** ("Cliente Resultado" do UltraLIMS), que pode ser diferente do dono do ponto.
  - `orgao_emissor` tem a FK para a legislação, como no lógico. Com isso, o mesmo órgão se repete para cada legislação que emite. **Recomendação** (não aplicada, para não alterar o modelo sem necessidade funcional): mover a FK para `legislacao`, como sugere o dicionário.

## 5. Divergências conhecidas que continuam abertas (precisam de decisão da equipe)

- **Atributos do conceitual que não estão no lógico** (o próprio dicionário lista 28): `incerteza`, `acreditado` e `prazo_vencido` (resultado); `data_promessa_relatorio`, `parecer_favoravel`, `recomendacao` e `sugestao` (relatório); `integridade_recebimento` (amostra); `ano_proposta`, `versao_proposta`, `finalidade` e `frequencia_atendimento` (proposta); `ativo` (legislação, classe e critério), entre outros. **Não foram adicionados**, porque o lógico é a referência. `incerteza` aparece na tela do UltraLIMS e seria útil na conferência (UC14, passo 5).
- **Amostra–Resultado:** é N:M no conceitual e 1:N no lógico. Foi mantido o lógico (1:N), que corresponde ao processo: cada resultado pertence a uma alíquota de uma única amostra.
- **Autenticação:** `profissional` não tem senha nem credencial. O protótipo simula a sessão escolhendo o profissional no topo da tela (ver RNF001).

## 6. Inconsistências nos materiais

1. **Numeração dos casos de uso:** o diagrama geral diverge dos arquivos de atividade. No diagrama, UC02 é "Manter ensaios"; o arquivo UC02 é "Manter Pontos de Coleta". UC07, UC10 e UC11 também não batem. Não há fluxo de atividades para o UC15 (Elaborar relatório). Este projeto cita os casos de uso pelo **nome do fluxo de atividades**.
2. **Valores de máximo = 0 nas listas:** podem significar "sem máximo" (Cloro Residual Livre: mín. 0,2 / máx. 0 na lista de Consumo Humano e 0,2–5,0 na de Água Tratada) ou "ausência". **As 23 linhas foram descartadas** na importação ([importacao-listas.md](importacao-listas.md)). O resultado correspondente fica como "Não avaliado".
3. **Mesma lista com valores diferentes:** Alumínio 10498 tem 1,0 mg/L em Água Tratada e 0,2 em Consumo Humano. Amônia 8020 tem 1,5 e 1,2. Heptacloro 397 tem 0 em Superficial e 0,3 em Tratada. Foram importados como estão, por origem, para o IST validar.
4. **Unidades:** "ug/L" e "µg/L" foram unificadas (mesma unidade). "ppb" **não** é convertido automaticamente: houve um conflito (Microcistinas 1108), em que foi mantida a linha em µg/L.
5. **Duplicatas idênticas:** 50 linhas (ex.: Sulfato 3880, quatro vezes) foram importadas uma única vez.
6. **"PA" como VMP** na tela de conferência: o significado não está documentado, e esses limites não foram cadastrados.
7. **VMP condicionais** ("Até 120 mg/L ou remoção de 60%"): foram cadastrados sem limite numérico, só com o texto, e são avaliados como **Inconclusivo**. A eficiência de remoção exige o resultado do afluente, que não está no modelo.
8. **Vigência:** as listas não informam vigência. Os campos ficam nulos, e a regra de vigência funciona quando forem preenchidos.
9. **Limites de alarme:** não há valores nos arquivos. A regra está implementada e testada, mas nenhum critério real tem alarme cadastrado.
10. **Células de realização:** as siglas (FQ, ION, ME, MIC, TOX, AM) vêm da tela. As descrições são presumidas e estão marcadas "a confirmar".
11. **Dados pessoais:** as capturas de tela mostram razão social de cliente, usuários e e-mail. **Nada disso foi usado.** Todos os dados de demonstração são fictícios e marcados [DEMO]/"Demo".
