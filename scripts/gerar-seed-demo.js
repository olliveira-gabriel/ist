#!/usr/bin/env node
/**
 * Gera database/05_seed_demo.sql — DADOS FICTÍCIOS DE DEMONSTRAÇÃO.
 * Clientes, pontos, profissionais e resultados são inventados e marcados com "[DEMO]"
 * ou "Demo". Nenhum dado de cliente real dos arquivos de contexto foi usado.
 * Os LIMITES vêm só de 04_seed_referencia.sql (listas do UltraLIMS / captura de tela).
 *
 * Uso: node scripts/gerar-seed-demo.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const n = (v) => (v === null || v === undefined ? 'NULL' : String(v));
const L = [];
const sql = (s) => L.push(s);

sql('-- =====================================================================');
sql('-- 05_seed_demo.sql — GERADO por scripts/gerar-seed-demo.js');
sql('-- DADOS FICTÍCIOS PARA DEMONSTRAÇÃO. Não representam clientes nem resultados reais.');
sql('-- =====================================================================');
sql('');

// ---------------- Profissionais ----------------
const profissionais = [
  ['Ana Demo Ribeiro', 'D001', null, 'Atendimento comercial', 'ATENDIMENTO'],
  ['Bruno Demo Lima', 'D002', null, 'Técnico de recepção de amostras', 'RECEPCAO'],
  ['Carla Demo Souza', 'D003', 'CRQ-DEMO-0003', 'Analista de laboratório', 'ANALISTA'],
  ['Diego Demo Martins', 'D004', 'CRQ-DEMO-0004', 'Analista de laboratório', 'ANALISTA'],
  ['Ricardo Demo Alves', 'D005', 'CRQ-DEMO-0005', 'Responsável técnico', 'RESPONSAVEL_TECNICO'],
  ['Fernanda Demo Costa', 'D006', null, 'Gestora da qualidade', 'GESTOR_QUALIDADE'],
];
for (const [nome, mat, reg, funcao, perfil] of profissionais) {
  sql(`INSERT INTO profissional (nome, matricula, registro_profissional, funcao, email, perfil_acesso) VALUES (${q(nome)}, ${q(mat)}, ${q(reg)}, ${q(funcao)}, ${q(mat.toLowerCase() + '@exemplo.demo')}, ${q(perfil)});`);
}
sql('');

// ---------------- Clientes e pontos ----------------
const clientes = [
  ['[DEMO] Têxtil Vale Azul Ltda', '00.000.000/0001-91', 'contato@valeazul.demo', '(47) 0000-0001'],
  ['[DEMO] Serviço Municipal de Água Rio Claro', '00.000.000/0002-72', 'sma@rioclaro.demo', '(47) 0000-0002'],
  ['[DEMO] Fazenda Boa Esperança', '00.000.000/0003-53', 'contato@boaesperanca.demo', '(47) 0000-0003'],
];
for (const [rs, cnpj, email, tel] of clientes) sql(`INSERT INTO cliente (razao_social, cnpj, email, telefone) VALUES (${q(rs)}, ${q(cnpj)}, ${q(email)}, ${q(tel)});`);
const cli = (cnpj) => `(SELECT id_cliente FROM cliente WHERE cnpj = ${q(cnpj)})`;

const pontos = [
  // codigo, nome, descricao, lat, lon, bairro, cidade, cnpj
  ['ETE-SAIDA', 'Saída da ETE', 'Efluente sanitário tratado — saída da estação de tratamento', -26.912300, -49.071500, 'Distrito Industrial', 'Blumenau', clientes[0][1]],
  ['ETA-SAIDA', 'Saída da ETA', 'Água tratada na saída da estação de tratamento de água', -26.880100, -49.090200, 'Centro', 'Blumenau', clientes[1][1]],
  ['REDE-CENTRO', 'Rede — Centro', 'Ponto de consumo na rede de distribuição', -26.919800, -49.065400, 'Centro', 'Blumenau', clientes[1][1]],
  ['RIO-MONTANTE', 'Rio — montante da captação', 'Água superficial (água doce) a montante da captação', -26.950500, -49.120300, 'Zona rural', 'Gaspar', clientes[2][1]],
  ['POCO-01', 'Poço artesiano 01', 'Água subterrânea — poço da sede', -26.948200, -49.118700, 'Zona rural', 'Gaspar', clientes[2][1]],
];
for (const [cod, nome, desc, lat, lon, bairro, cidade, cnpj] of pontos) {
  sql(`INSERT INTO ponto_coleta (codigo_ponto, nome_ponto, descricao, latitude, longitude, bairro, cidade, uf, fk_cliente_id_cliente) VALUES (${q(cod)}, ${q(nome)}, ${q(desc)}, ${lat}, ${lon}, ${q(bairro)}, ${q(cidade)}, 'SC', ${cli(cnpj)});`);
}
sql('');

// ---------------- Propostas ----------------
const propostas = [
  ['PC-DEMO-001/2026', '2026-01-05', '2026-12-31', 'APROVADA', 'Monitoramento mensal do efluente tratado (CONAMA 430 / CONSEMA 299).', clientes[0][1],
    [['106', 12, 'Mensal'], ['794', 12, 'Mensal'], ['92', 12, 'Mensal'], ['111', 12, 'Mensal'], ['119', 12, 'Mensal'], ['259', 12, 'Mensal']]],
  ['PC-DEMO-002/2026', '2026-07-01', '2027-06-30', 'APROVADA', 'Controle da água tratada e da rede (GM/MS 888 e SES 1468).', clientes[1][1],
    [['793', 12, 'Mensal'], ['777', 12, 'Mensal'], ['48', 12, 'Mensal'], ['56', 12, 'Mensal'], ['15161', 4, 'Trimestral']]],
  ['PC-DEMO-003/2026', '2026-11-15', null, 'EM_ELABORACAO', 'Agrotóxicos em água superficial e subterrânea (SES 1468).', clientes[2][1],
    [['877', 4, 'Trimestral'], ['15161', 4, 'Trimestral']]],
];
for (const [num, ini, fim, status, obs, cnpj, itens] of propostas) {
  sql(`INSERT INTO proposta_comercial (numero_proposta, data_inicio, data_fim, status_proposta, observacoes, fk_cliente_id_cliente) VALUES (${q(num)}, ${q(ini)}, ${q(fim)}, ${q(status)}, ${q(obs)}, ${cli(cnpj)});`);
  for (const [cod, qtd, freq] of itens) {
    sql(`INSERT INTO item_proposta (quantidade_prevista, frequencia, prazo_previsto, status_item, fk_proposta_comercial_id_proposta, fk_ensaio_id_ensaio) VALUES (${qtd}, ${q(freq)}, '10 dias úteis', ${q(status === 'APROVADA' ? 'EM_EXECUCAO' : 'PREVISTO')}, (SELECT id_proposta FROM proposta_comercial WHERE numero_proposta = ${q(num)}), (SELECT id_ensaio FROM ensaio WHERE codigo_ensaio = ${q(cod)}));`);
  }
}
sql('');

// ---------------- Amostras, resultados e relatórios ----------------
let codigoInterno = 26001;
let numRelatorio = 1;
const fmt = (v) => String(v).replace('.', ',');

/** r = [codigoEnsaio, valorTexto, lq, celula, analista] ; valorTexto: "68.4" | "<5" | "Presente" */
function resultado(codAmostra, dataColeta, [codEnsaio, valor, lq, celula, analista], status) {
  let operador = '=', numero = null, original;
  if (typeof valor === 'string' && valor.startsWith('<')) { operador = '<'; numero = Number(valor.slice(1)); original = `<${fmt(numero)}`; }
  else if (typeof valor === 'number') { numero = valor; original = fmt(valor); }
  else { operador = null; original = valor; }
  const ini = dataColeta.slice(0, 10);
  const d = new Date(ini + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 3);
  const fim = d.toISOString().slice(0, 10);
  sql(`INSERT INTO resultado_ensaio (resultado_original, operador_resultado, valor_numerico, limite_quantificacao, limite_deteccao, lote, data_inicio_ensaio, data_conclusao_ensaio, status_resultado, fk_ensaio_id_ensaio, fk_amostra_id_amostra, fk_celula_realizacao_id_celula, fk_profissional_id_profissional) VALUES (${q(original)}, ${q(operador)}, ${n(numero)}, ${n(lq)}, ${n(lq !== null ? Number((lq / 2).toFixed(6)) : null)}, ${q('L' + codAmostra)}, ${q(ini)}, ${q(fim)}, ${q(status)}, (SELECT id_ensaio FROM ensaio WHERE codigo_ensaio = ${q(codEnsaio)}), (SELECT id_amostra FROM amostra WHERE codigo_interno = ${codAmostra}), (SELECT id_celula FROM celula_realizacao WHERE sigla = ${q(celula)}), (SELECT id_profissional FROM profissional WHERE matricula = ${q(analista)}));`);
}

