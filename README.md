# IST Ambiental — Conformidade de águas e efluentes

Protótipo full stack de apoio à **conferência, avaliação regulatória e parecer técnico** de amostras de águas e efluentes do Instituto SENAI de Tecnologia Ambiental (Blumenau/SC). Projeto Aplicado I — UniSENAI, turma 2026/2.

O sistema compara automaticamente cada resultado de ensaio com os limites da legislação, da classe e da origem da amostra escolhidas (até três legislações). Cada classificação é registrada de forma rastreável e o parecer é sugerido no padrão do laboratório. A análise histórica do ponto de coleta identifica tendência, recorrência e desvios.

> **Dados de demonstração fictícios.** Clientes, pontos, profissionais e resultados são inventados e marcados [DEMO]. Os limites legais vêm **só** das listas do UltraLIMS fornecidas pelo IST (GM/MS 888 e SES 1468) e, para CONAMA 430 e CONSEMA 299, dos valores numéricos visíveis na captura de tela da conferência.

## Como funciona

Funciona como o projeto *compras*: **não há servidor próprio**.

| Parte | Onde | O que faz |
|---|---|---|
| Front (telas) | **GitHub Pages** | HTML, CSS e JavaScript, sem etapa de build ([public/](public/)) |
| Login | **Supabase Auth** | E-mail e senha de cada profissional |
| Banco, regras e permissões | **Supabase** (PostgreSQL) | Tabelas e uma API em SQL: a função `public.ist_api` ([database/07 a 09](database/)) |

O front chama uma única função SQL, `ist_api`, pela API REST do Supabase. Essa função faz todo o trabalho que antes era de um servidor Node:
- identifica o profissional pelo login;
- confere o perfil dele;
- valida os dados;
- executa o motor de avaliação, o parecer e a análise histórica;
- devolve a resposta.

As tabelas têm Row Level Security sem políticas, então ninguém as acessa direto pela internet. Detalhes em [docs/arquitetura.md](docs/arquitetura.md).

## Executar no computador

Requisitos: **Node.js 20 ou superior**. Não é preciso instalar banco: o servidor local usa o PostgreSQL embutido (PGlite) e imita as partes do Supabase que o front usa, com as **mesmas funções SQL**.

```bash
npm install
cp .env.example .env     # troque SENHA_INICIAL: é a senha local dos usuários de demonstração
npm start                # http://localhost:3000 — no primeiro uso, cria o banco e carrega os dados
```

Para recriar o banco local do zero: `npm run db:reset` (ou `npm run db:reset -- --sem-demo`).

### Login

O sistema abre na **tela de login**. O acesso é pelo e-mail do profissional e uma senha.

| E-mail | Profissional | Perfil |
|---|---|---|
| d005@exemplo.demo | Ricardo Demo Alves | Responsável técnico (aprova relatórios) |
| d003@exemplo.demo | Carla Demo Souza | Analista (valida resultados) |
| d004@exemplo.demo | Diego Demo Martins | Analista |
| d006@exemplo.demo | Fernanda Demo Costa | Gestora da qualidade (mantém critérios) |
| d002@exemplo.demo | Bruno Demo Lima | Recepção |
| d001@exemplo.demo | Ana Demo Ribeiro | Atendimento |

- **Senhas no Supabase:** ficam no Supabase Auth. Elas são criadas com [supabase/4_criar_logins.sql](supabase/4_criar_logins.sql) ou em **Authentication → Users**.
- **Senhas no computador:** os profissionais recebem a senha de `SENHA_INICIAL` do `.env`. Para definir ou redefinir a de alguém, use `npm run senha -- <email> <senha>`.
- **Trocar a própria senha:** cada um troca a sua pelo botão **Alterar senha**, no topo da tela.
- **Vínculo com o profissional:** o login precisa ter o mesmo e-mail de um profissional ativo; sem isso, o acesso é recusado.

## Publicar na internet (GitHub Pages + Supabase)

