# Regras de negócio

Fonte indicada em cada regra. "Proposta da equipe" marca o que não está nos documentos do IST e **precisa ser validado** com o laboratório. Essas regras são parâmetros estatísticos ou de fluxo, nunca valores legais.

## Avaliação regulatória (RN-AV) — função `ist.avaliar` (`database/08_api_regras.sql`)

| Código | Regra | Fonte |
|---|---|---|
| RN-AV-01 | Cada amostra pode ser comparada com **até 3 legislações**, cada uma com **uma classe** dessa legislação. A mesma legislação não se repete. | Persona (Entrega 02); tela de conferência do UltraLIMS |
| RN-AV-02 | Critério aplicável = classe escolhida + ensaio do resultado. Prefere-se o critério da **origem da amostra** e, se não houver, o critério sem origem definida. | Listas por Legislação/Matriz/Origem; roteiro do projeto |
| RN-AV-03 | **Sem critério aplicável, o resultado nunca é considerado conforme:** situação **Não avaliado**, com a mensagem "Não há critério cadastrado…". | Roteiro do projeto, seção 8; UltraLIMS ("Não Cadastrado") |
| RN-AV-04 | Legislação fora de vigência na data de referência (início do ensaio ou, na falta dela, data da coleta) → **Não avaliado**. Vigência nula = sem restrição. | RF-04 (pré-condição) |
| RN-AV-05 | Valor numérico: atende se `mín ≤ valor ≤ máx`, com **limites inclusivos** ("até X" admite X). Mínimo 0 nas listas = sem mínimo. | RF-04 (faixa e máximo); redação "até" dos VMP |
| RN-AV-06 | Resultado **"<LQ"**: o valor real é menor que o LQ. Com LQ ≤ máximo → **Atende**; com LQ > máximo → **Inconclusivo**. Com mínimo exigido: LQ ≤ mínimo → **Não atende**; LQ > mínimo → **Inconclusivo**. | RF-04 (critério de aceite: resultado abaixo do LQ); pergunta 04 da entrevista |
| RN-AV-07 | Resultado **">X"** (acima da faixa de trabalho): X ≥ máximo → **Não atende**; caso contrário, **Inconclusivo**. | Decorrência lógica da RN-AV-06 |
| RN-AV-08 | Ausência/presença: critérios em "Aus/Pres em 100mL" (máx. 0,000001 nas listas) exigem **Ausente**. "Presente" → **Não atende**. Resultado qualitativo contra critério quantitativo → **Inconclusivo**. | Listas GM/MS 888 (codificação da ausência) |
| RN-AV-09 | Unidade do resultado (unidade de trabalho do ensaio) diferente da unidade do limite: converte **só quando a conversão é exata** (g/L, mg/L, µg/L, ng/L). Caso contrário → **Inconclusivo**. | RF-04 (pré-condição "unidade convertível") |
| RN-AV-10 | Critério sem limite numérico (VMP condicional, ex.: "ou remoção de 60%") → **Inconclusivo**, exibindo o texto do critério. | Tela de conferência |
| RN-AV-11 | Limites de alarme (quando cadastrados): resultado que **atende**, mas está fora da faixa de alarme, recebe a marca "alarme". | Modelo lógico (`valor_*_alarme`) |
| RN-AV-12 | Cada avaliação é **gravada** com critério, limites, unidade, valor comparado, justificativa e data. Reavaliar substitui a avaliação anterior; com o relatório **liberado**, é proibido. | RF-04 (pós-condição); ISO/IEC 17025 (rastreabilidade) |

## Parecer e relatório (RN-PA)

| Código | Regra | Fonte |
|---|---|---|
| RN-PA-01 | Texto sugerido segundo o modelo do IST: "Os resultados de ensaio atendem às especificações aplicadas neste documento[, exceto o(s) parâmetro(s) X]". Com várias legislações, indica em qual delas houve falha. Cita os inconclusivos e os sem critério. | Slide "Expectativa" (UniSENAI) |
| RN-PA-02 | Sugestão **favorável** = nenhum "Não atende" e nenhum "Inconclusivo". Com "Inconclusivo" (ou nada avaliável), a decisão fica com o responsável técnico. | UC14, passos 6–10 |
| RN-PA-03 | O texto é **sugestão**: o RT pode editá-lo antes de aprovar. | Persona (confiança/assinatura) |
| RN-PA-04 | Aprovar e liberar exige: perfil **Responsável técnico**, todos os resultados **validados**, avaliação executada e atualizada (nenhum resultado lançado depois dela) e conclusão salva. | UC13, UC16 |
| RN-PA-05 | Ao liberar: relatório LIBERADO/APROVADO, com datas de conferência e emissão e o RT registrados; amostra CONCLUIDA. Resultados usados ficam **bloqueados**. | UC16 (passos 7–9) |
| RN-PA-06 | Devolver para ajuste registra a pendência no diagnóstico e volta o relatório para "em elaboração". | UC16 (passo 6, "Sim") |
| RN-PA-07 | Uma amostra tem um relatório aberto por vez (não cancelado). Numeração `R-AAAA-NNNN`. | Proposta da equipe |