function amostra({ ponto, origem, coleta, status, resultados, statusResultado = 'VALIDADO', relatorio, obs }) {
  const cod = codigoInterno++;
  const receb = coleta.replace(/T(\d\d)/, (m, h) => `T${String(Math.min(23, Number(h) + 4)).padStart(2, '0')}`);
  sql(`INSERT INTO amostra (codigo_interno, codigo_externo, data_hora_coleta, data_hora_recebimento, temperatura_ambiente, temperatura_transporte, condicao_climatica, status_amostra, observacao, fk_ponto_coleta_id_ponto_coleta, fk_origem_amostra_id_origem) VALUES (${cod}, ${q('CLI-' + cod)}, ${q(coleta)}, ${q(receb)}, 24.5, 4.2, 'Tempo bom, sem chuva nas últimas 24 h', ${q(status)}, ${q(obs || '[DEMO] Amostra fictícia para demonstração.')}, (SELECT id_ponto_coleta FROM ponto_coleta WHERE codigo_ponto = ${q(ponto)}), (SELECT id_origem FROM origem_amostra WHERE descricao = ${q(origem)}));`);
  for (const r of resultados) resultado(cod, coleta, r, typeof statusResultado === 'function' ? statusResultado(r) : statusResultado);
  if (relatorio) {
    const num = `R-DEMO-${String(numRelatorio++).padStart(4, '0')}`;
    const dataIni = coleta.slice(0, 10);
    const d = new Date(dataIni + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 10);
    const concl = d.toISOString().slice(0, 10);
    const liberado = relatorio.status === 'LIBERADO';
    sql(`INSERT INTO relatorio (numero_relatorio, data_inicio, data_conclusao, data_validade_analise, data_conferencia, data_emissao, status_aprovacao, status_relatorio, fk_amostra_id_amostra, fk_cliente_id_cliente, fk_profissional_id_profissional) VALUES (${q(num)}, ${q(dataIni)}, ${liberado ? q(concl) : 'NULL'}, ${q(dataIni)}, ${liberado ? q(concl) : 'NULL'}, ${liberado ? q(concl) : 'NULL'}, ${q(liberado ? 'APROVADO' : 'PENDENTE')}, ${q(relatorio.status)}, (SELECT id_amostra FROM amostra WHERE codigo_interno = ${cod}), (SELECT fk_cliente_id_cliente FROM ponto_coleta WHERE codigo_ponto = ${q(ponto)}), ${liberado ? "(SELECT id_profissional FROM profissional WHERE matricula = 'D005')" : 'NULL'});`);
    relatorio.legislacoes.forEach(([leg, classe], i) => {
      sql(`INSERT INTO contem (fk_relatorio_id_relatorio, fk_legislacao_id_legislacao, fk_classe_legislacao_id_classe_legislacao, ordem) SELECT (SELECT id_relatorio FROM relatorio WHERE numero_relatorio = ${q(num)}), p.fk_legislacao_id_legislacao, p.fk_classe_legislacao_id_classe_legislacao, ${i + 1} FROM legislacao_classe_possui p JOIN legislacao l ON l.id_legislacao = p.fk_legislacao_id_legislacao JOIN classe_legislacao c ON c.id_classe_legislacao = p.fk_classe_legislacao_id_classe_legislacao WHERE l.nome_legislacao = ${q(leg)} AND c.nome_classe = ${q(classe)};`);
    });
  }
  sql('');
  return cod;
}