**1. Criar o projeto no Supabase**
1. Em [supabase.com](https://supabase.com), crie um projeto e anote a senha do banco.
2. Em **Data access**, deixe **Enable Data API** marcado: o front usa essa API para chamar a função `ist_api`. Deixe desmarcado "Grant API access to new tables automatically".
3. Se o projeto já existe com a Data API desligada, ligue em **Project Settings → Data API**.

**2. Criar o banco** (SQL Editor do Supabase)
1. Gere os arquivos com `npm run supabase:sql`. Eles já estão na pasta [supabase/](supabase/).
2. Cole cada arquivo e clique em **Run**, nesta ordem:

| Ordem | Arquivo | Conteúdo |
|---|---|---|
| 1 | `1_estrutura_e_api.sql` | Tabelas, segurança e API |
| 2 | `2_dados_referencia_parte_1.sql`, `_parte_2`, `_parte_3` | Legislações, ensaios e 661 critérios |
| 3 | `3_dados_demo.sql` | Dados fictícios, avaliações e alertas |
| 4 | `4_criar_logins.sql` | Logins dos profissionais (troque a senha antes de rodar) |

Alternativa sem colar arquivos: crie o segredo `SUPABASE_DB_URL` no GitHub (a URI do **Session pooler**, com a senha) e rode o workflow **Banco no Supabase** em **Actions**.

**3. Ligar o front ao Supabase** (GitHub)
1. No Supabase, vá em **Project Settings → API** e copie a **Project URL** e a chave pública **anon** (ou **publishable**).
2. No GitHub, vá em **Settings → Secrets and variables → Actions → Variables** e crie:
   - `SUPABASE_URL`: a Project URL;
   - `SUPABASE_ANON_KEY`: a chave pública.
3. Em **Settings → Pages → Source**, escolha **GitHub Actions**.
4. Cada push na `main` publica o front em `https://olliveira-gabriel.github.io/ist/`. Para publicar sem push, use **Actions → Publicar front no GitHub Pages → Run workflow**.

A chave anon é pública por natureza: ela fica no navegador também no *compras*. Os dados ficam protegidos pelo login, pelas permissões da função `ist_api` e pelo RLS das tabelas.

**Atualizar a API depois de uma mudança no SQL:** rode `supabase/atualizar_api.sql` no SQL Editor, ou o workflow **Banco no Supabase** com a opção `atualizar-api`. Os dados são mantidos.

## Roteiro de demonstração (5 minutos)

1. Na tela de login, entre com **d005@exemplo.demo** (Ricardo Demo Alves, responsável técnico).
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
npm test                 # regras (funções SQL) + integração (PGlite em memória)
npm run test:e2e         # navegador (requer Chrome/Chromium; ajuste CHROME_PATH)
TEST_DATABASE_URL=postgres://... npm run test:integration   # integração num PostgreSQL real (o banco é recriado)
```

Resultado atual: **57/57** em `npm test` e **5/5** no navegador. Os testes das regras chamam as próprias funções SQL (motor, parecer, estatística). Os de integração percorrem a API `ist_api` e conferem permissões e RLS. Detalhes em [docs/relatorio-de-testes.md](docs/relatorio-de-testes.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Problema e solução](docs/problema-e-solucao.md) | Contexto do laboratório, processo atual, dificuldades, impactos e proposta |
| [Requisitos](docs/requisitos.md) | RF001–RF042 e RNF001–RNF013, com prioridade, critério de aceite e situação |
| [Regras de negócio](docs/regras-de-negocio.md) | Avaliação, parecer, resultados, cadastros e análise histórica, com a fonte de cada regra |
| [Arquitetura](docs/arquitetura.md) | Camadas, stack, fluxo da avaliação e rotas da API |
| [Dicionário de dados](docs/dicionario-de-dados.md) | Gerado do banco implementado (`node scripts/gerar-dicionario.js`) |
| [Decisões do modelo](docs/decisoes-do-modelo.md) | **Alterações ao modelo lógico (E1–E8) e justificativas**, normalização e inconsistências dos materiais |
| [Importação das listas](docs/importacao-listas.md) | Linhas descartadas e conflitos das listas do UltraLIMS (gerado) |
| [Relatório de testes](docs/relatorio-de-testes.md) | Cobertura, resultados e defeitos corrigidos |

## Estrutura

```
database/  01–03 estrutura · 04–05 dados · 06 segurança (RLS) · 07–09 API em SQL (validação, regras, rotas, ist_api) · fontes/
supabase/  scripts prontos para o SQL Editor do Supabase (gerados: npm run supabase:sql)
src/       servidor LOCAL que imita o Supabase (login + /rest/v1/rpc/ist_api) sobre o PGlite
public/    index.html · css/ · js/ (SPA sem build; js/config.js = URL e chave pública do Supabase)
scripts/   db-reset · definir-senha · gerar-supabase · gerar-seed-referencia · gerar-seed-demo · gerar-dicionario
.github/   workflows/pages.yml (publica o front) · workflows/banco.yml (instala/atualiza o banco no Supabase)
tests/     unit/ · integration/ · e2e/
docs/      documentação
```

## Limitações conhecidas

- **Login:** não há tela para cadastrar profissionais. O cadastro é feito no banco, e o login no Supabase Auth.
- **Limites cadastrados só para GM/MS 888 e SES 1468** (listas do UltraLIMS) e para alguns VMP da CONAMA 430 e da CONSEMA 299 tirados da captura de tela. As demais legislações citadas pelo IST estão cadastradas **sem critérios**. Vigência e limites de alarme não foram fornecidos.
- 23 linhas das listas com **máximo = 0** foram descartadas, porque o significado é ambíguo. Esses ensaios aparecem como "Não avaliado".
- VMP condicionais (eficiência de remoção) ficam **inconclusivos**: avaliá-los exige o resultado do afluente.
- Parâmetros da análise histórica (mínimo de pontos, α, z, recorrência) são **propostas da equipe**, configuráveis na tabela `ist.parametro` do banco, e precisam ser validados com o IST.
- Fora do MVP: integração com o UltraLIMS, envio ao PRL e assinatura ICP-Brasil, notificação externa de alertas, tela de cadastro de legislação (a API existe).
