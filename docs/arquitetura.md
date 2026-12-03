# Arquitetura

## Visão geral

O sistema segue o mesmo modelo do projeto *compras*: **não há servidor próprio**. O front é estático (GitHub Pages) e fala direto com o Supabase. As regras de negócio rodam dentro do banco, em funções SQL.

```
Navegador — GitHub Pages (SPA sem build: HTML + CSS + ES modules)
   │
   ├─ login ───────────────► Supabase Auth   POST /auth/v1/token (e-mail e senha) → JWT
   │
   └─ toda a API ──────────► Supabase REST   POST /rest/v1/rpc/ist_api
                               {metodo, rota, corpo, consulta}   (cabeçalho Authorization: Bearer <JWT>)
                               ▼
PostgreSQL (Supabase)
   public.ist_api          porta de entrada única (SECURITY DEFINER, só para usuários logados)
     ├─ identifica o profissional pelo e-mail do JWT e confere se está ativo
     ├─ ist.rotear          → ist.rotas_cadastros · rotas_propostas · rotas_amostras
     │                        rotas_legislacoes · rotas_relatorios · rotas_historico
     ├─ ist.validar         validação dos dados (mesmas mensagens e formato da API Node anterior)
     ├─ ist.exigir_perfil   permissões por perfil (RNF001)
     └─ ist.traduzir_erro   erros do PostgreSQL (FK, UNIQUE, CHECK) → mensagens em português
   regras (esquema ist)
     ├─ avaliar, interpretar_resultado, converter_unidade, descrever_limite   motor de comparação (puras)
     ├─ avaliar_relatorio, buscar_criterio, avaliacoes_gravadas              avaliação de um relatório
     ├─ gerar_parecer                                                        texto sugerido do parecer
     ├─ mann_kendall, inclinacao_sen, normal_cdf                             estatística (puras)
     └─ serie, analisar, avaliar_historico, registrar_alertas                análise histórica e alertas
   tabelas: Row Level Security ativo e sem políticas → nada é acessível direto pela API REST

   database/01_schema.sql           modelo lógico literal
   database/02_extensoes.sql        alterações justificadas (E1–E7)
   database/03_indices.sql          índices
   database/04_seed_referencia.sql  legislações, ensaios e 661 critérios (gerado das listas)
   database/05_seed_demo.sql        dados fictícios de demonstração (gerado)
   database/06_seguranca.sql        E8 (e-mail único, senha local) e Row Level Security
   database/07_api_nucleo.sql       esquema ist, erros, contexto do usuário, validação, INSERT/UPDATE
   database/08_api_regras.sql       motor, parecer, estatística, histórico, demonstração, logins
   database/09_api_rotas.sql        rotas, função public.ist_api e permissões
```

## Login e permissões

1. A tela de login envia e-mail e senha ao **Supabase Auth**, que devolve um JWT de curta duração e um *refresh token*. O front renova a sessão sozinho antes de vencer.
2. Cada chamada à `ist_api` leva o JWT. O PostgREST valida a assinatura e expõe os dados do token em `request.jwt.claims`. A `ist_api` lê o e-mail e procura o **profissional ativo** com esse e-mail:
   - sem token: 401;
   - login sem profissional vinculado ou inativo: 403.
3. As ações sensíveis conferem o perfil: validar resultado (analista ou RT), manter critérios e legislações (gestor ou RT), aprovar ou devolver relatório (RT).
4. A senha nunca passa pelo banco da aplicação: fica no Supabase Auth. A troca de senha (**Alterar senha**) confere a atual e grava a nova no próprio Supabase Auth.

### Por que é seguro deixar a chave pública no navegador

A chave *anon* do Supabase é pública por definição: ela também fica no navegador no projeto *compras*. A proteção está em três camadas:
- **Login:** a `ist_api` só é executável pelo papel `authenticated`, ou seja, por quem fez login.
- **RLS nas tabelas:** todas têm Row Level Security sem políticas. Mesmo logado, ninguém lê ou grava uma tabela direto pela API REST; só pela `ist_api`, que aplica as regras.
- **Funções internas fechadas:** o esquema `ist` não é exposto e não tem permissão para os papéis da API.

Cada chamada à `ist_api` é **uma transação**: se qualquer passo falhar (validação, regra, restrição do banco), nada é gravado.

## Fluxo da avaliação (UC14)

1. A conferência envia as legislações e classes (até 3) → `contem` (com ordem e classe).
2. `POST /relatorios/:id/avaliar` → `ist.avaliar_relatorio`. Para cada legislação × resultado:
   - busca o critério da classe para o ensaio (origem da amostra primeiro, depois "qualquer origem");
   - aplica `ist.avaliar`: vigência → existência do critério → limite numérico → interpretação do resultado → conversão de unidade → comparação → alarme;
   - grava em `avaliacao_conformidade`, com o retrato do limite.
3. `ist.gerar_parecer` gera o texto sugerido; o RT edita e salva (`PUT /relatorios/:id/parecer`).
4. `POST /relatorios/:id/aprovar` (perfil RT) verifica as pendências e libera. Resultados e avaliação ficam bloqueados.

## Rotas da API (argumento `rota` da `ist_api`)