const CONSEMA = ['Resolução CONSEMA nº 299', 'Sem classe'];
const CONAMA = ['Resolução CONAMA nº 430/2011', 'Sanitário'];
const GM888 = ['Portaria GM/MS nº 888/2021', 'Sem classe'];
const SES = ['Portaria SES nº 1468/2022', 'Sem classe'];

// Ponto 1 — efluente: série mensal com nitrogênio amoniacal em alta (histórico + alertas)
const nAmon = [8.2, 11.5, 9.8, 14.1, 18.6, 22.4, 19.9, 26.3, 31.7];
const ph = [7.1, 7.3, 6.9, 7.2, 7.0, 7.4, 7.1, 7.2, 7.0];
const dbo = [42, 38, 55, 47, 51, 60, 44, 58, 63];
const oleos = [12, 9.5, 15.2, 11.8, 10.4, 13.9, 12.7, 14.4, 16.1];
nAmon.forEach((v, i) => {
  const mes = String(i + 1).padStart(2, '0');
  amostra({
    ponto: 'ETE-SAIDA', origem: 'Efluente Tratado', coleta: `2026-${mes}-15T09:30:00`, status: 'CONCLUIDA',
    resultados: [['106', v, 0.2, 'FQ', 'D003'], ['794', ph[i], null, 'AM', 'D003'], ['92', dbo[i], 5, 'FQ', 'D004'],
      ['111', oleos[i], 10, 'FQ', 'D004'], ['119', '<0.3', 0.3, 'FQ', 'D004'], ['259', '<0.01', 0.01, 'ME', 'D003']],
    relatorio: { status: 'LIBERADO', legislacoes: [CONSEMA, CONAMA] },
  });
});
// Amostra atual do ponto 1 — em conferência (cenário equivalente ao da tela do UltraLIMS)
amostra({
  ponto: 'ETE-SAIDA', origem: 'Efluente Tratado', coleta: '2026-11-10T13:30:00', status: 'EM_CONFERENCIA',
  obs: '[DEMO] Amostra em conferência — cenário semelhante ao da tela de conferência do UltraLIMS.',
  resultados: [
    ['144', 1, 1, 'TOX', 'D004'], ['145', 2, 1, 'TOX', 'D004'], ['794', 7.3, null, 'AM', 'D003'],
    ['92', '<5', 5, 'FQ', 'D004'], ['93', '<25', 25, 'FQ', 'D004'], ['106', 68.4, 0.2, 'FQ', 'D003'],
    ['111', 12.6, 10, 'FQ', 'D004'], ['119', '<0.3', 0.3, 'FQ', 'D004'], ['104', '<3', 3, 'ION', 'D003'],
    ['105', '<3', 3, 'ION', 'D003'], ['259', 0.03, 0.01, 'ME', 'D003'], ['101', 1.65, 0.01, 'ME', 'D003'],
    ['132', '<10', 1, 'MIC', 'D004'], ['135', '<10', 1, 'MIC', 'D004'],
  ],
  relatorio: { status: 'EM_ELABORACAO', legislacoes: [CONAMA, CONSEMA] },
});

