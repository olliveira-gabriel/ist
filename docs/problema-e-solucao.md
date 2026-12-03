# Descrição do problema e proposta de solução

## 1. Contexto

O Instituto SENAI de Tecnologia Ambiental (IST Ambiental), em Blumenau/SC, faz ensaios químicos e biológicos em **águas e efluentes** para fins regulatórios, de monitoramento e de investigação. Segundo a apresentação do IST, o processo tem seis etapas:

1. **Proposta comercial:** define a quantidade de ensaios e de amostras, a frequência de atendimento e as legislações aplicáveis.
2. **Amostragem:** coleta, separação de alíquotas, coordenadas, fotos e condições ambientais (serviço de campo).
3. **Recebimento:** avaliação da integridade das amostras e distribuição para os laboratórios.
4. **Ensaios:** cada laboratório que recebeu uma alíquota executa os ensaios e registra os resultados no **UltraLIMS**.
5. **Conferência:** avaliação da convergência dos resultados entre si e análise crítica em relação aos limites regulatórios; emissão do **parecer técnico**.
6. **Liberação:** envio do relatório à plataforma **PRL**, para assinatura digital ICP-Brasil e envio ao cliente.

O IST trabalha com várias legislações: Portaria GM/MS 888/21, Portaria SES 1468/22, CONAMA 357 (art. 14 a 23), 396, 420 e 430, CONSEMA 119, 181, 182 e 299 e Resolução 274.

## 2. Como é feito hoje

Os relatórios saem de uma **tela de conferência** do UltraLIMS. Para cada amostra, o responsável técnico:

- escolhe até **três legislações**, cada uma com sua **classe**;
- vê em colunas o resultado de cada ensaio, a unidade de trabalho, o LQ e o **VMP** de cada legislação escolhida (ou "Não Cadastrado");
- compara visualmente resultado e limite, parâmetro por parâmetro;
- digita a conclusão num **campo de texto livre** (ex.: "Os resultados de ensaio atendem às especificações aplicadas neste documento, exceto o parâmetro de nitrogênio amoniacal");
- se quiser o **histórico** do ponto de coleta, abre outra tela, que lista os resultados anteriores do ensaio sem nenhuma indicação de desvio.

## 3. Dificuldades identificadas

Fontes: apresentação do IST, persona e entrevista (Entrega 02), telas do UltraLIMS.

- **Comparação manual e repetitiva.** O RT confere várias amostras por dia, cada uma com até três legislações e às vezes dezenas de parâmetros, e tem pouco tempo por amostra.
- **Risco de erro humano na etapa de maior consequência.** A conclusão vai assinada para o cliente e tem efeito regulatório.
- **Casos difíceis de julgar a olho:**
  - resultado abaixo do limite de quantificação ("<LQ") quando o LQ fica perto do VMP ou acima dele;
  - unidade de trabalho diferente da unidade da legislação (o próprio UltraLIMS alerta);
  - limites de legislações diferentes para o mesmo parâmetro;
  - VMP condicionais ("até 120 mg/L ou remoção de 60%").
- **Conclusão em texto livre.** Não há padrão nem vínculo explícito com o dispositivo legal de cada limite. A persona só assina quando consegue ver "de onde veio cada limite" (ISO/IEC 17025).
- **Histórico "cego" na conferência.** A série do ponto fica em outra tela, sem alertas de tendência, recorrência ou desvio.
- **Cadastro de limites inconsistente.** As listas do UltraLIMS têm linhas duplicadas, máximos = 0 de significado ambíguo, unidades com grafias diferentes e valores divergentes entre listas ([importacao-listas.md](importacao-listas.md)).

## 4. Impactos

- Tempo do responsável técnico consumido em leitura de tabela, em vez de análise técnica.
- Possibilidade de laudo com conclusão incorreta: não conformidade não apontada, ou conformidade declarada sem limite aplicável.
- Pouca rastreabilidade da conclusão para auditorias de acreditação.
- Desvios graduais do ponto de coleta (aumento progressivo de um parâmetro) percebidos tarde, ou nunca.

## 5. Proposta de solução

Um sistema web de apoio à conferência, integrado a um banco PostgreSQL modelado a partir do modelo lógico da equipe:

| Funcionalidade | Como resolve | Benefício esperado |
|---|---|---|
| Centralização de clientes, propostas, pontos, amostras, ensaios e resultados | Cadastros com validação e integridade referencial. | Informação única e consistente para a conferência. |
| Armazenamento estruturado do resultado | O texto original ("<5,00", "Ausente") é interpretado em operador e valor, com LQ, LD e unidade do ensaio. | A comparação fica automática, inclusive para "<LQ". |
| Consulta aos critérios regulatórios | Limites por legislação, classe, origem da amostra e ensaio, com unidade e fonte. | O RT vê exatamente qual limite se aplica. |
| Comparação automática | Para cada resultado e legislação: Atende, Não atende, Inconclusivo ou Não avaliado, com justificativa. Sem critério, **nunca** considera conforme. | Elimina a leitura visual de tabela; aponta casos que exigem julgamento. |
| Registro rastreável | Cada classificação fica gravada com o critério e o retrato do limite usado. | Atende à rastreabilidade (ISO/IEC 17025); o relatório emitido não muda. |
| Apoio ao parecer | Texto sugerido no padrão do IST; o RT edita, aprova ou devolve. | Conclusões padronizadas, com decisão humana preservada. |
| Liberação controlada | Aprovação só pelo RT, com resultados validados e avaliação atualizada; resultados ficam bloqueados. | Evita liberar laudo com pendência. |
| Histórico e alertas | Série do ensaio no ponto, com gráfico, limite, tendência (Mann-Kendall), desvio (3σ), recorrência e mudança de situação; alertas registráveis, visíveis na própria conferência. | O histórico deixa de ser "cego"; desvios aparecem quando o parecer é decidido. |
| Relatório para impressão | Visualização com resultados, VMP, situação e conclusão. | Base para o envio ao PRL (fora do MVP). |

O sistema **não substitui** o julgamento do responsável técnico. Ele faz a comparação mecânica, explica cada classificação e destaca o que exige decisão humana (inconclusivos, VMP condicionais, padrões históricos).
