# Arquitetura

## Visão geral

```
Navegador (SPA sem build: HTML + CSS + ES modules)
   │  fetch JSON  (cabeçalho Authorization: Bearer <token> obtido no login)
   ▼
Node.js + Express 5  ── src/app.js
   ├─ routes/        validação (zod), perfis, HTTP  ── autenticacao, cadastros, propostas, amostras, legislacoes, relatorios, historico
   ├─ services/      regras de negócio
   │    ├─ regras-avaliacao.js   motor de comparação (funções puras, sem banco)
   │    ├─ avaliacao.js          busca o critério aplicável, avalia e grava (transação)
   │    ├─ parecer.js            texto sugerido do parecer
   │    ├─ estatistica.js        Mann-Kendall, Sen, média/desvio (puras)
   │    ├─ historico.js          série por ponto/ensaio, análise e alertas
   │    └─ autenticacao.js       hash scrypt da senha, token de sessão (HMAC) e limite de tentativas
   ├─ middleware/erros.js        traduz erros do PostgreSQL (FK, UNIQUE, CHECK) em mensagens
   └─ db/                        conexão (pg ou PGlite) e criação do esquema
   ▼
PostgreSQL  (PGlite embutido por padrão · PostgreSQL 16+ com DATABASE_URL)
   database/01_schema.sql      modelo lógico literal
   database/02_extensoes.sql   alterações justificadas (E1–E7)
   database/03_indices.sql     índices
   database/04_seed_referencia.sql  legislações, ensaios e 661 critérios (gerado das listas)
   database/05_seed_demo.sql   dados fictícios de demonstração (gerado)
   database/06_seguranca.sql   credenciais (E8) e Row Level Security (idempotente)
```

## Login e sessão

1. A tela de login envia e-mail e senha para `POST /api/auth/login`. O servidor confere o hash scrypt (`profissional.senha_hash`) e devolve um token assinado com HMAC-SHA256 (`SESSION_SECRET`), válido por 12 horas.
2. O front guarda o token e o envia em toda requisição (`Authorization: Bearer`). Sem token válido, a API responde 401 e o front volta para a tela de login.
3. O token contém uma impressão da senha atual. Trocar a senha (`PUT /api/auth/senha`) ou desativar o profissional invalida as sessões abertas.
4. Rotas públicas: `/api/saude` e `/api/auth/login`. As demais exigem login, e as ações sensíveis também exigem o perfil (RNF001).

## Publicação

| Parte | Onde |
|---|---|
| Banco | Supabase (PostgreSQL), via `DATABASE_URL` (Session pooler, SSL) |
| API | Render (`render.yaml`) |
| Front | GitHub Pages (`.github/workflows/pages.yml`) |

No GitHub Pages, o front fala com a API em outro domínio. Por isso:
- o workflow grava a URL da API em `public/js/config.js`;
- a API libera esse domínio em `CORS_ORIGINS`.

Localmente, o próprio Express entrega o front e a API no mesmo endereço.

## Por que esta stack

O projeto ainda não tinha stack definida, e a equipe pediu Node.js.

- **Node.js + Express:** API simples, amplamente conhecida, adequada a um protótipo acadêmico.
- **PostgreSQL:** tipos DECIMAL, CHECK, FK compostas e `UNIQUE NULLS NOT DISTINCT`, todos usados pelo modelo. O **PGlite** (PostgreSQL compilado para WebAssembly) executa o **mesmo SQL** sem instalar servidor nenhum, o que facilita a avaliação. Com `DATABASE_URL`, o sistema usa um PostgreSQL real. Os testes de integração passam nos dois.
- **Frontend sem etapa de build:** módulos ES nativos servidos pelo próprio Express, sem framework. Menos dependências e execução com um único `npm start`. A CSP proíbe scripts inline, e todo dado do banco entra na tela por `textContent`.
- **Regras isoladas:** `regras-avaliacao.js` e `estatistica.js` não dependem de banco nem de HTTP. São as partes mais críticas e podem ser testadas e revisadas separadamente.

## Fluxo da avaliação (UC14)

1. A conferência envia as legislações e classes (até 3) → `contem` (com ordem e classe).
2. `POST /api/relatorios/:id/avaliar`: numa **transação**, para cada legislação × resultado, o sistema:
   - busca o critério da classe para o ensaio (origem da amostra primeiro, depois "qualquer origem");
   - aplica `avaliar()`: vigência → existência do critério → limite numérico → interpretação do resultado → conversão de unidade → comparação → alarme;
   - grava em `avaliacao_conformidade`, com o retrato do limite.
3. `parecer.js` gera o texto sugerido; o RT edita e salva (`PUT /parecer`).
4. `POST /aprovar` (perfil RT) verifica as pendências e libera; resultados e avaliação ficam bloqueados.

## Principais rotas da API (`/api`)

| Recurso | Rotas |
|---|---|
| Clientes / pontos | `GET/POST /clientes`, `GET/PUT/DELETE /clientes/:id`, `GET/POST /pontos`, `GET/PUT/DELETE /pontos/:id` |
| Propostas | `GET/POST /propostas`, `GET/PUT/DELETE /propostas/:id` (com itens) |
| Amostras | `GET/POST /amostras`, `GET/PUT/DELETE /amostras/:id`, `PATCH /amostras/:id/status`, `GET /amostras/proximo-codigo` |
| Resultados | `POST /resultados`, `PUT/DELETE /resultados/:id`, `POST /resultados/:id/validacao` |
| Legislações | `GET/POST /legislacoes`, `GET /legislacoes/classes`, `GET/PUT /legislacoes/:id`, `POST /legislacoes/:id/classes`, `GET/POST /criterios`, `PUT/DELETE /criterios/:id` |
| Conferência | `GET/POST /relatorios`, `GET /relatorios/:id`, `PUT /relatorios/:id/legislacoes`, `POST /relatorios/:id/avaliar`, `PUT /relatorios/:id/parecer`, `POST /relatorios/:id/aprovar`, `POST /relatorios/:id/devolver` |
| Histórico | `GET /historico/ensaios?ponto=`, `GET /historico?ponto=&ensaio=&classe=&de=&ate=`, `POST /historico/alertas`, `GET /alertas`, `PATCH /alertas/:id` |
| Apoio | `GET /painel`, `/ensaios`, `/unidades`, `/celulas`, `/profissionais`, `/origens`, `/saude` |

Erros: `{ erro, detalhes? }`. Códigos usados: 400 formato, 401 sem identificação, 403 perfil, 404, 409 conflito (duplicado, em uso, relatório liberado), 422 validação/regra.

## Estrutura de pastas

```
database/   scripts SQL (01–05) e fontes/ (texto extraído das listas do UltraLIMS)
docs/       documentação (este arquivo, requisitos, regras, dicionário, decisões, testes)
public/     frontend (index.html, css/, js/api.js, js/ui.js, js/app.js, js/views/*)
scripts/    db-reset, gerar-seed-referencia, gerar-seed-demo, gerar-dicionario
src/        backend (app, server, config, db, middleware, routes, services)
tests/      unit/, integration/, e2e/ e helpers.js
```

## Evolução sugerida

- Autenticação real (tabela de credenciais com hash ou SSO SENAI) e auditoria de quem alterou o quê.
- Importação dos resultados exportados pelo UltraLIMS (o RF-04 cita "base de resultados exportada do UltraLIMS") e envio do relatório ao PRL.
- Cadastro dos limites da CONAMA 430/357/396/420 e das CONSEMA a partir do texto legal, com vigência.
- Avaliação de VMP condicionais por eficiência de remoção (exige resultado do afluente, que o modelo ainda não tem).