// Ponto 2 — saída da ETA (água tratada): duas amostras anteriores e uma atual sem relatório
const aguaTratada = (cloro, turb, coli, fip) => [
  ['793', 7.2, null, 'FQ', 'D003'], ['777', cloro, 0.1, 'FQ', 'D003'], ['48', turb, 0.1, 'FQ', 'D003'],
  ['16', 4, 1, 'FQ', 'D003'], ['56', coli, null, 'MIC', 'D004'], ['776', 'Ausente', null, 'MIC', 'D004'],
  ['25', '<0.1', 0.1, 'ION', 'D003'], ['231', 0.12, 0.01, 'ME', 'D003'], ['217', 0.05, 0.01, 'ME', 'D003'],
  ['6178', 0.045, 0.005, 'FQ', 'D004'], ['877', '<5', 5, 'FQ', 'D004'], ['15161', fip, 0.01, 'FQ', 'D004'],
];
amostra({ ponto: 'ETA-SAIDA', origem: 'Água Tratada', coleta: '2026-09-08T08:00:00', status: 'CONCLUIDA', resultados: aguaTratada(1.2, 0.5, 'Ausente', 0.03), relatorio: { status: 'LIBERADO', legislacoes: [GM888, SES] } });
amostra({ ponto: 'ETA-SAIDA', origem: 'Água Tratada', coleta: '2026-10-06T08:00:00', status: 'CONCLUIDA', resultados: aguaTratada(1.0, 0.7, 'Ausente', 0.04), relatorio: { status: 'LIBERADO', legislacoes: [GM888, SES] } });
amostra({
  ponto: 'ETA-SAIDA', origem: 'Água Tratada', coleta: '2026-11-09T08:00:00', status: 'EM_CONFERENCIA',
  obs: '[DEMO] Amostra sem relatório: use a tela de Conferência para escolher as legislações.',
  resultados: [...aguaTratada(1.1, 0.6, 'Presente', 0.08), ['52', 3.2, 0.5, 'FQ', 'D003'], ['348', '<0.5', 0.5, 'FQ', 'D004']],
  statusResultado: (r) => (['348', '52'].includes(r[0]) ? 'LANCADO' : 'VALIDADO'),
});