| Recurso | Rotas |
|---|---|
| Sessão | `GET /sessao` (profissional do login) |
| Clientes / pontos | `GET/POST /clientes`, `GET/PUT/DELETE /clientes/:id`, `GET/POST /pontos`, `GET/PUT/DELETE /pontos/:id` |
| Propostas | `GET/POST /propostas`, `GET/PUT/DELETE /propostas/:id` (com itens) |
| Amostras | `GET/POST /amostras`, `GET/PUT/DELETE /amostras/:id`, `PATCH /amostras/:id/status`, `GET /amostras/proximo-codigo` |
| Resultados | `POST /resultados`, `PUT/DELETE /resultados/:id`, `POST /resultados/:id/validacao` |
| Legislações | `GET/POST /legislacoes`, `GET /legislacoes/classes`, `GET/PUT /legislacoes/:id`, `POST /legislacoes/:id/classes`, `GET/POST /criterios`, `PUT/DELETE /criterios/:id` |
| Conferência | `GET/POST /relatorios`, `GET /relatorios/:id`, `PUT /relatorios/:id/legislacoes`, `POST /relatorios/:id/avaliar`, `PUT /relatorios/:id/parecer`, `POST /relatorios/:id/aprovar`, `POST /relatorios/:id/devolver` |
| Histórico | `GET /historico/ensaios?ponto=`, `GET /historico?ponto=&ensaio=&classe=&de=&ate=`, `POST /historico/alertas`, `GET /alertas`, `PATCH /alertas/:id` |
| Apoio | `GET /painel`, `/ensaios`, `/unidades`, `/celulas`, `/profissionais`, `/origens` |

Resposta: `{status, corpo}`. Os erros de negócio usam o SQLSTATE `PTnnn`, que o PostgREST converte no status HTTP `nnn`:
- a mensagem vai em `message`;
- a lista `[{campo, mensagem}]` vai em `details`.

Códigos usados:

| Código | Situação |
|---|---|
| 400 | Formato inválido |
| 401 | Sem login |
| 403 | Perfil sem permissão ou login não vinculado |
| 404 | Não encontrado |
| 409 | Conflito: duplicado, em uso ou relatório liberado |
| 422 | Validação ou regra de negócio |

## Execução local e testes

`npm start` sobe um servidor **local** (`src/`) que imita as partes do Supabase que o front usa, sobre o PostgreSQL embutido (PGlite) e as **mesmas funções SQL**:
- `/auth/v1/token`, `/auth/v1/user` e `/auth/v1/logout`;
- `/rest/v1/rpc/ist_api`;
- `/api/<rota>`, um atalho REST usado pelos testes.

Assim, o mesmo front funciona no computador e no GitHub Pages; só muda `public/js/config.js`. Localmente, as senhas ficam em `profissional.senha_hash` (scrypt); no Supabase, no Supabase Auth.

Os testes rodam contra esse servidor e contra as funções SQL diretamente:

| Teste | Cobre |
|---|---|
| Regras | Motor, parecer e estatística |
| Integração | Todas as rotas, permissões e RLS |
| Navegador | Login e fluxo completo |

## Por que esta stack

- **Supabase (PostgreSQL + Auth + API REST):** igual ao projeto *compras*. Não há servidor para manter, o plano gratuito basta para o protótipo, e o login é pronto. O modelo usa tipos DECIMAL, CHECK, FK compostas e `UNIQUE NULLS NOT DISTINCT`, recursos nativos do PostgreSQL.
- **Regras no banco (PL/pgSQL):** a avaliação regulatória precisa ser confiável e rastreável. Executada no banco, numa transação, ela não pode ser alterada pelo navegador. As funções puras (`avaliar`, `mann_kendall`…) são testadas isoladamente.
- **GitHub Pages:** hospedagem gratuita do front, publicada a cada push.
- **Front sem etapa de build:** módulos ES nativos, sem framework. A CSP proíbe scripts inline, e todo dado do banco entra na tela por `textContent`.
- **PGlite no desenvolvimento:** executa o mesmo SQL sem instalar nada. Os testes usam um banco novo em memória a cada execução.

## Estrutura de pastas

```
database/   scripts SQL (01–09) e fontes/ (texto extraído das listas do UltraLIMS)
supabase/   scripts empacotados para o SQL Editor do Supabase (npm run supabase:sql)
docs/       documentação (este arquivo, requisitos, regras, dicionário, decisões, testes)
public/     front (index.html, css/, js/config.js, js/api.js, js/ui.js, js/app.js, js/views/*)
scripts/    db-reset, definir-senha, gerar-supabase, gerar-seed-referencia, gerar-seed-demo, gerar-dicionario
src/        servidor local (imitação do Supabase): app, server, config, db, services/autenticacao
tests/      unit/ (funções SQL), integration/, e2e/, helpers.js e regras-sql.js
.github/    workflows: pages.yml (front) e banco.yml (instalar/atualizar o banco no Supabase)
```

## Evolução sugerida

- SSO institucional (o Supabase Auth aceita provedores externos) e auditoria de quem alterou o quê.
- Tela de cadastro de profissionais com criação do login (exige uma Edge Function com a chave de serviço).
- Importação dos resultados exportados pelo UltraLIMS (o RF-04 cita "base de resultados exportada do UltraLIMS") e envio do relatório ao PRL.
- Cadastro dos limites da CONAMA 430/357/396/420 e das CONSEMA a partir do texto legal, com vigência.
- Avaliação de VMP condicionais por eficiência de remoção (exige resultado do afluente, que o modelo ainda não tem).
