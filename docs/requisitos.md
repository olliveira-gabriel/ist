# Requisitos funcionais e não funcionais

**Prioridade** (MoSCoW, como na Entrega 02): Must, Should, Could, Won't (fora do MVP).
**Situação:** ✅ implementado e testado · ◐ parcial · ✗ não implementado.
A lista completa da equipe (planilha `Requisitos_IST_Ambiental`) não foi fornecida. Estes requisitos derivam da Entrega 02, dos casos de uso e da apresentação do IST. O **RF-04 da equipe** (ficha estruturada) corresponde aqui a RF023–RF026.

## Requisitos funcionais

### Gerenciamento de clientes (UC01)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF001 | Cadastrar cliente | Registrar razão social (obrigatória), CNPJ, e-mail e telefone. | Must | Grava com dados válidos; razão social vazia, e-mail inválido ou CNPJ repetido mostram mensagem no campo. | ✅ |
| RF002 | Consultar clientes | Listar e buscar por razão social ou CNPJ; ver pontos e propostas do cliente. | Must | Busca parcial retorna os clientes; o detalhe mostra pontos e propostas. | ✅ |
| RF003 | Alterar/excluir cliente | Editar dados; excluir só sem amostras vinculadas. | Should | Cliente com amostras: exclusão recusada com mensagem; sem amostras: excluído. | ✅ |

### Gerenciamento de pontos de coleta (UC02)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF004 | Cadastrar ponto | Código (único por cliente), nome, descrição, coordenadas, bairro, cidade, UF, ativo. | Must | Coordenadas fora da faixa e código repetido no cliente são recusados. | ✅ |
| RF005 | Consultar pontos | Listar por cliente, com quantidade de amostras e atalho para o histórico. | Must | Filtro por cliente retorna só os pontos dele. | ✅ |
| RF006 | Alterar/inativar/excluir ponto | Editar e inativar; excluir só sem amostras. | Should | Ponto com amostras não é excluído. | ✅ |

### Gerenciamento de propostas (UC06, UC08)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF007 | Elaborar proposta | Número, cliente, vigência, observações e itens (ensaio, quantidade, frequência, prazo). | Must | Grava proposta e itens numa transação; fim < início ou quantidade ≤ 0 são recusados. | ✅ |
| RF008 | Acompanhar proposta | Status: em elaboração, enviada, aprovada, recusada, encerrada; filtrar por status. | Should | Proposta encerrada não pode ser alterada. | ✅ |
| RF009 | Excluir proposta | Só em elaboração ou recusada. | Could | Proposta aprovada: exclusão recusada. | ✅ |

### Gerenciamento de amostras (UC07, UC09, UC10)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF010 | Registrar amostra | Código interno (único), código do cliente, ponto, origem/matriz, coleta, recebimento, temperaturas, condição climática, observação. | Must | Recebimento antes da coleta é recusado; código interno sugerido automaticamente. | ✅ |
| RF011 | Acompanhar status | Alterar status (coletada → recebida → liberada → em ensaio → em conferência → concluída). | Must | Status inválido recusado; abrir o relatório move para "em conferência"; liberar move para "concluída". | ✅ |
| RF012 | Consultar amostras | Filtrar por status e buscar por código, cliente ou ponto; ver resultados e relatórios. | Must | Lista com resultados validados/total. | ✅ |

### Gerenciamento de ensaios (UC03, UC04)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF013 | Manter ensaios | Código UltraLIMS (único), descrição, tipo, unidade de trabalho, ativo. | Must | 324 ensaios carregados das listas; cadastro e edição pela tela. | ✅ |
| RF014 | Consultar unidades, células e profissionais | Tabelas de apoio. | Should | Exibidas na tela "Ensaios e equipe". | ✅ (consulta) |

### Registro de resultados (UC12, UC13)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF015 | Lançar resultado | Ensaio, resultado ("7,91", "<5,00", "Ausente"), LQ, LD, lote, datas, célula, analista. O sistema interpreta operador e valor. | Must | "<0,01" grava operador `<` e valor 0,01; texto não numérico recusado; LD > LQ recusado. | ✅ |
| RF016 | Validar resultado | Validar, reprovar ou reabrir; validação em lote dos pendentes. | Must | Sem perfil: 401; perfil de recepção: 403; analista/RT: aceito. | ✅ |
| RF017 | Proteger resultado emitido | Resultado usado em relatório liberado não é alterado, excluído nem reaberto. | Must | Tentativas retornam 409. | ✅ |

