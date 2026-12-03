# IST Ambiental — Conformidade de águas e efluentes

Protótipo full stack de apoio à **conferência, avaliação regulatória e parecer técnico** de amostras de águas e efluentes do Instituto SENAI de Tecnologia Ambiental (Blumenau/SC). Projeto Aplicado I — UniSENAI, turma 2026/2.

O sistema compara automaticamente cada resultado de ensaio com os limites da legislação, da classe e da origem da amostra escolhidas (até três legislações). Cada classificação é registrada de forma rastreável e o parecer é sugerido no padrão do laboratório. A análise histórica do ponto de coleta identifica tendência, recorrência e desvios.

> **Dados de demonstração fictícios.** Clientes, pontos, profissionais e resultados são inventados e marcados [DEMO]. Os limites legais vêm **só** das listas do UltraLIMS fornecidas pelo IST (GM/MS 888 e SES 1468) e, para CONAMA 430 e CONSEMA 299, dos valores numéricos visíveis na captura de tela da conferência.

## Executar

Requisitos: **Node.js 20 ou superior**. Não é preciso instalar banco: por padrão o sistema usa o PostgreSQL embutido (PGlite).

```bash
npm install
npm start            # http://localhost:3000 — no primeiro uso, cria o banco e carrega os dados
```

Para recriar o banco do zero (estrutura + referência + demonstração):

```bash
npm run db:reset                 # ou: npm run db:reset -- --sem-demo
```

### Usar um PostgreSQL real (opcional)

```bash
cp .env.example .env             # defina DATABASE_URL=postgres://usuario:senha@host:5432/ist_ambiental
npm run db:reset
npm start
```

Ou rode os scripts diretamente, na ordem: `psql -f database/01_schema.sql -f database/02_extensoes.sql -f database/03_indices.sql -f database/04_seed_referencia.sql -f database/05_seed_demo.sql`. O `db:reset` faz isso e, em seguida, avalia os relatórios já liberados da demonstração e registra os alertas históricos usando o próprio motor do sistema.

### Publicar na internet (Render, plano gratuito)

O arquivo [render.yaml](render.yaml) já configura o serviço. No Render, escolha **New → Blueprint**, conecte este repositório e confirme. O build cria o banco embutido com os dados de demonstração. A cada novo deploy ou reinício, o banco volta ao estado inicial. No plano gratuito, o serviço "dorme" após 15 minutos sem acesso e leva cerca de 1 minuto para acordar.

## Roteiro de demonstração (5 minutos)

1. No topo, selecione **Ricardo Demo Alves (responsável técnico)**.
2. **Painel** → fila de conferência → amostra **26010** (efluente, cenário igual ao da tela do UltraLIMS).
3. Na **Conferência**, as legislações já vêm escolhidas (CONAMA 430 – Sanitário; CONSEMA 299 – Sem classe). Clique em **Salvar seleção e avaliar**:
   - Nitrogênio amoniacal (68,4 mg/L) **não atende** o limite de 20 mg/L;
   - DBO fica **inconclusivo** (VMP condicional);
   - DQO fica **não avaliado** (sem critério);
   - abra "por quê?" para ver a justificativa e a origem do limite.
4. Veja os **alertas do ponto** (tendência, desvio, recorrência) e o **texto sugerido** do parecer. Use o texto e clique em **Aprovar e liberar**. O relatório abre pronto para imprimir ou gerar PDF.
5. **Conferência** da amostra **26013** (água tratada, ainda sem relatório). Escolha **GM/MS 888 – Sem classe** e **SES 1468 – Sem classe**:
   - o Fipronil atende a federal, mas **não** a estadual;
   - coliformes "Presente" **não atende**;
   - não é possível aprovar enquanto houver resultados não validados.
6. **Histórico** → ponto ETE-SAIDA, ensaio Nitrogênio Amoniacal, CONSEMA 299: gráfico com o limite e estatísticas. O ponto **POCO-01** mostra a mensagem de dados insuficientes.

## Testes

```bash
npm test                 # unitários + integração (PGlite em memória)
npm run test:e2e         # navegador (requer Chrome/Chromium; ajuste CHROME_PATH)
TEST_DATABASE_URL=postgres://... npm run test:integration   # integração num PostgreSQL real (o banco é recriado)
```

Resultado atual: **51/51** (integração também validada no PostgreSQL 16). Detalhes em [docs/relatorio-de-testes.md](docs/relatorio-de-testes.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Problema e solução](docs/problema-e-solucao.md) | Contexto do laboratório, processo atual, dificuldades, impactos e proposta |
| [Requisitos](docs/requisitos.md) | RF001–RF042 e RNF001–RNF013, com prioridade, critério de aceite e situação |
| [Regras de negócio](docs/regras-de-negocio.md) | Avaliação, parecer, resultados, cadastros e análise histórica, com a fonte de cada regra |
| [Arquitetura](docs/arquitetura.md) | Camadas, stack, fluxo da avaliação e rotas da API |
| [Dicionário de dados](docs/dicionario-de-dados.md) | Gerado do banco implementado (`node scripts/gerar-dicionario.js`) |
| [Decisões do modelo](docs/decisoes-do-modelo.md) | **Alterações ao modelo lógico (E1–E7) e justificativas**, normalização e inconsistências dos materiais |
| [Importação das listas](docs/importacao-listas.md) | Linhas descartadas e conflitos das listas do UltraLIMS (gerado) |
| [Relatório de testes](docs/relatorio-de-testes.md) | Cobertura, resultados e defeitos corrigidos |

## Estrutura

```
database/  01_schema.sql (modelo lógico) · 02_extensoes.sql (E1–E7) · 03_indices.sql · 04_seed_referencia.sql · 05_seed_demo.sql · fontes/
src/       app.js · server.js · config.js · db/ · middleware/ · routes/ · services/
public/    index.html · css/ · js/ (SPA sem build)
scripts/   db-reset · gerar-seed-referencia · gerar-seed-demo · gerar-dicionario
tests/     unit/ · integration/ · e2e/
docs/      documentação
```

## Limitações conhecidas

- **Autenticação simulada:** o profissional é escolhido no topo da tela (o modelo não tem credenciais). As permissões por perfil são verificadas no servidor.
- **Limites cadastrados só para GM/MS 888 e SES 1468** (listas do UltraLIMS) e para alguns VMP da CONAMA 430 e da CONSEMA 299 tirados da captura de tela. As demais legislações citadas pelo IST estão cadastradas **sem critérios**. Vigência e limites de alarme não foram fornecidos.
- 23 linhas das listas com **máximo = 0** foram descartadas, porque o significado é ambíguo. Esses ensaios aparecem como "Não avaliado".
- VMP condicionais (eficiência de remoção) ficam **inconclusivos**: avaliá-los exige o resultado do afluente.
- Parâmetros da análise histórica (mínimo de pontos, α, z, recorrência) são **propostas da equipe**, configuráveis em `.env`, e precisam ser validados com o IST.
- Fora do MVP: integração com o UltraLIMS, envio ao PRL e assinatura ICP-Brasil, notificação externa de alertas, tela de cadastro de legislação (a API existe).
