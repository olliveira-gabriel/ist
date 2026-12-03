#!/usr/bin/env node
/**
 * Gera docs/dicionario-de-dados.md a partir do banco IMPLEMENTADO (information_schema),
 * para que o dicionário nunca divirja do DDL. Descrições e origem de cada campo ficam abaixo.
 * Uso: node scripts/gerar-dicionario.js
 */
'use strict';
process.env.PGLITE_DIR = process.env.PGLITE_DIR || 'memory';
const fs = require('fs');
const path = require('path');
const { conectar, desconectar, query } = require('../src/db');
const { recriar } = require('../src/db/migrar');

const TABELAS = {
  cliente: ['Clientes/organizações atendidas.', {
    id_cliente: 'Identificador do cliente.', razao_social: 'Razão social ou nome empresarial.', cnpj: 'CNPJ (com pontuação). Único.',
    email: 'E-mail de contato (formato validado).', telefone: 'Telefone de contato.' }],
  matriz: ['Matriz analítica (ex.: Água - BNU, Efluente).', { id_matriz: 'Identificador.', nome_matriz: 'Nome da matriz. Único.' }],
  origem_amostra: ['Origem da amostra dentro da matriz (ex.: Água Tratada). Define quais critérios se aplicam.', {
    id_origem: 'Identificador.', descricao: 'Descrição da origem.', fk_matriz_id_matriz: 'Matriz a que a origem pertence.' }],
  ponto_coleta: ['Locais de coleta de cada cliente.', {
    id_ponto_coleta: 'Identificador.', codigo_ponto: 'Código do ponto (único por cliente).', nome_ponto: 'Nome do ponto.', descricao: 'Descrição do local.',
    latitude: 'Latitude em graus decimais (-90 a 90).', longitude: 'Longitude em graus decimais (-180 a 180).', ativo: 'Ponto ativo.',
    bairro: 'Bairro.', cidade: 'Cidade.', uf: 'Unidade federativa.', fk_cliente_id_cliente: 'Cliente dono do ponto (ON DELETE CASCADE, conforme o modelo lógico).' }],
  amostra: ['Amostra coletada, com condições de coleta, transporte e recebimento.', {
    id_amostra: 'Identificador.', codigo_interno: 'Código interno de rastreabilidade. Único.', codigo_externo: 'Código informado pelo cliente.',
    data_hora_coleta: 'Data e hora da coleta.', data_hora_recebimento: 'Data e hora do recebimento (≥ coleta).', temperatura_ambiente: 'Temperatura ambiente (°C).',
    temperatura_transporte: 'Temperatura de transporte (°C).', condicao_climatica: 'Condições climáticas na coleta.',
    status_amostra: 'COLETADA, RECEBIDA, LIBERADA, EM_ENSAIO, EM_CONFERENCIA, CONCLUIDA, PENDENTE, CANCELADA.', observacao: 'Observações (integridade, conservação).',
    fk_ponto_coleta_id_ponto_coleta: 'Ponto onde foi coletada.', fk_origem_amostra_id_origem: 'Origem da amostra (e, por ela, a matriz).' }],
  proposta_comercial: ['Propostas comerciais por cliente.', {
    id_proposta: 'Identificador.', numero_proposta: 'Número da proposta. Único.', data_inicio: 'Início da proposta.', data_fim: 'Fim/validade (≥ início).',
    status_proposta: 'EM_ELABORACAO, ENVIADA, APROVADA, RECUSADA, ENCERRADA.', observacoes: 'Finalidade, legislações aplicáveis e condições.', fk_cliente_id_cliente: 'Cliente.' }],
  item_proposta: ['Ensaios contratados em cada proposta.', {
    id_item_proposta: 'Identificador.', quantidade_prevista: 'Quantidade prevista (> 0).', frequencia: 'Frequência de atendimento.', prazo_previsto: 'Prazo previsto (texto, como no modelo lógico).',
    observacao: 'Observações.', status_item: 'PREVISTO, EM_EXECUCAO, CONCLUIDO, CANCELADO.', fk_proposta_comercial_id_proposta: 'Proposta (ON DELETE CASCADE).', fk_ensaio_id_ensaio: 'Ensaio contratado.' }],
  ensaio: ['Catálogo de ensaios (códigos do UltraLIMS).', {
    id_ensaio: 'Identificador.', codigo_ensaio: 'Código do ensaio no UltraLIMS. Único.', descricao: 'Descrição.', tipo_ensaio: 'Tipo/célula usual.',
    ativo: 'Ensaio ativo.', fk_unidade_medida_id_unidade_medida: 'Unidade de trabalho em que os resultados são expressos.' }],
  unidade_medida: ['Unidades de medida.', { id_unidade_medida: 'Identificador.', sigla: 'Sigla. Única.', nome: 'Nome por extenso.', ativo: 'Unidade ativa.' }],
  celula_realizacao: ['Células/setores que executam ensaios.', { id_celula: 'Identificador.', sigla: 'Sigla (FQ, ION, ME, MIC, TOX, AM). Única.', descricao: 'Descrição.', ativo: 'Célula ativa.' }],
  profissional: ['Profissionais e perfil de acesso.', {
    id_profissional: 'Identificador.', nome: 'Nome.', matricula: 'Matrícula. Única.', registro_profissional: 'Registro em conselho.', funcao: 'Função.',
    email: 'E-mail.', perfil_acesso: 'ATENDIMENTO, RECEPCAO, ANALISTA, RESPONSAVEL_TECNICO, GESTOR_QUALIDADE.', ativo: 'Profissional ativo.', senha_hash: 'E8 — Hash scrypt da senha de acesso (com sal). A senha nunca é gravada.' }],
  resultado_ensaio: ['Resultado de um ensaio em uma amostra.', {
    id_resultado: 'Identificador.', resultado_original: 'Texto como registrado (ex.: "7,91", "<5,00", "Ausente").',
    operador_resultado: 'Operador interpretado: =, <, >, <=, >= ("<" = abaixo do LQ); nulo para resultado qualitativo.',
    valor_numerico: 'Valor numérico interpretado (para "<LQ", o próprio LQ).', limite_quantificacao: 'LQ do método.', limite_deteccao: 'LD do método (≤ LQ).',
    lote: 'Lote analítico.', data_inicio_ensaio: 'Início do ensaio (data de referência da vigência).', data_conclusao_ensaio: 'Conclusão do ensaio.',
    status_resultado: 'LANCADO, VALIDADO, REPROVADO.', fk_ensaio_id_ensaio: 'Ensaio.', fk_amostra_id_amostra: 'Amostra.',
    fk_celula_realizacao_id_celula: 'Célula que executou.', fk_profissional_id_profissional: 'Analista.' }],
  relatorio: ['Relatório de ensaio da amostra (conferência, parecer e liberação).', {
    id_relatorio: 'Identificador.', numero_relatorio: 'Número (R-AAAA-NNNN). Único.', data_inicio: 'Abertura.', data_conclusao: 'Conclusão.',
    data_validade_analise: 'Validade da análise.', data_conferencia: 'Data da conferência/aprovação.', data_emissao: 'Data de emissão.',
    conclusao_geral: 'Conclusão (parecer) da amostra.', diagnostico: 'Diagnóstico/recomendações e pendências.',
    status_aprovacao: 'PENDENTE, APROVADO, REPROVADO.', status_relatorio: 'EM_ELABORACAO, CONFERIDO, LIBERADO, CANCELADO.',
    fk_amostra_id_amostra: 'Amostra.', fk_cliente_id_cliente: 'Cliente destinatário ("Cliente Resultado" do UltraLIMS).', fk_profissional_id_profissional: 'Responsável técnico que aprovou.' }],
  legislacao: ['Normas e legislações.', {
    id_legislacao: 'Identificador.', nome_legislacao: 'Nome. Único.', numero_legislacao: 'Número.', descricao: 'Descrição/observações.',
    data_inicio_vigencia: 'Início da vigência (nulo = não informado).', data_fim_vigencia: 'Fim da vigência (nulo = vigente).' }],
  orgao_emissor: ['Órgão emissor (FK em ORGAO_EMISSOR, como no modelo lógico).', {
    id_orgao: 'Identificador.', sigla: 'Sigla.', nome: 'Nome.', fk_legislacao_id_legislacao: 'Legislação emitida (ON DELETE RESTRICT).' }],
  classe_legislacao: ['Classes de enquadramento de cada legislação.', { id_classe_legislacao: 'Identificador.', nome_classe: 'Nome da classe.', descricao: 'Descrição.' }],
  legislacao_classe_possui: ['Associação legislação × classe. E4: cada classe pertence a uma única legislação.', {
    fk_legislacao_id_legislacao: 'Legislação.', fk_classe_legislacao_id_classe_legislacao: 'Classe (única nesta tabela).' }],
  criterio_regulatorio: ['Limite de um ensaio numa classe (e origem) de legislação.', {
    id_criterio: 'Identificador.', valor_min_permitido: 'Mínimo permitido (nulo = sem mínimo).', valor_max_permitido: 'Máximo permitido (nulo = sem máximo).',
    valor_min_alarme: 'Mínimo de alarme (opcional).', valor_max_alarme: 'Máximo de alarme (opcional).', texto_detalhado: 'Fonte do limite / texto do critério condicional.',
    parecer_favoravel: 'Texto opcional para o parecer quando atende.', parecer_desfavoravel: 'Texto opcional para o parecer quando não atende.',
    fk_classe_legislacao_id_classe_legislacao: 'Classe da legislação.', fk_ensaio_id_ensaio: 'E1 — Ensaio a que o limite se aplica.',
    fk_unidade_medida_id_unidade_medida: 'E2 — Unidade do limite.', fk_origem_amostra_id_origem: 'E3 — Origem da amostra (nulo = qualquer origem).' }],
  contem: ['Legislações escolhidas para o relatório.', {
    fk_relatorio_id_relatorio: 'Relatório (ON DELETE CASCADE).', fk_legislacao_id_legislacao: 'Legislação.',
    fk_classe_legislacao_id_classe_legislacao: 'E5 — Classe escolhida (deve pertencer à legislação).', ordem: 'E5 — Ordem 1ª, 2ª ou 3ª (máximo 3 por relatório).' }],
  avaliacao_conformidade: ['E6 — Resultado da comparação automática, rastreável ao critério usado.', {
    id_avaliacao: 'Identificador.', fk_relatorio_id_relatorio: 'Relatório (com fk_legislacao, referencia CONTEM).', fk_legislacao_id_legislacao: 'Legislação comparada.',
    fk_resultado_id_resultado: 'Resultado avaliado.', fk_criterio_id_criterio: 'Critério aplicado (nulo quando NAO_AVALIADO).',
    situacao: 'ATENDE, NAO_ATENDE, INCONCLUSIVO, NAO_AVALIADO.', em_alarme: 'Atende, mas fora da faixa de alarme.',
    valor_comparado: 'Valor efetivamente comparado (após conversão de unidade).', limite_min_aplicado: 'Retrato do mínimo usado.',
    limite_max_aplicado: 'Retrato do máximo usado.', unidade_aplicada: 'Unidade do limite usado.', justificativa: 'Explicação legível da classificação.', data_avaliacao: 'Momento da avaliação.' }],
  alerta_desvio: ['E7 — Alerta de padrão histórico vinculado ao resultado mais recente da série.', {
    id_alerta: 'Identificador.', fk_resultado_id_resultado: 'Resultado atual (dele se obtêm amostra, ponto e ensaio).',
    tipo_alerta: 'TENDENCIA, RECORRENCIA, DESVIO, MUDANCA_RELEVANTE.', severidade: 'BAIXA, MEDIA, ALTA.', descricao: 'Descrição do padrão.',
    evidencias: 'Evidências numéricas (JSON).', status_alerta: 'ABERTO, CIENTE, ENCERRADO.', data_geracao: 'Momento do registro.' }],
};
const ORIGEM_TABELA = { avaliacao_conformidade: 'Extensão E6', alerta_desvio: 'Extensão E7' };

