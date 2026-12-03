# IST Ambiental — Conformidade de águas e efluentes

Protótipo full stack de apoio à **conferência, avaliação regulatória e parecer técnico** de amostras de águas e efluentes do Instituto SENAI de Tecnologia Ambiental (Blumenau/SC). Projeto Aplicado I — UniSENAI, turma 2026/2.

O sistema compara automaticamente cada resultado de ensaio com os limites da legislação, da classe e da origem da amostra escolhidas (até três legislações). Cada classificação é registrada de forma rastreável e o parecer é sugerido no padrão do laboratório. A análise histórica do ponto de coleta identifica tendência, recorrência e desvios.

> **Dados de demonstração fictícios.** Clientes, pontos, profissionais e resultados são inventados e marcados [DEMO]. Os limites legais vêm **só** das listas do UltraLIMS fornecidas pelo IST (GM/MS 888 e SES 1468) e, para CONAMA 430 e CONSEMA 299, dos valores numéricos visíveis na captura de tela da conferência.

## Executar

Requisitos: **Node.js 20 ou superior**. Não é preciso instalar banco: por padrão o sistema usa o PostgreSQL embutido (PGlite).

```bash
npm install
cp .env.example .env     # troque SENHA_INICIAL: é a senha dos usuários de demonstração
npm start                # http://localhost:3000 — no primeiro uso, cria o banco e carrega os dados
```

Para recriar o banco do zero (estrutura + referência + demonstração):

```bash
npm run db:reset                 # ou: npm run db:reset -- --sem-demo
```

### Login

O sistema abre na **tela de login**. O acesso é pelo e-mail do profissional e uma senha. A senha é gravada só como hash (scrypt). As permissões de cada perfil são verificadas no servidor.

| E-mail | Profissional | Perfil |
|---|---|---|
| d005@exemplo.demo | Ricardo Demo Alves | Responsável técnico (aprova relatórios) |
| d003@exemplo.demo | Carla Demo Souza | Analista (valida resultados) |
| d004@exemplo.demo | Diego Demo Martins | Analista |
| d006@exemplo.demo | Fernanda Demo Costa | Gestora da qualidade (mantém critérios) |
| d002@exemplo.demo | Bruno Demo Lima | Recepção |
| d001@exemplo.demo | Ana Demo Ribeiro | Atendimento |

- **Primeira senha:** os profissionais sem senha recebem a de `SENHA_INICIAL` quando o servidor inicia.
- **Trocar a senha:** cada um pode trocar a sua pelo botão **Alterar senha**, no topo da tela.
- **Definir ou redefinir a senha de alguém:**

  ```bash
  npm run senha -- d005@exemplo.demo NovaSenha123   # usa o mesmo banco do servidor (DATABASE_URL ou PGlite)
  npm run senha -- --listar                          # quem tem e quem ainda não tem senha
  ```

- **Segurança:** após 10 tentativas erradas, o e-mail fica bloqueado por 15 minutos. A sessão dura 12 horas e cai se a senha for trocada ou o profissional for desativado.

### Usar um PostgreSQL real (opcional)

```bash
cp .env.example .env             # defina DATABASE_URL=postgres://usuario:senha@host:5432/ist_ambiental
npm run db:reset
npm start
```

Ou rode os scripts diretamente, na ordem: `psql -f database/01_schema.sql -f database/02_extensoes.sql -f database/03_indices.sql -f database/04_seed_referencia.sql -f database/05_seed_demo.sql -f database/06_seguranca.sql`. O `db:reset` faz isso e, em seguida, avalia os relatórios já liberados da demonstração e registra os alertas históricos usando o próprio motor do sistema.

## Publicar na internet

O sistema publicado tem três partes:

| Parte | Onde | Configuração |
|---|---|---|
| Banco de dados | **Supabase** (PostgreSQL) | `DATABASE_URL` |
| API (servidor Node) | **Render**, plano gratuito | [render.yaml](render.yaml) |
| Front (telas) | **GitHub Pages** | [.github/workflows/pages.yml](.github/workflows/pages.yml) |

O front no GitHub Pages é só HTML, CSS e JavaScript. Quem acessa o banco e aplica as regras (avaliação, parecer, permissões) é a API, que precisa de um servidor Node. Por isso ela fica no Render.