## Resultados e amostras (RN-RE)

| Código | Regra | Fonte |
|---|---|---|
| RN-RE-01 | O texto do resultado é interpretado: número com vírgula ou ponto, operador `<`, `>`, `<=`, `>=` e Ausente/Presente. Texto não interpretável é rejeitado. | UC12 (passos 4–5) |
| RN-RE-02 | Resultado lançado fica **Lançado**. Validar ou reprovar exige perfil Analista ou RT. Para corrigir um resultado validado, é preciso reabri-lo. | UC13 |
| RN-RE-03 | LD ≤ LQ; conclusão do ensaio ≥ início; recebimento da amostra ≥ coleta. | Coerência dos dados |
| RN-RE-04 | Status da amostra: COLETADA → RECEBIDA → LIBERADA → EM_ENSAIO → EM_CONFERENCIA → CONCLUIDA (ou PENDENTE/CANCELADA). | UC07, UC09, UC10 |

## Cadastros (RN-CA)

| Código | Regra | Fonte |
|---|---|---|
| RN-CA-01 | CNPJ, código interno da amostra, número da proposta, número do relatório e código do ensaio são únicos. O código do ponto é único por cliente. | Integridade |
| RN-CA-02 | Cliente sem amostras pode ser excluído (os pontos vão junto, por CASCADE, como no lógico). Com amostras, a exclusão é bloqueada. | Modelo lógico + integridade |
| RN-CA-03 | Proposta só é excluída em elaboração ou recusada. Proposta encerrada não é alterada. | UC08 |
| RN-CA-04 | Critérios são mantidos só por **Gestor da qualidade** ou **RT**. Precisam de limite numérico ou de texto do critério. Critério usado em avaliação não pode ser excluído. | Diagrama de casos de uso (UC05: Gestor da Qualidade) |

## Análise histórica (RN-HI) — parâmetros na tabela `ist.parametro` (`database/07_api_nucleo.sql`)

| Código | Regra | Parâmetro padrão | Fonte |
|---|---|---|---|
| RN-HI-01 | A série reúne o **mesmo ensaio** no **mesmo ponto**, em ordem de coleta, no período escolhido. Os resultados são todos expressos na unidade de trabalho do ensaio (são compatíveis). Resultados reprovados e amostras canceladas ficam de fora. | — | UC18 (passos 2–4) |
| RN-HI-02 | **Tendência:** teste de Mann-Kendall (aproximação normal) e inclinação de Sen, só com ≥ N valores numéricos. Com menos de 10, o sistema avisa que o teste tem baixo poder. | N = 5; α = 0,05 | Proposta da equipe (método usual em monitoramento ambiental) |
| RN-HI-03 | **Desvio:** escore z do último resultado contra média e desvio-padrão dos anteriores, com ≥ M valores anteriores. | M = 4; \|z\| ≥ 3 | Proposta da equipe (regra de 3σ de Shewhart) |
| RN-HI-04 | **Recorrência:** quantidade de resultados "Não atende" na série, contra a legislação e classe escolhidas. | ≥ 2 | Proposta da equipe |
| RN-HI-05 | **Mudança relevante:** a situação mudou entre os dois últimos resultados avaliados (atende ↔ não atende). | — | UC19 ("mudança relevante") |
| RN-HI-06 | Valores "<LQ" aparecem na série, mas ficam fora dos cálculos estatísticos. | — | Proposta da equipe |
| RN-HI-07 | **Sem dados suficientes, o sistema informa a limitação e não gera alerta.** | — | Roteiro, seção 9 |
| RN-HI-08 | Severidade: ALTA quando o último resultado não atende (recorrência, desvio, mudança); MÉDIA para tendência em direção ao limite ou desvio com resultado conforme; BAIXA nos demais casos. | — | Proposta da equipe (UC19, passo 5) |
| RN-HI-09 | Alertas são gravados no resultado mais recente da série. Registrar de novo atualiza o alerta, sem duplicar. Status: ABERTO → CIENTE → ENCERRADO. | — | UC19 |
