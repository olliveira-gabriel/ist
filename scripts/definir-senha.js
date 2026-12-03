#!/usr/bin/env node
/**
 * Define (ou redefine) a senha de acesso de um profissional.
 *   npm run senha -- <email> <nova-senha>
 *   npm run senha -- --listar          (mostra quem tem login e quem ainda não tem senha)
 * Usa o mesmo banco do servidor: DATABASE_URL (ex.: Supabase) ou o PGlite local.
 */
'use strict';
require('dotenv').config({ quiet: true });
const { conectar, desconectar, query } = require('../src/db');
const { atualizarEsquema } = require('../src/db/migrar');
const { gerarHashSenha } = require('../src/services/autenticacao');

(async () => {
  const [email, senha] = process.argv.slice(2);
  const banco = await conectar();
  await atualizarEsquema(banco);

  if (!email || email === '--listar') {
    const r = await query('SELECT nome, email, perfil_acesso, ativo, senha_hash IS NOT NULL AS tem_senha FROM profissional ORDER BY nome');
    console.log(`Banco: ${banco.tipo}\n`);
    for (const p of r.rows) {
      console.log(`${(p.email || '(sem e-mail)').padEnd(28)} ${p.nome.padEnd(24)} ${p.perfil_acesso.padEnd(20)} ${p.ativo ? '' : '[inativo] '}${p.tem_senha ? 'com senha' : 'SEM SENHA'}`);
    }
    if (!email) console.log('\nUso: npm run senha -- <email> <nova-senha>');
    return;
  }
  if (!senha || senha.length < 8) throw new Error('Informe a nova senha com pelo menos 8 caracteres.');
  const r = await query('UPDATE profissional SET senha_hash = $1 WHERE lower(email) = lower($2) RETURNING nome',
    [await gerarHashSenha(senha), email]);
  if (!r.rows.length) throw new Error(`Nenhum profissional com o e-mail ${email}.`);
  console.log(`Senha definida para ${r.rows[0].nome} (${email}).`);
})()
  .catch((e) => { console.error('Erro:', e.message); process.exitCode = 1; })
  .finally(desconectar);