### Legislações e critérios (UC05)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF018 | Consultar legislações e critérios | Legislações com órgão, vigência, classes e quantidade de critérios; critérios filtrados por legislação, origem e ensaio, com o texto do limite e a fonte. | Must | 661 critérios consultáveis; legislações sem critérios aparecem marcadas. | ✅ |
| RF019 | Manter critérios | Incluir, alterar e excluir critério (classe, ensaio, origem, unidade, mín./máx., alarmes, texto, pareceres). | Must | Só gestor da qualidade/RT; mín. > máx. recusado; duplicado recusado; critério já usado não pode ser excluído. | ✅ |
| RF020 | Importar listas do UltraLIMS | Gerar a carga de critérios a partir das listas "Ensaios da Legislação", com relatório de descartes e conflitos. | Should | `npm run db:seed-referencia` gera o SQL e `docs/importacao-listas.md`. | ✅ (script) |
| RF021 | Manter legislações e classes | Incluir/alterar legislação (vigência) e classes. | Should | API disponível com perfil; tela de inclusão de legislação ainda não existe. | ◐ |

### Avaliação automática dos resultados (UC14 — RF-04 da equipe)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF022 | Selecionar legislações | Até 3 legislações, cada uma com sua classe, por amostra (relatório). | Must | 4 legislações, legislação repetida ou classe de outra legislação são recusadas. | ✅ |
| RF023 | Comparar com os limites | Comparar cada resultado com o critério de cada legislação/classe/origem (mínimo, máximo, faixa) e classificar como Atende, Não atende, Inconclusivo ou Não avaliado. | Must | 100% de acerto nos casos de teste: faixa (pH), máximo único (metais), abaixo do LQ (RF-04). | ✅ |
| RF024 | Tratar ausência de critério | Sem critério aplicável ou fora da vigência → "Não avaliado", nunca "conforme". | Must | Clorofila em água tratada → Não avaliado. | ✅ |
| RF025 | Tratar casos especiais | "<LQ", ">X", Ausente/Presente, conversão exata de unidade, VMP condicional, alarme. | Must | Casos cobertos por testes unitários (RN-AV-06 a 11). | ✅ |
| RF026 | Registrar avaliação rastreável | Gravar cada classificação com critério, limites, unidade, valor comparado, justificativa e data; mostrar "por quê?" e a origem do limite. | Must | 10 avaliações gravadas para 5 resultados × 2 legislações; retrato do limite preservado. | ✅ |
| RF027 | Visualizar a conferência | Tabela no formato do UltraLIMS (resultado, unidade, LQ, VMP e situação por legislação), resumo por situação e destaque das não conformidades. | Must | Tela de conferência. | ✅ |

### Parecer e relatórios (UC14–UC17)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF028 | Sugerir parecer | Gerar a conclusão no modelo do IST, com exceções, inconclusivos e parâmetros sem critério; indicar favorável/desfavorável. | Must | Cenário do slide gera "…exceto o parâmetro Nitrogênio Amoniacal." | ✅ |
| RF029 | Editar e salvar parecer | Conclusão (obrigatória) e diagnóstico/recomendações. | Must | Conclusão vazia é recusada. | ✅ |
| RF030 | Aprovar e liberar relatório | RT aprova; o sistema verifica pendências (validação, avaliação atualizada, conclusão). | Must | Pendências listadas; com sucesso: LIBERADO, emissão datada, amostra concluída. | ✅ |
| RF031 | Devolver para ajuste | RT registra a pendência e devolve. | Should | Status volta para "em elaboração", com a pendência no diagnóstico. | ✅ |
| RF032 | Consultar e emitir relatório | Listar relatórios por status e busca; visualização para impressão/PDF com resultados, VMP, situação, conclusão e RT. | Must | Impressão pelo navegador. | ✅ |
| RF033 | Assinar digitalmente e enviar pelo PRL | Integração com a plataforma PRL (ICP-Brasil). | Won't (MVP) | — | ✗ |

### Análise histórica e alertas (UC18, UC19)

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF034 | Consultar histórico | Série do ensaio no ponto, por período, comparada à legislação/classe escolhida; gráfico com o limite, tabela e situação de cada resultado. | Must | Série ordenada pela coleta; o gráfico marca os resultados fora do limite. | ✅ |
| RF035 | Identificar tendência | Mann-Kendall + inclinação de Sen, com mínimo de pontos. | Should | Série crescente da demonstração: p < 0,001 e alerta MÉDIA. | ✅ |
| RF036 | Identificar recorrência | Contar resultados fora do limite no período. | Must | 4 de 10 na demonstração; alerta ALTA. | ✅ |
| RF037 | Identificar desvio e mudança relevante | z do último resultado contra os anteriores; mudança atende ↔ não atende. | Should | z = 6,4 na demonstração; mudança testada. | ✅ |
| RF038 | Informar limitação | Sem dados suficientes: informar e não gerar conclusão. | Must | Ponto com 1 amostra: nenhuma tendência nem alerta, com mensagem. | ✅ |
| RF039 | Registrar e acompanhar alertas | Gravar alertas (sem duplicar), listar, marcar ciente/encerrado; exibir na conferência e no menu. | Must | Registro idempotente; contador no menu. | ✅ |
| RF040 | Notificar o RT | Envio de notificação (e-mail etc.) ao registrar alerta (UC19, passo 9). | Could | O alerta aparece no painel e no menu; não há envio externo. | ◐ |