(async () => {
  const banco = await conectar();
  await recriar(banco, { comDemo: false });
  const cols = (await query(`SELECT table_name, column_name, data_type, character_maximum_length, numeric_precision, numeric_scale, is_nullable, column_default
      FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`)).rows;
  const cons = (await query(`
      SELECT c.conname, c.contype, rel.relname AS table_name, a.attname AS column_name, frel.relname AS ref_tabela,
             fa.attname AS ref_coluna, c.confdeltype, array_length(c.conkey, 1) AS ncols
        FROM pg_constraint c
        JOIN pg_class rel ON rel.oid = c.conrelid
        JOIN pg_namespace ns ON ns.oid = rel.relnamespace
        CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, i)
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        LEFT JOIN pg_class frel ON frel.oid = c.confrelid
        LEFT JOIN pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[k.i]
       WHERE ns.nspname = 'public' AND c.contype IN ('p','f','u')`)).rows;
  const REGRA = { c: 'CASCADE', r: 'RESTRICT', n: 'SET NULL' };
  const tipo = (c) => {
    if (c.data_type === 'character varying') return `VARCHAR(${c.character_maximum_length})`;
    if (c.data_type === 'numeric') return `DECIMAL(${c.numeric_precision},${c.numeric_scale})`;
    if (c.data_type === 'timestamp without time zone') return 'TIMESTAMP';
    return c.data_type.toUpperCase();
  };
  const L = ['# Dicionário de dados (banco implementado)', '',
    'Gerado por `scripts/gerar-dicionario.js` a partir do `information_schema` do banco criado pelos scripts `database/01–03`. ',
    'Coluna **Origem**: "Lógico" = consta no modelo lógico (Modelos/modelo.logico.brm3); "E1…E8" = extensão justificada em [decisoes-do-modelo.md](decisoes-do-modelo.md). ',
    'Tipos não visíveis no diagrama seguem o Dicionário de Dados da equipe. Restrições CHECK estão em `database/01_schema.sql` e `02_extensoes.sql`. ',
    '`*` = chave composta (várias colunas). Regra de exclusão omitida = NO ACTION (impede excluir registro referenciado).', ''];
  for (const [tabela, [desc, campos]] of Object.entries(TABELAS)) {
    L.push(`## ${tabela.toUpperCase()}`, '', `${desc} ${ORIGEM_TABELA[tabela] ? `**(${ORIGEM_TABELA[tabela]})**` : ''}`, '');
    L.push('| Campo | Tipo | Nulo | Chave | Referência | Descrição | Origem |', '|---|---|---|---|---|---|---|');
    for (const c of cols.filter((x) => x.table_name === tabela)) {
      const k = cons.filter((x) => x.table_name === tabela && x.column_name === c.column_name);
      const chaves = [...new Set(k.map((x) => ({ p: 'PK', f: 'FK', u: 'UQ' }[x.contype] + (x.ncols > 1 ? '*' : ''))))].join(', ');
      const ref = k.filter((x) => x.contype === 'f').map((x) => `${x.ref_tabela}.${x.ref_coluna}${x.ncols > 1 ? '*' : ''}${REGRA[x.confdeltype] ? ` (${REGRA[x.confdeltype]})` : ''}`);
      const d = campos[c.column_name] || '';
      const origem = ORIGEM_TABELA[tabela] ? ORIGEM_TABELA[tabela].replace('Extensão ', '') : (d.match(/^(E\d)/) || [null, 'Lógico'])[1];
      L.push(`| ${c.column_name} | ${tipo(c)} | ${c.is_nullable === 'YES' ? 'sim' : 'não'} | ${chaves} | ${[...new Set(ref)].join('<br>')} | ${d.replace(/^E\d — /, '')} | ${origem} |`);
      if (!campos[c.column_name]) console.warn(`sem descrição: ${tabela}.${c.column_name}`);
    }
    L.push('');
  }
  const naoDescritas = [...new Set(cols.map((c) => c.table_name))].filter((t) => !TABELAS[t]);
  if (naoDescritas.length) console.warn('tabelas sem descrição:', naoDescritas);
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'dicionario-de-dados.md'), L.join('\n') + '\n');
  console.log('OK: docs/dicionario-de-dados.md');
  await desconectar();
})();
