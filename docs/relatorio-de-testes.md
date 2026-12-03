# Relatório de testes

Execução em 03/12/2026 (Node.js 22, Windows), depois da mudança para o modelo GitHub Pages + Supabase. Nessa mudança, as regras de negócio passaram para funções SQL no banco.

| Suíte | Banco | Testes | Resultado |
|---|---|---|---|
| Regras (`tests/unit`): motor, parecer e estatística, chamando as **funções SQL** | PGlite em memória | 23 | ✅ 23/23 |
| Integração (`tests/integration`): rotas da `ist_api`, login, permissões e RLS | PGlite em memória | 34 | ✅ 34/34 |
| Ponta a ponta no navegador (`tests/e2e`): login e fluxo completo | PGlite em memória + Google Chrome | 5 | ✅ 5/5 |
| **Total** | | **62** | **✅ 62/62** |

Os bancos de teste são criados do zero com os **mesmos scripts SQL da entrega** (`database/01` a `09`).

A instalação no Supabase também foi simulada: os scripts da pasta `supabase/` foram executados em ordem num banco novo, com os papéis `anon` e `authenticated` do Supabase. Resultado:
- usuário logado chama a `ist_api`;
- visitante sem login não chama;
- ninguém lê tabelas nem funções internas diretamente.

Antes da mudança, a mesma suíte de integração foi validada também num PostgreSQL 16 real.

## Cobertura dos itens exigidos no roteiro

| Item exigido | Testes que o comprovam |
|---|---|
| Criação e consulta de registros | cliente (cria/consulta/altera), ponto, proposta com itens, amostra, resultados; e2e "cadastro de cliente pela interface" |
| Atualização e exclusão, quando permitidas | cliente alterado e excluído; cliente com amostras **não** excluído; proposta excluída; critério incluído e excluído |
| Integridade dos relacionamentos | CASCADE ponto→cliente; FK composta CONTEM→classe da legislação; critério usado não pode ser excluído; classe em uma só legislação (E4) |
| Validação de campos obrigatórios | 422 com `detalhes` por campo (razão social, e-mail); conclusão vazia; formulário na interface marca o campo |
| Funcionamento das chaves estrangeiras | inserção direta com ponto inexistente → erro 23503; exclusão de registro em uso → 409 |
| Registro de resultados laboratoriais | numérico, "<LQ" (operador e valor gravados), "Ausente/Presente"; texto inválido recusado |
| Comparação com critérios regulatórios | faixa (pH), máximo único (metais), abaixo do LQ, ">X", qualitativos, conversão µg/L↔mg/L, VMP condicional, alarme, vigência — **critério de aceite do RF-04** |
| Tratamento de resultados sem critério | "Não avaliado" (nunca "conforme"); parecer informa "Sem critério aplicável…" ou "Não foi possível realizar a avaliação" |
| Consulta do histórico | série ordenada, filtro de período, tendência, desvio, recorrência, mudança; ponto com 1 amostra sem conclusões; registro de alertas sem duplicar |
| Navegação entre as telas | e2e abre as 17 rotas da interface e verifica título e ausência de erro |
| Integração frontend, backend e banco | e2e: conferência → avaliação → parecer sugerido → aprovação pelo RT → relatório emitido, conferindo o status gravado no banco |

## Lista de testes

**Unitários**
- interpreta resultados com vírgula, operador e qualitativos
- faixa de aceitação (pH 6 a 9): limites inclusivos
- valor máximo único (metais): igual ao máximo atende, acima não atende
- resultado abaixo do LQ
- resultado acima da faixa de trabalho (">")
- sem critério aplicável: nunca conforme, sempre NAO_AVALIADO
- critério sem limite numérico (condicional) fica inconclusivo
- conversão de unidade exata (µg/L ↔ mg/L) e unidade incompatível
- resultados qualitativos (ausência/presença em 100 mL)
- limites de alarme marcam resultado conforme próximo do limite
- vigência da legislação na data de referência
- texto do limite no estilo do UltraLIMS
- parecer: todos atendem; exceção de um parâmetro (slide "Expectativa"); várias legislações; nenhum critério aplicável
- Mann-Kendall (crescente, decrescente, constante); inclinação de Sen
- histórico: insuficiente; tendência + desvio + recorrência + mudança; "<LQ" fora das estatísticas; série estável sem alerta

**Integração (API + banco)**
- banco: povoamento de todas as 21 tabelas; FK; CHECK e UNIQUE; classe em uma só legislação
- cadastros: obrigatórios/formato; cliente CRUD e CNPJ único; ponto (coordenadas, unicidade, filtro); exclusão protegida e CASCADE; proposta com itens
- fluxo: recebimento antes da coleta; lançamento de resultados; regras de seleção de legislações; avaliação gravada com rastreabilidade; validação por perfil; aprovação com pendências; bloqueio após liberação
- critérios: conversão de unidade na demonstração; cadastro com perfil e coerência; exclusão bloqueada se usado
- histórico: série e alertas; período e limitação; ponto com uma amostra; alertas idempotentes
- API: painel, saúde, 404, id inválido, SPA, cabeçalhos de segurança; JSON malformado

**Ponta a ponta (navegador)**
- todas as telas abrem sem erro
- cadastro de cliente pela interface valida campos e grava no banco
- fluxo de conferência: avaliar, gerar parecer, aprovar e emitir relatório
- análise histórica desenha gráfico e lista padrões

## Defeitos encontrados e corrigidos durante os testes

| Defeito | Causa | Correção |
|---|---|---|
| "Cor aparente 4 Pt/Co" marcado como não atende (máx. 15) | O PGlite ignorava os conversores de tipo quando criado sem pasta: o DECIMAL chegava como texto e era comparado como texto | Opções passadas como 1º argumento e em cada consulta de transação (`src/db/index.js`) |
| Datas exibidas com 3 h de diferença | O mesmo problema convertia TIMESTAMP para o fuso local | Idem: TIMESTAMP devolvido como texto ISO, sem fuso |
| Seletor de profissional vazio | `replaceChildren` recebia um array, que virava texto | Uso de espalhamento (`...lista`) em `app.js` |
| Servidor não iniciava com banco em disco novo | O PGlite não cria a pasta-pai | `mkdirSync` recursivo antes de abrir |
| p-valor de Mann-Kendall levemente acima de 1 | Erro numérico da aproximação da normal | Limitado ao intervalo [0, 1] |
| Tabela de conferência cortada com duas legislações | Duas colunas por legislação | VMP e situação unidos numa coluna por legislação |

## Desempenho medido (dados de demonstração, PGlite)

Avaliação de uma amostra com 14 resultados × 2 legislações (28 comparações, com gravação): 0,03–0,06 s. Histórico de 10 pontos com análise: 0,01 s. Listagem de 661 critérios: 0,05 s. Painel: 0,01 s.

## Não testado

- Firefox e Safari (só Chrome, no e2e).
- Auditoria automática de acessibilidade (WCAG).
- Carga com volume real de produção (milhares de amostras por ponto).
