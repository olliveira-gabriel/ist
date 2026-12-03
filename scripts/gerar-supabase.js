#!/usr/bin/env node
/**
 * Gera a pasta supabase/ com os scripts para o SQL Editor do Supabase (mesma ordem do banco local):
 *   1_estrutura_e_api.sql            tabelas, segurança (RLS) e API (funções SQL)
 *   2_dados_referencia_parte_N.sql   legislações, ensaios e critérios (dividido em partes menores)
 *   3_dados_demo.sql                 dados fictícios de demonstração + avaliações e alertas
 *   4_criar_logins.sql               logins (Supabase Auth) para os profissionais
 *   atualizar_api.sql                só segurança + API (para atualizar sem mexer nos dados)
 *   ist_completo.sql                 tudo junto (psql / GitHub Actions)
 *   npm run supabase:sql
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { ESTRUTURA, SEGURANCA, API, DADOS, ler } = require('../src/db/migrar');

const SAIDA = path.join(__dirname, '..', 'supabase');
const LIMITE_PARTE = 220 * 1024; // o SQL Editor lida melhor com scripts menores

const cabecalho = (titulo, linhas = []) => [
  '-- =====================================================================',
  `-- ${titulo}`,
  ...linhas.map((l) => `-- ${l}`),
  '-- Gerado por scripts/gerar-supabase.js (npm run supabase:sql). Não edite à mão.',
  '-- =====================================================================',
  '',
].join('\n');

const bloco = (arq) => `\n-- ---------------- ${arq} ----------------\n${ler(arq).trim()}\n`;

function tabelasDoSistema() {
  const sql = ESTRUTURA.map(ler).join('\n');
  return [...sql.matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(\w+)/gi)].map((m) => m[1]);
}

/** Divide um script em partes, sempre no fim de um comando (linha terminada em ";"). */
function dividir(sql, limite) {
  const partes = [];
  let atual = '';
  for (const linha of sql.split('\n')) {
    atual += `${linha}\n`;
    if (atual.length >= limite && /;\s*$/.test(linha)) { partes.push(atual); atual = ''; }
  }
  if (atual.trim()) partes.push(atual);
  return partes;
}

fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });
const gravar = (nome, conteudo) => {
  fs.writeFileSync(path.join(SAIDA, nome), conteudo);
  console.log(`${nome.padEnd(34)} ${(Buffer.byteLength(conteudo) / 1024).toFixed(0).padStart(5)} KB`);
};

const apagar = `\n-- Começa do zero: apaga as tabelas do sistema, se já existirem (e os dados delas).\nDROP TABLE IF EXISTS ${tabelasDoSistema().join(', ')} CASCADE;\n`;
const estruturaEApi = apagar + [...ESTRUTURA, SEGURANCA, ...API].map(bloco).join('');

gravar('1_estrutura_e_api.sql', cabecalho('IST Ambiental — 1/4: estrutura, segurança e API', [
  'Execute primeiro, no SQL Editor do Supabase (cole tudo e clique em Run).',
  'ATENÇÃO: recria as tabelas do sistema; se já houver dados, eles são apagados.',
]) + estruturaEApi);

const partesRef = dividir(ler(DADOS[0]), LIMITE_PARTE);
partesRef.forEach((p, i) => gravar(`2_dados_referencia_parte_${i + 1}.sql`, cabecalho(
  `IST Ambiental — 2/4: dados de referência, parte ${i + 1} de ${partesRef.length}`,
  ['Legislações, ensaios e critérios das listas do UltraLIMS. Execute as partes em ordem.']) + p));

gravar('3_dados_demo.sql', cabecalho('IST Ambiental — 3/4: dados de demonstração', [
  'Clientes, amostras e resultados fictícios ([DEMO]). Depois, o próprio motor do sistema',
  'avalia os relatórios já liberados e registra os alertas históricos.',
]) + bloco(DADOS[1]) + '\nSELECT ist.preparar_demo();\n');

gravar('4_criar_logins.sql', cabecalho('IST Ambiental — 4/4: logins dos profissionais (Supabase Auth)', [
  'Troque a senha abaixo antes de executar (mínimo de 8 caracteres).',
  'Cria um login para cada profissional ativo que ainda não tem; o login é o e-mail dele.',
  'Cada profissional pode trocar a própria senha depois, pelo botão "Alterar senha".',
  'Alternativa manual: Authentication → Users → Add user → Create new user,',
  'com o e-mail do profissional e "Auto Confirm User" marcado.',
]) + "\nSELECT * FROM ist.criar_logins('TROQUE-ESTA-SENHA');\n");

gravar('atualizar_api.sql', cabecalho('IST Ambiental — atualizar segurança e API (sem mexer nos dados)', [
  'Use quando uma nova versão do sistema mudar as funções SQL (arquivos 06 a 09).',
]) + [SEGURANCA, ...API].map(bloco).join(''));

gravar('ist_completo.sql', cabecalho('IST Ambiental — instalação completa (estrutura, API e dados)', [
  'Para psql ou GitHub Actions. ATENÇÃO: apaga e recria as tabelas do sistema.',
]) + estruturaEApi + bloco(DADOS[0]) + bloco(DADOS[1]) + '\nSELECT ist.preparar_demo();\n');