// Ponto 3 — rede (água para consumo humano)
amostra({
  ponto: 'REDE-CENTRO', origem: 'Água Consumo Humano', coleta: '2026-11-12T10:15:00', status: 'EM_CONFERENCIA',
  resultados: [['793', 7.0, null, 'FQ', 'D003'], ['48', 1.2, 0.1, 'FQ', 'D003'], ['777', 0.9, 0.1, 'FQ', 'D003'],
    ['62', '<1', 1, 'MIC', 'D004'], ['690', 0.2, 0.1, 'FQ', 'D004'], ['348', '<0.5', 0.5, 'FQ', 'D004']],
  relatorio: { status: 'EM_ELABORACAO', legislacoes: [GM888] },
});

// Ponto 4 — rio (água superficial): série trimestral de agrotóxicos
[[4, 0.05], [6, 0.04], [9, 0.07], [14, 0.09]].forEach(([gli, fip], i) => {
  const mes = ['02', '05', '08', '11'][i];
  const atual = i === 3;
  amostra({
    ponto: 'RIO-MONTANTE', origem: 'Água Superficial (Água doce)', coleta: `2026-${mes}-03T07:45:00`,
    status: atual ? 'EM_ENSAIO' : 'CONCLUIDA',
    resultados: [['877', gli, 1, 'FQ', 'D004'], ['15161', fip, 0.01, 'FQ', 'D004'], ['6486', '<0.5', 0.5, 'FQ', 'D004']],
    statusResultado: atual ? 'LANCADO' : 'VALIDADO',
    relatorio: atual ? null : { status: 'LIBERADO', legislacoes: [SES] },
  });
});

// Ponto 5 — poço: uma única amostra (histórico insuficiente)
amostra({
  ponto: 'POCO-01', origem: 'Água Subterrânea', coleta: '2026-10-20T09:00:00', status: 'RECEBIDA',
  resultados: [['877', '<1', 1, 'FQ', 'D004']], statusResultado: 'LANCADO',
});

// Amostra recém-coletada, ainda sem resultados
amostra({ ponto: 'ETE-SAIDA', origem: 'Efluente Tratado', coleta: '2026-11-18T09:30:00', status: 'COLETADA', resultados: [] });

// Ajusta as sequências (nada a fazer: SERIAL) e marca o fim
sql('-- fim dos dados de demonstração');

fs.writeFileSync(path.join(__dirname, '..', 'database', '05_seed_demo.sql'), L.join('\n') + '\n');
console.log(`OK: 05_seed_demo.sql com ${codigoInterno - 26001} amostras e ${numRelatorio - 1} relatórios.`);
