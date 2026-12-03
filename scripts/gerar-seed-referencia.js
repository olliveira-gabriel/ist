#!/usr/bin/env node
/**
 * Gera database/04_seed_referencia.sql a partir das listas "Ensaios da Legislação"
 * exportadas do UltraLIMS (texto extraído dos PDFs em database/fontes/).
 *
 * Regras de importação (documentadas em docs/importacao-listas.md, gerado por este script):
 *  - linhas idênticas repetidas são importadas uma vez;
 *  - linhas com "Valor máx permitido" = 0 são DESCARTADAS: nas listas, 0 ora parece
 *    significar "sem máximo" (Cloro Residual Livre: mín 0,2 / máx 0), ora "ausência";
 *    o significado não está documentado e não pode ser presumido;
 *  - "ug/L" é tratado como a mesma unidade que "µg/L" (grafia);
 *  - quando a mesma legislação/origem/classe/ensaio aparece com valores diferentes,
 *    mantém-se a primeira linha (preferindo unidade diferente de "ppb") e o conflito é relatado;
 *  - "Àgua tratada" (classe) é corrigida para "Água tratada"; "Sem Classe" -> "Sem classe".
 *
 * Uso: node scripts/gerar-seed-referencia.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FONTES = path.join(ROOT, 'database', 'fontes');

const LISTAS = [
  { arquivo: 'GM888_agua_tratada.txt',        legislacao: 'GM888',   origem: 'Água Tratada' },
  { arquivo: 'GM888_agua_consumo_humano.txt', legislacao: 'GM888',   origem: 'Água Consumo Humano' },
  { arquivo: 'SES1468_agua_superficial.txt',  legislacao: 'SES1468', origem: 'Água Superficial (Água doce)' },
  { arquivo: 'SES1468_agua_tratada.txt',      legislacao: 'SES1468', origem: 'Água Tratada' },
  { arquivo: 'SES1468_agua_subterranea.txt',  legislacao: 'SES1468', origem: 'Água Subterrânea' },
];

const CLASSES_RE = '(Sem classe|Sem Classe|ESPECIFICAÇÃO|Àgua tratada)';
const DATA_RE = new RegExp(`^\\s*(\\d+)\\s+(.*?)\\s*${CLASSES_RE}\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s*(.*)$`);
const IGNORAR_RE = /(Ensaios da Legisla|^Legisla|Valor Min|Valor máx|^\s*Ensaio\s+Descri|permitido|Software Ultra Lims)/;

function normalizarClasse(c) {
  if (c === 'Sem Classe') return 'Sem classe';
  if (c === 'Àgua tratada') return 'Água tratada';
  return c;
}
function normalizarUnidade(u) {
  const t = (u || '').trim();
  if (!t) return null;
  if (t === 'ug/L') return 'µg/L';
  return t;
}
const limpa = (s) => s.replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/\s+/g, ' ').trim();

function parseLista(texto) {
  const linhas = texto.split('\n');
  const registros = [];
  let entre = []; // linhas de texto entre dois registros
  for (const linha of linhas) {
    if (!linha.trim() || IGNORAR_RE.test(linha)) continue;
    const m = linha.match(DATA_RE);
    if (!m) { entre.push(limpa(linha)); continue; }
    // Descrições em várias linhas ficam centralizadas verticalmente no registro:
    // o registro anterior recebe tantas linhas "depois" quantas tinha "antes".
    const anterior = registros[registros.length - 1];
    if (anterior && anterior.pre.length && entre.length) {
      anterior.pos = entre.splice(0, anterior.pre.length);
    }
    registros.push({
      codigo: m[1], meio: limpa(m[2]), pre: entre, pos: [],
      classe: normalizarClasse(m[3]), min: Number(m[4]), max: Number(m[5]), unidade: normalizarUnidade(m[6]),
    });
    entre = [];
  }
  const anterior = registros[registros.length - 1];
  if (anterior && anterior.pre.length && entre.length) anterior.pos = entre.splice(0, anterior.pre.length);
  return registros.map((r) => ({
    codigo: r.codigo,
    descricao: limpa([...r.pre, r.meio, ...r.pos].filter(Boolean).join(' ')),
    classe: r.classe, min: r.min, max: r.max, unidade: r.unidade,
  }));
}

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const n = (v) => (v === null || v === undefined ? 'NULL' : String(v));

function main() {
  const relatorio = { lidas: 0, importadas: 0, duplicadas: 0, descartadasMaxZero: [], conflitos: [] };
  const criterios = new Map(); // chave: leg|origem|classe|codigo
  const ensaios = new Map();   // codigo -> {descricao, unidades: Map}

  for (const lista of LISTAS) {
    const regs = parseLista(fs.readFileSync(path.join(FONTES, lista.arquivo), 'utf8'));
    for (const r of regs) {
      relatorio.lidas++;
      if (!ensaios.has(r.codigo)) ensaios.set(r.codigo, { descricao: r.descricao, unidades: new Map() });
      const e = ensaios.get(r.codigo);
      e.unidades.set(r.unidade, (e.unidades.get(r.unidade) || 0) + 1);

      if (r.max === 0) {
        relatorio.descartadasMaxZero.push({ lista: lista.arquivo, ...r });
        continue;
      }
      const chave = [lista.legislacao, lista.origem, r.classe, r.codigo].join('|');
      const atual = criterios.get(chave);
      if (!atual) {
        criterios.set(chave, { ...r, legislacao: lista.legislacao, origem: lista.origem, lista: lista.arquivo });
        continue;
      }
      if (atual.min === r.min && atual.max === r.max && atual.unidade === r.unidade) { relatorio.duplicadas++; continue; }
      // conflito: prefere unidade diferente de ppb
      if (atual.unidade === 'ppb' && r.unidade !== 'ppb') {
        relatorio.conflitos.push({ chave, mantida: r, descartada: atual });
        criterios.set(chave, { ...r, legislacao: lista.legislacao, origem: lista.origem, lista: lista.arquivo });
      } else {
        relatorio.conflitos.push({ chave, mantida: atual, descartada: r });
      }
    }
  }
  relatorio.importadas = criterios.size;

  // ---------- SQL ----------
  const L = [];
  L.push('-- =====================================================================');
  L.push('-- 04_seed_referencia.sql — GERADO por scripts/gerar-seed-referencia.js. Não editar à mão.');
  L.push('-- Fonte: listas "Ensaios da Legislação" do UltraLIMS (emitidas em 29/07/2026),');
  L.push('-- arquivos listaEnsaiosLegislacaoPdf_* fornecidos pelo IST Ambiental.');
  L.push('-- CONAMA 430 e CONSEMA 299: somente os VMP numéricos visíveis na captura de tela');
  L.push('-- "Conferência de relatório" (UniSENAI - Relatórios IST Ambiental, p. 10).');
  L.push('-- =====================================================================');
  L.push('');
  L.push("INSERT INTO matriz (nome_matriz) VALUES ('Água - BNU'), ('Efluente');");
  const origensAgua = ['Água Tratada', 'Água Consumo Humano', 'Água Superficial (Água doce)', 'Água Subterrânea'];
  for (const o of origensAgua) {
    L.push(`INSERT INTO origem_amostra (descricao, fk_matriz_id_matriz) SELECT ${q(o)}, id_matriz FROM matriz WHERE nome_matriz = 'Água - BNU';`);
  }
  L.push("INSERT INTO origem_amostra (descricao, fk_matriz_id_matriz) SELECT 'Efluente Tratado', id_matriz FROM matriz WHERE nome_matriz = 'Efluente';");
  L.push('');

  // Unidades
  const nomesUnidade = {
    'mg/L': 'miligrama por litro', 'µg/L': 'micrograma por litro', 'ppb': 'partes por bilhão',
    'NTU': 'unidade nefelométrica de turbidez', 'Pt/Co': 'unidade platina-cobalto (cor)',
    'Intensidade': 'intensidade (gosto e odor)', 'UFC/100mL': 'unidades formadoras de colônia em 100 mL',
    'NMP/100 mL': 'número mais provável em 100 mL', 'Aus/Pres em 100mL': 'ausência/presença em 100 mL',
    'células/mL': 'células por mililitro', 'Bq/L': 'becquerel por litro', 'mL/L': 'mililitro por litro',
    'FT': 'fator de toxicidade',
  };
  const unidades = new Set(Object.keys(nomesUnidade));
  for (const c of criterios.values()) if (c.unidade) unidades.add(c.unidade);
  for (const u of unidades) L.push(`INSERT INTO unidade_medida (sigla, nome) VALUES (${q(u)}, ${q(nomesUnidade[u] || null)});`);
  L.push('');

  // Ensaios das listas: unidade de trabalho = unidade mais frequente nas listas
  for (const [codigo, e] of [...ensaios.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const un = [...e.unidades.entries()].filter(([u]) => u).sort((a, b) => b[1] - a[1])[0];
    const unidade = un ? un[0] : null;
    L.push(`INSERT INTO ensaio (codigo_ensaio, descricao, fk_unidade_medida_id_unidade_medida) VALUES (${q(codigo)}, ${q(e.descricao.slice(0, 150))}, ${unidade ? `(SELECT id_unidade_medida FROM unidade_medida WHERE sigla = ${q(unidade)})` : 'NULL'});`);
  }
  // Ensaios de efluente vistos na tela de conferência (códigos e unidades de trabalho da captura)
  const ensaiosTela = [
    ['92', 'DBO (5 dias)', 'mg/L', 'FQ'], ['93', 'DQO', 'mg/L', 'FQ'], ['101', 'Fósforo', 'mg/L', 'ME'],
    ['104', 'Nitrato (NO3-N)', 'mg/L', 'ION'], ['105', 'Nitrito (NO2-N)', 'mg/L', 'ION'],
    ['106', 'Nitrogênio Amoniacal', 'mg/L', 'FQ'], ['111', 'Óleos e Graxas Totais', 'mg/L', 'FQ'],
    ['119', 'Sólidos Sedimentáveis', 'mL/L', 'FQ'], ['132', 'Coliformes Termotolerantes (UFC)', 'UFC/100mL', 'MIC'],
    ['135', 'Escherichia coli (UFC)', 'UFC/100mL', 'MIC'], ['144', 'Toxicidade aguda com Daphnia magna', 'FT', 'TOX'],
    ['145', 'Toxicidade aguda com Vibrio fischeri', 'FT', 'TOX'], ['259', 'Chumbo', 'mg/L', 'ME'], ['794', 'pH', null, 'AM'],
  ];
  for (const [codigo, desc, un, tipo] of ensaiosTela) {
    if (ensaios.has(codigo)) continue;
    L.push(`INSERT INTO ensaio (codigo_ensaio, descricao, tipo_ensaio, fk_unidade_medida_id_unidade_medida) VALUES (${q(codigo)}, ${q(desc)}, ${q(tipo)}, ${un ? `(SELECT id_unidade_medida FROM unidade_medida WHERE sigla = ${q(un)})` : 'NULL'});`);
  }
  L.push('');

  // Legislações, órgãos, classes
  const legs = [
    ['GM888', 'Portaria GM/MS nº 888/2021', '888/2021', 'Padrão de potabilidade da água para consumo humano. Lista de ensaios: UltraLIMS, matriz Água - BNU.', 'GM/MS', 'Ministério da Saúde'],
    ['SES1468', 'Portaria SES nº 1468/2022', '1468/2022', 'Portaria estadual (SES) — lista de ensaios do UltraLIMS, matriz Água - BNU.', 'SES', 'Secretaria de Estado da Saúde'],
    ['CONAMA430', 'Resolução CONAMA nº 430/2011', '430/2011', 'Condições e padrões de lançamento de efluentes. Critérios cadastrados: somente VMP numéricos visíveis na captura de tela do UltraLIMS (validar com o texto legal).', 'CONAMA', 'Conselho Nacional do Meio Ambiente'],
    ['CONSEMA299', 'Resolução CONSEMA nº 299', '299', 'Critérios cadastrados: somente VMP numéricos visíveis na captura de tela do UltraLIMS (validar com o texto legal).', 'CONSEMA', 'Conselho Estadual do Meio Ambiente'],
  ];
  const semCriterios = [
    ['Resolução CONAMA nº 357 (Art. 14 a 23)', '357'], ['Resolução CONAMA nº 396', '396'], ['Resolução CONAMA nº 420', '420'],
    ['Resolução CONSEMA nº 119', '119'], ['Resolução CONSEMA nº 181', '181'], ['Resolução CONSEMA nº 182', '182'], ['Resolução nº 274', '274'],
  ];
  for (const [, nome, numero, desc, sigla, orgao] of legs) {
    L.push(`INSERT INTO legislacao (nome_legislacao, numero_legislacao, descricao) VALUES (${q(nome)}, ${q(numero)}, ${q(desc)});`);
    L.push(`INSERT INTO orgao_emissor (sigla, nome, fk_legislacao_id_legislacao) SELECT ${q(sigla)}, ${q(orgao)}, id_legislacao FROM legislacao WHERE nome_legislacao = ${q(nome)};`);
  }
  for (const [nome, numero] of semCriterios) {
    L.push(`INSERT INTO legislacao (nome_legislacao, numero_legislacao, descricao) VALUES (${q(nome)}, ${q(numero)}, 'Citada pelo IST Ambiental; limites não fornecidos nos arquivos do projeto (sem critérios cadastrados).');`);
  }
  L.push('');
  const nomeLeg = Object.fromEntries(legs.map(([k, nome]) => [k, nome]));
  const classesPorLeg = new Map();
  for (const c of criterios.values()) {
    if (!classesPorLeg.has(c.legislacao)) classesPorLeg.set(c.legislacao, new Set());
    classesPorLeg.get(c.legislacao).add(c.classe);
  }
  classesPorLeg.set('CONAMA430', new Set(['Sanitário', 'Sem classe']));
  classesPorLeg.set('CONSEMA299', new Set(['Sem classe']));
  // Classe por legislação: CTE para criar e vincular numa só instrução
  for (const [leg, classes] of classesPorLeg) {
    for (const cl of classes) {
      L.push(`WITH c AS (INSERT INTO classe_legislacao (nome_classe, descricao) VALUES (${q(cl)}, ${q(`Classe da ${nomeLeg[leg]}`)}) RETURNING id_classe_legislacao)`);
      L.push(`INSERT INTO legislacao_classe_possui (fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao) SELECT l.id_legislacao, c.id_classe_legislacao FROM c, legislacao l WHERE l.nome_legislacao = ${q(nomeLeg[leg])};`);
    }
  }
  L.push('');

  const classeSel = (leg, classe) => `(SELECT p.fk_classe_legislacao_id_classe_legislacao FROM legislacao_classe_possui p JOIN legislacao l ON l.id_legislacao = p.fk_legislacao_id_legislacao JOIN classe_legislacao c ON c.id_classe_legislacao = p.fk_classe_legislacao_id_classe_legislacao WHERE l.nome_legislacao = ${q(nomeLeg[leg])} AND c.nome_classe = ${q(classe)})`;
  const ensaioSel = (cod) => `(SELECT id_ensaio FROM ensaio WHERE codigo_ensaio = ${q(cod)})`;
  const unSel = (u) => (u ? `(SELECT id_unidade_medida FROM unidade_medida WHERE sigla = ${q(u)})` : 'NULL');
  const origemSel = (o) => (o ? `(SELECT id_origem FROM origem_amostra WHERE descricao = ${q(o)})` : 'NULL');

  L.push('-- Critérios das listas do UltraLIMS');
  for (const c of criterios.values()) {
    const fonte = `Fonte: lista UltraLIMS ${c.lista.replace('.txt', '')} — ensaio ${c.codigo}.`;
    L.push(`INSERT INTO criterio_regulatorio (valor_min_permitido, valor_max_permitido, texto_detalhado, fk_classe_legislacao_id_classe_legislacao, fk_ensaio_id_ensaio, fk_unidade_medida_id_unidade_medida, fk_origem_amostra_id_origem) VALUES (${n(c.min)}, ${n(c.max)}, ${q(fonte)}, ${classeSel(c.legislacao, c.classe)}, ${ensaioSel(c.codigo)}, ${unSel(c.unidade)}, ${origemSel(c.origem)});`);
  }
  L.push('');
  L.push('-- Critérios de efluente (captura de tela da conferência). VMP condicionais ficam sem');
  L.push('-- limite numérico e são avaliados como INCONCLUSIVO (exigem análise do responsável técnico).');
  const telaCriterios = [
    // leg, classe, ensaio, min, max, unidade, texto
    ['CONAMA430', 'Sanitário', '794', 5, 9, null, 'VMP "de 5,00 a 9,00" (captura de tela UltraLIMS).'],
    ['CONAMA430', 'Sanitário', '92', null, null, 'mg/L', 'VMP condicional: "Até 120,0 mg/L ou remoção de 60%" (captura de tela UltraLIMS).'],
    ['CONAMA430', 'Sanitário', '111', null, 100, 'mg/L', 'VMP "até 100,0" (captura de tela UltraLIMS).'],
    ['CONAMA430', 'Sanitário', '119', null, 1, 'mL/L', 'VMP "até 1,0" (captura de tela UltraLIMS).'],
    ['CONSEMA299', 'Sem classe', '794', 6, 9, null, 'VMP "de 6,00 a 9,00" (captura de tela UltraLIMS).'],
    ['CONSEMA299', 'Sem classe', '92', null, null, 'mg/L', 'VMP condicional: "60,0 mg/L ou redução de 80%" (captura de tela UltraLIMS).'],
    ['CONSEMA299', 'Sem classe', '106', null, 20, 'mg/L', 'VMP "até 20,00" (captura de tela UltraLIMS).'],
    ['CONSEMA299', 'Sem classe', '119', null, 1, 'mL/L', 'VMP "até 1,0" (captura de tela UltraLIMS).'],
    ['CONSEMA299', 'Sem classe', '259', null, 0.5, 'mg/L', 'VMP "até 0,50" (captura de tela UltraLIMS).'],
    ['CONSEMA299', 'Sem classe', '101', null, null, 'mg/L', 'VMP condicional: "4,0 mg/L ou redução de 75%" (captura de tela UltraLIMS).'],
  ];
  for (const [leg, classe, cod, min, max, un, texto] of telaCriterios) {
    L.push(`INSERT INTO criterio_regulatorio (valor_min_permitido, valor_max_permitido, texto_detalhado, fk_classe_legislacao_id_classe_legislacao, fk_ensaio_id_ensaio, fk_unidade_medida_id_unidade_medida, fk_origem_amostra_id_origem) VALUES (${n(min)}, ${n(max)}, ${q(texto)}, ${classeSel(leg, classe)}, ${ensaioSel(cod)}, ${unSel(un)}, ${origemSel('Efluente Tratado')});`);
  }

  // Células (siglas da tela; descrições a confirmar)
  L.push('');
  L.push('-- Células de realização: siglas da tela de conferência; descrições presumidas, a confirmar com o IST.');
  for (const [s, d] of [['FQ', 'Físico-química (a confirmar)'], ['ION', 'Cromatografia iônica (a confirmar)'], ['ME', 'Metais (a confirmar)'], ['MIC', 'Microbiologia (a confirmar)'], ['TOX', 'Ecotoxicologia (a confirmar)'], ['AM', 'Amostragem/campo (a confirmar)']]) {
    L.push(`INSERT INTO celula_realizacao (sigla, descricao) VALUES (${q(s)}, ${q(d)});`);
  }

  fs.writeFileSync(path.join(ROOT, 'database', '04_seed_referencia.sql'), L.join('\n') + '\n');

  // ---------- relatório de importação ----------
  const R = [];
  R.push('# Relatório de importação das listas de legislação (gerado)');
  R.push('');
  R.push(`Gerado por \`scripts/gerar-seed-referencia.js\`. Linhas lidas: **${relatorio.lidas}** · critérios importados: **${relatorio.importadas}** · duplicatas idênticas ignoradas: **${relatorio.duplicadas}** · descartadas por máx. = 0: **${relatorio.descartadasMaxZero.length}** · conflitos: **${relatorio.conflitos.length}**.`);
  R.push('');
  R.push('## Linhas descartadas (valor máximo permitido = 0, significado não documentado)');
  R.push('');
  R.push('| Lista | Ensaio | Descrição | Classe | Mín | Máx | Unidade |');
  R.push('|---|---|---|---|---|---|---|');
  for (const r of relatorio.descartadasMaxZero) R.push(`| ${r.lista} | ${r.codigo} | ${r.descricao} | ${r.classe} | ${r.min} | ${r.max} | ${r.unidade || ''} |`);
  R.push('');
  R.push('## Conflitos (mesma legislação/origem/classe/ensaio com valores diferentes)');
  R.push('');
  R.push('| Chave | Mantida | Descartada |');
  R.push('|---|---|---|');
  for (const c of relatorio.conflitos) R.push(`| ${c.chave} | ${c.mantida.min}–${c.mantida.max} ${c.mantida.unidade || ''} | ${c.descartada.min}–${c.descartada.max} ${c.descartada.unidade || ''} |`);
  fs.writeFileSync(path.join(ROOT, 'docs', 'importacao-listas.md'), R.join('\n') + '\n');

  console.log(`OK: ${relatorio.importadas} critérios, ${ensaios.size} ensaios das listas, ${relatorio.descartadasMaxZero.length} descartadas, ${relatorio.conflitos.length} conflitos.`);
}

main();