### Painel

| Código | Nome | Descrição | Prioridade | Critério de aceitação | Situação |
|---|---|---|---|---|---|
| RF041 | Painel inicial | Indicadores, fila de conferência e não conformidades recentes. | Should | Contagens vindas do banco. | ✅ |
| RF042 | Integração com o UltraLIMS | Importar resultados exportados do UltraLIMS. | Won't (MVP) | — | ✗ |

## Requisitos não funcionais

| Código | Categoria | Requisito | Critério de aceitação / evidência | Situação |
|---|---|---|---|---|
| RNF001 | Segurança / acesso | Ações sensíveis restritas por perfil: validar resultado (analista/RT), manter critérios (gestor/RT), aprovar/devolver relatório (RT). | 401 sem login e 403 com perfil errado (testes). **Tela de login** com e-mail e senha (hash scrypt), sessão com token assinado e limite de tentativas. Testes de login, troca de senha e bloqueio. SSO institucional fica para produção. | ✅ |
| RNF002 | Segurança / entrada | Validação de todos os dados no servidor (zod); consultas SQL **parametrizadas**; textos exibidos via `textContent` (sem `innerHTML` com dados); cabeçalhos CSP, nosniff e X-Frame-Options; limite de 1 MB no corpo. | Testes de validação; CSP sem scripts inline. | ✅ |
| RNF003 | Integridade | PK, FK, UNIQUE, CHECK e NOT NULL no banco; operações compostas em **transação** (proposta+itens, avaliação, aprovação). | Testes de FK, CHECK e UNIQUE no banco. | ✅ |
| RNF004 | Rastreabilidade (ISO/IEC 17025) | Cada classificação liga-se ao critério e guarda o retrato do limite usado; relatório liberado fica imutável. | Testes RF026 e RF017. | ✅ |
| RNF005 | Desempenho | Avaliação de uma amostra (≈15 resultados × 3 legislações) em menos de 1 s; consultas de histórico e listas em menos de 500 ms com os dados de demonstração. | Medido: avaliação de 28 comparações em 0,03–0,06 s; histórico em 0,01 s; 661 critérios em 0,05 s. Índices em `03_indices.sql`. | ✅ |
| RNF006 | Usabilidade | Interface em português; situação com **ícone + texto + cor** (nunca só cor); mensagens de sucesso/erro; erros por campo; estados de carregamento e de lista vazia; confirmação de ações irreversíveis. | Teste e2e de validação de formulário. | ✅ |
| RNF007 | Responsividade | Uso de 360 px a telas largas; menu recolhível no celular; tabelas com rolagem horizontal. | Captura em 390 × 844. | ✅ |
| RNF008 | Manutenibilidade | Camadas separadas (rotas, serviços, regras puras, banco); regras de avaliação sem dependência de banco; parâmetros estatísticos em `.env`; scripts SQL versionados; dicionário gerado do banco. | Estrutura do repositório. | ✅ |
| RNF009 | Confiabilidade | Testes automatizados (unitários, integração e e2e) cobrindo os critérios de aceite do RF-04. | 51 testes passando em PGlite; integração também no PostgreSQL 16. | ✅ |
| RNF010 | Disponibilidade / implantação | Executa sem serviços externos: PostgreSQL embutido (PGlite) por padrão ou PostgreSQL real via `DATABASE_URL`; a aplicação recria o banco se estiver vazio. | Testado nos dois modos; dados persistem após reiniciar. | ✅ |
| RNF011 | Compatibilidade | Navegadores atuais (Chrome/Edge, Firefox, Safari): HTML, CSS e ES modules padrão, sem etapa de build. | Testado em Google Chrome (e2e). Firefox e Safari não testados. | ◐ |
| RNF012 | Acessibilidade | Rótulos associados aos campos, foco visível, navegação por teclado nas tabelas e no gráfico, `aria-live` nos avisos, gráfico com texto alternativo e tabela equivalente. | Revisão manual; auditoria automática não feita. | ◐ |
| RNF013 | Privacidade | Nenhum dado pessoal ou de cliente real dos arquivos de contexto no banco; dados de demonstração marcados. | `05_seed_demo.sql`. | ✅ |