**1. Supabase (banco)**
1. Crie um projeto em [supabase.com](https://supabase.com):
   - **Região:** East US (North Virginia), a mesma da API no Render.
   - **Senha do banco:** anote. Prefira só letras e números, assim ela não precisa ser codificada na URL.
   - **Data access:** desmarque **Enable Data API**. O sistema não usa essa API, porque tudo passa pela API no Render. Se deixar ligada, mantenha "Grant API access to new tables automatically" desmarcado.
2. Clique em **Connect** e copie a URI da opção **Session pooler** (porta 5432). Ela funciona em redes só IPv4, como a do Render.
3. Troque `[YOUR-PASSWORD]` pela senha do banco. Caracteres especiais vão codificados (ex.: `@` → `%40`).
4. Não é preciso rodar SQL. Na primeira inicialização, a API cria as tabelas e carrega os dados de referência e de demonstração.
5. Todas as tabelas ficam com Row Level Security ativo e sem políticas. Assim, a API REST pública do Supabase não acessa nada; só o servidor da aplicação acessa os dados.

**2. Render (API)**
1. Em [render.com](https://render.com), escolha **New → Blueprint** e conecte este repositório. O Render lê o `render.yaml`.
2. Informe:
   - `DATABASE_URL`: a URI do Supabase;
   - `SENHA_INICIAL`: a primeira senha dos usuários de demonstração, com pelo menos 8 caracteres.
   - `SESSION_SECRET` é gerado automaticamente.
3. A API fica em `https://ist-ambiental-api.onrender.com`. Confira em `/api/saude`.
4. No plano gratuito, a API "dorme" após 15 minutos sem uso. O primeiro acesso depois disso leva cerca de 1 minuto, e a tela de login avisa.

**3. GitHub Pages (front)**
1. Em **Settings → Secrets and variables → Actions → Variables**, a variável `API_URL` deve ter o endereço da API (ex.: `https://ist-ambiental-api.onrender.com`).
2. Em **Settings → Pages → Source**, escolha **GitHub Actions**.
3. Cada push na `main` publica o front em `https://olliveira-gabriel.github.io/ist/`.

Se o endereço do front mudar, ajuste `CORS_ORIGINS` no Render. Se o endereço da API mudar, ajuste `API_URL` no GitHub.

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
npm test                 # unitários + integração (PGlite em memória)
npm run test:e2e         # navegador (requer Chrome/Chromium; ajuste CHROME_PATH)
TEST_DATABASE_URL=postgres://... npm run test:integration   # integração num PostgreSQL real (o banco é recriado)
```

Resultado atual: **55/55** em `npm test` (incluindo 8 testes de login) e **5/5** no navegador. A integração também foi validada no PostgreSQL 16. Detalhes em [docs/relatorio-de-testes.md](docs/relatorio-de-testes.md).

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
database/  01_schema.sql (modelo lógico) · 02_extensoes.sql (E1–E7) · 03_indices.sql · 04_seed_referencia.sql · 05_seed_demo.sql · 06_seguranca.sql (E8 e RLS) · fontes/
src/       app.js · server.js · config.js · db/ · middleware/ · routes/ · services/
public/    index.html · css/ · js/ (SPA sem build; js/config.js = endereço da API)
scripts/   db-reset · definir-senha · gerar-seed-referencia · gerar-seed-demo · gerar-dicionario
.github/   workflows/pages.yml (publica o front no GitHub Pages)
tests/     unit/ · integration/ · e2e/
docs/      documentação
```

## Limitações conhecidas

- **Login:**
  - não há recuperação de senha por e-mail: a senha é redefinida por quem administra o sistema (`npm run senha`);
  - novos profissionais são cadastrados direto no banco;
  - o limite de tentativas fica na memória do servidor e zera quando ele reinicia.
- **Limites cadastrados só para GM/MS 888 e SES 1468** (listas do UltraLIMS) e para alguns VMP da CONAMA 430 e da CONSEMA 299 tirados da captura de tela. As demais legislações citadas pelo IST estão cadastradas **sem critérios**. Vigência e limites de alarme não foram fornecidos.
- 23 linhas das listas com **máximo = 0** foram descartadas, porque o significado é ambíguo. Esses ensaios aparecem como "Não avaliado".
- VMP condicionais (eficiência de remoção) ficam **inconclusivos**: avaliá-los exige o resultado do afluente.
- Parâmetros da análise histórica (mínimo de pontos, α, z, recorrência) são **propostas da equipe**, configuráveis em `.env`, e precisam ser validados com o IST.
- Fora do MVP: integração com o UltraLIMS, envio ao PRL e assinatura ICP-Brasil, notificação externa de alertas, tela de cadastro de legislação (a API existe).
