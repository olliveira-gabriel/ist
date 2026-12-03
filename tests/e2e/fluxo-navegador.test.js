'use strict';
/**
 * Teste ponta a ponta no navegador (Chrome/Chromium instalado na máquina).
 * Percorre todas as telas e executa o fluxo principal: conferência -> avaliação ->
 * parecer -> aprovação -> relatório; e a análise histórica.
 * Requer CHROME_PATH (padrão: /usr/bin/google-chrome). Sem navegador, o teste é ignorado.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { iniciarServidor, SENHA_TESTE } = require('../helpers');
const { query } = require('../../src/db');

const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const temNavegador = fs.existsSync(CHROME);
let srv, navegador, pagina;
const errosConsole = [];

before(async () => {
  if (!temNavegador) return;
  srv = await iniciarServidor();
  const { chromium } = require('playwright-core');
  navegador = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  pagina = await navegador.newPage({ viewport: { width: 1400, height: 900 } });
  // respostas 4xx esperadas (validação) aparecem no console como "Failed to load resource"; só erros de script contam
  pagina.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) errosConsole.push(m.text()); });
  pagina.on('pageerror', (e) => errosConsole.push(e.message));
});
after(async () => {
  if (navegador) await navegador.close();
  if (srv) await srv.fechar();
});

const ir = async (rota) => {
  await pagina.goto(`${srv.url}/#${rota}`);
  await pagina.waitForSelector('main#conteudo > :not(.carregando)');
  await pagina.waitForTimeout(400);
};

test('tela de login: recusa senha errada, entra, mantém a sessão e sai', { skip: !temNavegador && 'navegador não encontrado' }, async () => {
  await pagina.goto(`${srv.url}/#/conferencia/10`);
  await pagina.waitForSelector('#login-email');
  assert.equal(await pagina.isVisible('#layout'), false, 'o sistema não pode aparecer antes do login');
  await pagina.click('button:has-text("Entrar")');
  assert.match(await pagina.textContent('.login-erros'), /Informe o e-mail e a senha/);
  await pagina.fill('#login-email', 'd005@exemplo.demo');
  await pagina.fill('#login-senha', 'senha-errada');
  await pagina.click('button:has-text("Entrar")');
  await pagina.waitForSelector('.login-erros .alerta-erro:has-text("incorretos")');
  await pagina.fill('#login-senha', SENHA_TESTE);
  await pagina.click('button:has-text("Entrar")');
  await pagina.waitForSelector('h1:has-text("Conferência — amostra 26010")');
  assert.equal(await pagina.textContent('#sessao-nome'), 'Ricardo Demo Alves');
  await pagina.reload();
  await pagina.waitForSelector('h1:has-text("Conferência — amostra 26010")');
  await pagina.click('#botao-sair');
  await pagina.waitForSelector('#login-email');
  assert.equal(await pagina.isVisible('#layout'), false);
  // entra de novo como responsável técnico para os demais testes
  await pagina.fill('#login-email', 'd005@exemplo.demo');
  await pagina.fill('#login-senha', SENHA_TESTE);
  await pagina.click('button:has-text("Entrar")');
  await pagina.waitForSelector('#layout:not([hidden])');
});

test('todas as telas abrem sem erro', { skip: !temNavegador && 'navegador não encontrado' }, async () => {
  const rotas = ['/', '/clientes', '/clientes/1', '/pontos', '/propostas', '/propostas/1', '/propostas/nova', '/amostras', '/amostras/1',
    '/conferencia', '/conferencia/10', '/relatorios', '/relatorios/1', '/historico', '/alertas', '/legislacoes', '/cadastros'];
  for (const r of rotas) {
    await ir(r);
    const erros = await pagina.$$eval('.alerta-erro', (xs) => xs.map((x) => x.textContent));
    assert.deepEqual(erros, [], `tela ${r} exibiu erro`);
    const titulo = await pagina.textContent('h1');
    assert.ok(titulo && titulo.length > 2, `tela ${r} sem título`);
  }
  assert.deepEqual(errosConsole, []);
});

test('cadastro de cliente pela interface valida campos e grava no banco', { skip: !temNavegador && 'navegador não encontrado' }, async () => {
  await ir('/clientes');
  await pagina.click('text=+ Novo cliente');
  await pagina.click('dialog >> text=Salvar');
  assert.match(await pagina.textContent('dialog .alerta-erro'), /obrigatórios/);
  await pagina.fill('dialog input[name=razao_social]', '[DEMO] Cliente criado no teste e2e');
  await pagina.fill('dialog input[name=email]', 'email-invalido');
  await pagina.click('dialog >> text=Salvar');
  await pagina.waitForSelector('dialog [aria-invalid=true]');
  assert.match(await pagina.textContent('dialog .alerta-erro'), /inválid/i);
  await pagina.fill('dialog input[name=email]', 'e2e@exemplo.demo');
  await pagina.click('dialog >> text=Salvar');
  await pagina.waitForSelector('h1:has-text("Cliente criado no teste e2e")');
  const r = await query("SELECT count(*)::int AS n FROM cliente WHERE razao_social LIKE '%teste e2e%'");
  assert.equal(r.rows[0].n, 1);
});

test('fluxo de conferência: avaliar, gerar parecer, aprovar e emitir relatório', { skip: !temNavegador && 'navegador não encontrado' }, async () => {
  await ir('/conferencia/10');
  await pagina.waitForSelector('text=Salvar seleção e avaliar');
  await pagina.click('text=Salvar seleção e avaliar');
  await pagina.waitForSelector('table.conferencia');
  const linhaN = pagina.locator('table.conferencia tr', { hasText: 'Nitrogênio Amoniacal' });
  assert.match(await linhaN.textContent(), /Não atende/);
  assert.match(await linhaN.textContent(), /até 20 mg\/L/);
  const linhaDQO = pagina.locator('table.conferencia tr', { hasText: 'DQO' });
  assert.match(await linhaDQO.textContent(), /Não avaliado/);
  const sugestao = await pagina.textContent('.nota:has-text("Texto sugerido")');
  assert.match(sugestao, /atendem às especificações aplicadas neste documento, exceto o parâmetro Nitrogênio Amoniacal/);
  await pagina.click('text=usar este texto');
  await pagina.click('text=Aprovar e liberar');
  await pagina.click('dialog button:has-text("Aprovar e liberar")');
  await pagina.waitForSelector('h1:has-text("Relatório de ensaio"), .alerta-erro');
  const erroTela = await pagina.$('.alerta-erro');
  assert.equal(erroTela ? await erroTela.textContent() : null, null, 'aprovação exibiu erro');
  const folha = await pagina.textContent('article.folha');
  assert.match(folha, /exceto o parâmetro Nitrogênio Amoniacal/);
  assert.match(folha, /Ricardo Demo Alves/);
  const st = await query("SELECT status_relatorio, status_aprovacao FROM relatorio WHERE id_relatorio = (SELECT max(id_relatorio) FROM relatorio WHERE fk_amostra_id_amostra = 10)");
  assert.deepEqual(st.rows[0], { status_relatorio: 'LIBERADO', status_aprovacao: 'APROVADO' });
});

test('análise histórica desenha gráfico e lista padrões', { skip: !temNavegador && 'navegador não encontrado' }, async () => {
  const ids = (await query(`SELECT p.id_ponto_coleta, e.id_ensaio FROM ponto_coleta p, ensaio e WHERE p.codigo_ponto = 'ETE-SAIDA' AND e.codigo_ensaio = '106'`)).rows[0];
  const classe = (await query(`SELECT cl.id_classe_legislacao FROM classe_legislacao cl JOIN legislacao_classe_possui p ON p.fk_classe_legislacao_id_classe_legislacao = cl.id_classe_legislacao
     JOIN legislacao l ON l.id_legislacao = p.fk_legislacao_id_legislacao WHERE l.nome_legislacao = 'Resolução CONSEMA nº 299'`)).rows[0].id_classe_legislacao;
  await ir(`/historico?ponto=${ids.id_ponto_coleta}&ensaio=${ids.id_ensaio}&classe=${classe}`);
  await pagina.waitForSelector('.grafico svg');
  const marcadoresFalha = await pagina.$$eval('.grafico svg rect[width="10"]', (xs) => xs.length);
  assert.equal(marcadoresFalha, 4, 'quatro resultados acima de 20 mg/L');
  const texto = await pagina.textContent('main');
  assert.match(texto, /Recorrência/);
  assert.match(texto, /Tendência/);
  await pagina.screenshot({ path: 'tests/e2e/historico.png', fullPage: true });
  assert.deepEqual(errosConsole, []);
});
