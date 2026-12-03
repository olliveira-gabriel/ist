'use strict';
/**
 * Testes de integração: API HTTP + regras de negócio + banco PostgreSQL (PGlite em memória,
 * ou PostgreSQL real com TEST_DATABASE_URL). O banco é recriado com os scripts da entrega.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { prepararBanco, idPerfil, cabecalhoPerfil, SENHA_TESTE, desconectar } = require('../helpers');
const { criarApp } = require('../../src/app');
const { query } = require('../../src/db');

let app;
let http; // cliente HTTP já autenticado (perfil recepção); .set(como(...)) troca o perfil
const perfis = {};
const cabecalhos = {};
const como = (perfil) => cabecalhos[perfil];
const um = async (sql, p = []) => (await query(sql, p)).rows[0];

before(async () => {
  await prepararBanco();
  app = criarApp();
  for (const p of ['RECEPCAO', 'ANALISTA', 'RESPONSAVEL_TECNICO', 'GESTOR_QUALIDADE']) {
    perfis[p] = await idPerfil(query, p);
    cabecalhos[p] = await cabecalhoPerfil(query, p);
  }
  http = request.agent(app).set(cabecalhos.RECEPCAO);
});

describe('autenticação (login)', () => {
  const emailRT = 'd005@exemplo.demo';

  test('sem login, a API recusa o acesso; saúde e login continuam públicos', async () => {
    await request(app).get('/api/clientes').expect(401);
    await request(app).get('/api/sessao').expect(401);
    await request(app).get('/api/saude').expect(200);
    await request(app).get('/api/clientes').set('Authorization', 'Bearer abc.def').expect(401);
  });

  test('login com senha errada ou e-mail inexistente recebe a mesma mensagem', async () => {
    const a = await request(app).post('/api/auth/login').send({ email: emailRT, senha: 'errada-123' }).expect(401);
    const b = await request(app).post('/api/auth/login').send({ email: 'ninguem@exemplo.demo', senha: 'errada-123' }).expect(401);
    assert.equal(a.body.erro, b.body.erro);
    const c = await request(app).post('/api/auth/login').send({}).expect(422);
    assert.deepEqual(c.body.detalhes.map((d) => d.campo).sort(), ['email', 'senha']);
  });

  test('login correto devolve token que dá acesso e identifica o profissional', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'D005@Exemplo.Demo', senha: SENHA_TESTE }).expect(200);
    assert.ok(r.body.token && r.body.expira_em);
    assert.equal(r.body.profissional.perfil_acesso, 'RESPONSAVEL_TECNICO');
    assert.equal(r.body.profissional.senha_hash, undefined);
    const s = await request(app).get('/api/sessao').set('Authorization', `Bearer ${r.body.token}`).expect(200);
    assert.equal(s.body.profissional.email, emailRT);
    const adulterado = r.body.token.slice(0, -2) + (r.body.token.endsWith('AA') ? 'BB' : 'AA');
    await request(app).get('/api/sessao').set('Authorization', `Bearer ${adulterado}`).expect(401);
  });

  test('a lista de profissionais não expõe o hash da senha', async () => {
    const r = await http.get('/api/profissionais').expect(200);
    assert.ok(r.body.length > 0);
    assert.ok(r.body.every((p) => !('senha_hash' in p)));
    const h = await um('SELECT senha_hash FROM profissional WHERE email = $1', [emailRT]);
    assert.match(h.senha_hash, /^scrypt\$/);
    assert.ok(!h.senha_hash.includes(SENHA_TESTE));
  });

  test('troca de senha: confere a atual, invalida o token antigo e aceita a nova', async () => {
    const email = 'd004@exemplo.demo'; // segundo analista: não é usado pelos demais testes
    const login = await request(app).post('/api/auth/login').send({ email, senha: SENHA_TESTE }).expect(200);
    const antigo = { Authorization: `Bearer ${login.body.token}` };
    await request(app).put('/api/auth/senha').set(antigo).send({ senha_atual: 'errada-123', nova_senha: 'nova-senha-456' }).expect(422);
    await request(app).put('/api/auth/senha').set(antigo).send({ senha_atual: SENHA_TESTE, nova_senha: 'curta' }).expect(422);
    const t = await request(app).put('/api/auth/senha').set(antigo).send({ senha_atual: SENHA_TESTE, nova_senha: 'nova-senha-456' }).expect(200);
    await request(app).get('/api/sessao').set(antigo).expect(401);
    await request(app).get('/api/sessao').set('Authorization', `Bearer ${t.body.token}`).expect(200);
    await request(app).post('/api/auth/login').send({ email, senha: SENHA_TESTE }).expect(401);
    await request(app).post('/api/auth/login').send({ email, senha: 'nova-senha-456' }).expect(200);
  });

  test('profissional inativo perde o acesso', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'd001@exemplo.demo', senha: SENHA_TESTE }).expect(200);
    await query("UPDATE profissional SET ativo = false WHERE email = 'd001@exemplo.demo'");
    await request(app).get('/api/sessao').set('Authorization', `Bearer ${login.body.token}`).expect(401);
    await request(app).post('/api/auth/login').send({ email: 'd001@exemplo.demo', senha: SENHA_TESTE }).expect(401);
    await query("UPDATE profissional SET ativo = true WHERE email = 'd001@exemplo.demo'");
  });

  test('muitas tentativas erradas bloqueiam o e-mail temporariamente', async () => {
    const email = 'd002@exemplo.demo';
    for (let i = 0; i < 10; i++) await request(app).post('/api/auth/login').send({ email, senha: 'errada-123' }).expect(401);
    await request(app).post('/api/auth/login').send({ email, senha: SENHA_TESTE }).expect(429);
  });

  test('CORS libera apenas as origens configuradas', async () => {
    process.env.CORS_ORIGINS = 'https://exemplo.github.io';
    const appCors = criarApp();
    const ok = await request(appCors).options('/api/clientes').set('Origin', 'https://exemplo.github.io').expect(204);
    assert.equal(ok.headers['access-control-allow-origin'], 'https://exemplo.github.io');
    assert.match(ok.headers['access-control-allow-headers'], /Authorization/);
    const outro = await request(appCors).get('/api/saude').set('Origin', 'https://malicioso.example').expect(200);
    assert.equal(outro.headers['access-control-allow-origin'], undefined);
    delete process.env.CORS_ORIGINS;
  });
});
after(desconectar);

describe('banco de dados: povoamento e integridade', () => {
  test('scripts de criação e povoamento carregam todas as tabelas', async () => {
    const tabelas = ['cliente', 'matriz', 'origem_amostra', 'ponto_coleta', 'amostra', 'proposta_comercial', 'item_proposta', 'ensaio',
      'unidade_medida', 'celula_realizacao', 'resultado_ensaio', 'profissional', 'relatorio', 'legislacao', 'orgao_emissor',
      'classe_legislacao', 'criterio_regulatorio', 'legislacao_classe_possui', 'contem', 'avaliacao_conformidade', 'alerta_desvio'];
    for (const t of tabelas) {
      const r = await um(`SELECT count(*)::int AS n FROM ${t}`);
      assert.ok(r.n > 0, `tabela ${t} vazia`);
    }
    assert.equal((await um('SELECT count(*)::int AS n FROM criterio_regulatorio')).n, 661);
  });

  test('chave estrangeira impede amostra com ponto inexistente', async () => {
    await assert.rejects(query(`INSERT INTO amostra (codigo_interno, data_hora_coleta, fk_ponto_coleta_id_ponto_coleta, fk_origem_amostra_id_origem)
      VALUES (99999, now(), 9999, 1)`), { code: '23503' });
  });

  test('restrições CHECK e UNIQUE do esquema', async () => {
    await assert.rejects(query("INSERT INTO criterio_regulatorio (valor_min_permitido, valor_max_permitido, fk_classe_legislacao_id_classe_legislacao, fk_ensaio_id_ensaio) VALUES (10, 1, 1, 1)"), { code: '23514' });
    await assert.rejects(query("INSERT INTO resultado_ensaio (resultado_original, status_resultado, fk_ensaio_id_ensaio, fk_amostra_id_amostra) VALUES ('1','XYZ',1,1)"), { code: '23514' });
    const c = await um('SELECT fk_classe_legislacao_id_classe_legislacao AS cl, fk_ensaio_id_ensaio AS e, fk_origem_amostra_id_origem AS o FROM criterio_regulatorio LIMIT 1');
    await assert.rejects(query('INSERT INTO criterio_regulatorio (valor_max_permitido, fk_classe_legislacao_id_classe_legislacao, fk_ensaio_id_ensaio, fk_origem_amostra_id_origem) VALUES (1,$1,$2,$3)', [c.cl, c.e, c.o]), { code: '23505' });
  });

  test('uma classe não pode pertencer a duas legislações (E4)', async () => {
    const p = await um('SELECT * FROM legislacao_classe_possui LIMIT 1');
    const outra = await um('SELECT id_legislacao FROM legislacao WHERE id_legislacao <> $1 LIMIT 1', [p.fk_legislacao_id_legislacao]);
    await assert.rejects(query('INSERT INTO legislacao_classe_possui VALUES ($1,$2)', [outra.id_legislacao, p.fk_classe_legislacao_id_classe_legislacao]), { code: '23505' });
  });
});

describe('cadastros (CRUD)', () => {
  let idCliente, idPonto;
  test('cliente: obrigatórios e formato são validados', async () => {
    const r = await http.post('/api/clientes').send({ email: 'x' }).expect(422);
    const campos = r.body.detalhes.map((d) => d.campo);
    assert.ok(campos.includes('razao_social'));
    assert.ok(campos.includes('email'));
  });
  test('cliente: cria, consulta, altera e não duplica CNPJ', async () => {
    const r = await http.post('/api/clientes').send({ razao_social: '[DEMO] Teste Integração', cnpj: '11.111.111/0001-11' }).expect(201);
    idCliente = r.body.id_cliente;
    const g = await http.get(`/api/clientes/${idCliente}`).expect(200);
    assert.equal(g.body.razao_social, '[DEMO] Teste Integração');
    await http.put(`/api/clientes/${idCliente}`).send({ razao_social: '[DEMO] Teste Integração Alterado', cnpj: '11.111.111/0001-11' }).expect(200);
    assert.equal((await um('SELECT razao_social FROM cliente WHERE id_cliente = $1', [idCliente])).razao_social, '[DEMO] Teste Integração Alterado');
    const dup = await http.post('/api/clientes').send({ razao_social: 'Outro', cnpj: '11.111.111/0001-11' }).expect(409);
    assert.match(dup.body.erro, /CNPJ/);
  });
  test('ponto de coleta: valida coordenadas, cria e filtra por cliente', async () => {
    await http.post('/api/pontos').send({ codigo_ponto: 'P1', nome_ponto: 'Ponto', latitude: 120, fk_cliente_id_cliente: idCliente }).expect(422);
    const r = await http.post('/api/pontos').send({ codigo_ponto: 'P1', nome_ponto: 'Ponto teste', latitude: -26.9, longitude: -49.1, fk_cliente_id_cliente: idCliente }).expect(201);
    idPonto = r.body.id_ponto_coleta;
    const l = await http.get(`/api/pontos?cliente=${idCliente}`).expect(200);
    assert.equal(l.body.length, 1);
    await http.post('/api/pontos').send({ codigo_ponto: 'P1', nome_ponto: 'Repetido', fk_cliente_id_cliente: idCliente }).expect(409);
  });
  test('cliente com amostras não pode ser excluído; sem amostras, sim (CASCADE nos pontos)', async () => {
    const comAmostras = await um("SELECT id_cliente FROM cliente WHERE cnpj = '00.000.000/0001-91'");
    const r = await http.delete(`/api/clientes/${comAmostras.id_cliente}`).expect(409);
    assert.match(r.body.erro, /em uso/);
    await http.delete(`/api/clientes/${idCliente}`).expect(200);
    assert.equal((await um('SELECT count(*)::int AS n FROM ponto_coleta WHERE id_ponto_coleta = $1', [idPonto])).n, 0);
    await http.get(`/api/clientes/${idCliente}`).expect(404);
  });
  test('proposta com itens: cria, altera itens e valida datas', async () => {
    const cli = await um('SELECT id_cliente FROM cliente LIMIT 1');
    const e = await um("SELECT id_ensaio FROM ensaio WHERE codigo_ensaio = '106'");
    await http.post('/api/propostas').send({ numero_proposta: 'PT-1', data_inicio: '2026-05-01', data_fim: '2026-01-01', fk_cliente_id_cliente: cli.id_cliente }).expect(422);
    const r = await http.post('/api/propostas').send({ numero_proposta: 'PT-1', data_inicio: '2026-05-01', fk_cliente_id_cliente: cli.id_cliente,
      itens: [{ fk_ensaio_id_ensaio: e.id_ensaio, quantidade_prevista: 12, frequencia: 'Mensal' }] }).expect(201);
    const g = await http.get(`/api/propostas/${r.body.id_proposta}`).expect(200);
    assert.equal(g.body.itens.length, 1);
    await http.put(`/api/propostas/${r.body.id_proposta}`).send({ numero_proposta: 'PT-1', data_inicio: '2026-05-01', fk_cliente_id_cliente: cli.id_cliente, itens: [] }).expect(200);
    assert.equal((await http.get(`/api/propostas/${r.body.id_proposta}`)).body.itens.length, 0);
    await http.post('/api/propostas').send({ numero_proposta: 'PT-2', data_inicio: '2026-05-01', fk_cliente_id_cliente: cli.id_cliente, itens: [{ fk_ensaio_id_ensaio: e.id_ensaio, quantidade_prevista: 0 }] }).expect(422);
    await http.delete(`/api/propostas/${r.body.id_proposta}`).expect(200);
  });
});

describe('amostras, resultados e conferência (fluxo completo)', () => {
  let idAmostra, idRel, ids;
  before(async () => {
    ids = {
      ponto: (await um("SELECT id_ponto_coleta AS id FROM ponto_coleta WHERE codigo_ponto = 'ETA-SAIDA'")).id,
      origemTratada: (await um("SELECT id_origem AS id FROM origem_amostra WHERE descricao = 'Água Tratada'")).id,
      gm888: (await um("SELECT id_legislacao AS id FROM legislacao WHERE nome_legislacao LIKE 'Portaria GM/MS%'")).id,
      ses: (await um("SELECT id_legislacao AS id FROM legislacao WHERE nome_legislacao LIKE 'Portaria SES%'")).id,
    };
    ids.classeGm = (await um(`SELECT c.id_classe_legislacao AS id FROM classe_legislacao c JOIN legislacao_classe_possui p ON p.fk_classe_legislacao_id_classe_legislacao = c.id_classe_legislacao
      WHERE p.fk_legislacao_id_legislacao = $1 AND c.nome_classe = 'Sem classe'`, [ids.gm888])).id;
    ids.classeSes = (await um(`SELECT p.fk_classe_legislacao_id_classe_legislacao AS id FROM legislacao_classe_possui p WHERE p.fk_legislacao_id_legislacao = $1`, [ids.ses])).id;
  });

  test('amostra: data de recebimento anterior à coleta é rejeitada', async () => {
    await http.post('/api/amostras').send({ codigo_interno: 90001, data_hora_coleta: '2026-11-10T10:00', data_hora_recebimento: '2026-11-09T10:00',
      fk_ponto_coleta_id_ponto_coleta: ids.ponto, fk_origem_amostra_id_origem: ids.origemTratada }).expect(422);
  });
  test('amostra: registro e lançamento de resultados (numérico, <LQ, qualitativo)', async () => {
    const r = await http.post('/api/amostras').send({ codigo_interno: 90001, data_hora_coleta: '2026-11-15T08:00', data_hora_recebimento: '2026-11-15T12:00',
      fk_ponto_coleta_id_ponto_coleta: ids.ponto, fk_origem_amostra_id_origem: ids.origemTratada, status_amostra: 'RECEBIDA' }).expect(201);
    idAmostra = r.body.id_amostra;
    await http.post('/api/amostras').send({ codigo_interno: 90001, data_hora_coleta: '2026-11-15T08:00', fk_ponto_coleta_id_ponto_coleta: ids.ponto, fk_origem_amostra_id_origem: ids.origemTratada }).expect(409);
    const ens = async (cod) => (await um('SELECT id_ensaio FROM ensaio WHERE codigo_ensaio = $1', [cod])).id_ensaio;
    const lancar = (cod, valor, lq) => ens(cod).then((id) => http.post('/api/resultados').send({ fk_amostra_id_amostra: idAmostra, fk_ensaio_id_ensaio: id, resultado_original: valor, limite_quantificacao: lq }));
    assert.equal((await lancar('793', '9,4')).status, 201);          // pH acima de 9 -> não atende
    assert.equal((await lancar('231', '<0,01', 0.01)).status, 201);  // ferro <LQ -> atende
    assert.equal((await lancar('56', 'Ausente')).status, 201);       // coliformes P/A -> atende
    assert.equal((await lancar('15161', '0,08', 0.01)).status, 201); // fipronil: GM888 atende, SES não atende
    assert.equal((await lancar('52', '3,1')).status, 201);           // clorofila: sem critério p/ água tratada
    const invalido = await lancar('793', 'sete');
    assert.equal(invalido.status, 422);
    const ferro = await um(`SELECT operador_resultado, valor_numerico FROM resultado_ensaio WHERE fk_amostra_id_amostra = $1 AND resultado_original = '<0,01'`, [idAmostra]);
    assert.deepEqual(ferro, { operador_resultado: '<', valor_numerico: 0.01 });
  });
  test('relatório: no máximo 3 legislações, sem repetição, classe da própria legislação', async () => {
    const leg = (l, c) => ({ id_legislacao: l, id_classe_legislacao: c });
    await http.post('/api/relatorios').send({ fk_amostra_id_amostra: idAmostra, legislacoes: [leg(ids.gm888, ids.classeGm), leg(ids.gm888, ids.classeGm)] }).expect(422);
    await http.post('/api/relatorios').send({ fk_amostra_id_amostra: idAmostra, legislacoes: [1, 2, 3, 4].map(() => leg(ids.gm888, ids.classeGm)) }).expect(422);
    const errada = await http.post('/api/relatorios').send({ fk_amostra_id_amostra: idAmostra, legislacoes: [leg(ids.gm888, ids.classeSes)] }).expect(422);
    assert.match(errada.body.erro, /classe escolhida não pertence/);
    const r = await http.post('/api/relatorios').send({ fk_amostra_id_amostra: idAmostra, legislacoes: [leg(ids.gm888, ids.classeGm), leg(ids.ses, ids.classeSes)] }).expect(201);
    idRel = r.body.id_relatorio;
    assert.match((await um('SELECT numero_relatorio FROM relatorio WHERE id_relatorio = $1', [idRel])).numero_relatorio, /^R-\d{4}-\d{4}$/);
    await http.post('/api/relatorios').send({ fk_amostra_id_amostra: idAmostra, legislacoes: [leg(ids.gm888, ids.classeGm)] }).expect(409);
  });
  test('avaliação automática compara com cada legislação e grava a rastreabilidade', async () => {
    const r = await http.post(`/api/relatorios/${idRel}/avaliar`).expect(200);
    const s = (cod, legNome) => r.body.linhas.find((l) => l.codigo_ensaio === cod && l.legislacao.includes(legNome)).situacao;
    assert.equal(s('793', 'GM/MS'), 'NAO_ATENDE');
    assert.equal(s('231', 'GM/MS'), 'ATENDE');
    assert.equal(s('56', 'GM/MS'), 'ATENDE');
    assert.equal(s('15161', 'GM/MS'), 'ATENDE');
    assert.equal(s('15161', 'SES'), 'NAO_ATENDE');
    assert.equal(s('52', 'GM/MS'), 'NAO_AVALIADO', 'sem critério: não é considerado conforme');
    assert.equal(s('793', 'SES'), 'NAO_AVALIADO');
    assert.equal(r.body.parecer.favoravel, false);
    assert.match(r.body.parecer.texto, /^Os resultados de ensaio atendem às especificações aplicadas neste documento, exceto os parâmetros /);
    assert.match(r.body.parecer.texto, /pH \(Portaria GM\/MS nº 888\/2021\)/);
    assert.match(r.body.parecer.texto, /Fipronil \(Portaria SES nº 1468\/2022\)/);
    assert.match(r.body.parecer.texto, /Sem critério aplicável cadastrado para: Clorofila a\./);
    const gravadas = await um('SELECT count(*)::int AS n, count(fk_criterio_id_criterio)::int AS com_criterio FROM avaliacao_conformidade WHERE fk_relatorio_id_relatorio = $1', [idRel]);
    assert.equal(gravadas.n, 10); // 5 resultados x 2 legislações
    const fip = await um(`SELECT av.limite_max_aplicado, av.unidade_aplicada FROM avaliacao_conformidade av JOIN resultado_ensaio r ON r.id_resultado = av.fk_resultado_id_resultado
       JOIN ensaio e ON e.id_ensaio = r.fk_ensaio_id_ensaio WHERE av.fk_relatorio_id_relatorio = $1 AND e.codigo_ensaio = '15161' AND av.situacao = 'NAO_ATENDE'`, [idRel]);
    assert.deepEqual(fip, { limite_max_aplicado: 0.06, unidade_aplicada: 'µg/L' });
  });
  test('validação de resultados exige perfil de analista ou responsável técnico', async () => {
    const r1 = await um('SELECT id_resultado FROM resultado_ensaio WHERE fk_amostra_id_amostra = $1 LIMIT 1', [idAmostra]);
    await request(app).post(`/api/resultados/${r1.id_resultado}/validacao`).send({ status_resultado: 'VALIDADO' }).expect(401);
    await http.post(`/api/resultados/${r1.id_resultado}/validacao`).set(como('RECEPCAO')).send({ status_resultado: 'VALIDADO' }).expect(403);
  });
  test('aprovação: só o RT, e só com resultados validados, avaliação e parecer', async () => {
    await http.post(`/api/relatorios/${idRel}/aprovar`).set(como('ANALISTA')).expect(403);
    const pend = await http.post(`/api/relatorios/${idRel}/aprovar`).set(como('RESPONSAVEL_TECNICO')).expect(422);
    assert.match(pend.body.erro, /não validado/);
    assert.match(pend.body.erro, /conclusão/);
    const res = (await query('SELECT id_resultado FROM resultado_ensaio WHERE fk_amostra_id_amostra = $1', [idAmostra])).rows;
    for (const r of res) await http.post(`/api/resultados/${r.id_resultado}/validacao`).set(como('ANALISTA')).send({ status_resultado: 'VALIDADO' }).expect(200);
    await http.put(`/api/relatorios/${idRel}/parecer`).send({ conclusao_geral: '' }).expect(422);
    await http.put(`/api/relatorios/${idRel}/parecer`).send({ conclusao_geral: 'Texto do parecer.', diagnostico: 'Recoleta sugerida.' }).expect(200);
    await http.post(`/api/relatorios/${idRel}/aprovar`).set(como('RESPONSAVEL_TECNICO')).expect(200);
    const rel = await um('SELECT status_relatorio, status_aprovacao, data_emissao IS NOT NULL AS emitido FROM relatorio WHERE id_relatorio = $1', [idRel]);
    assert.deepEqual(rel, { status_relatorio: 'LIBERADO', status_aprovacao: 'APROVADO', emitido: true });
    assert.equal((await um('SELECT status_amostra FROM amostra WHERE id_amostra = $1', [idAmostra])).status_amostra, 'CONCLUIDA');
  });
  test('relatório liberado bloqueia reavaliação e alteração dos resultados usados', async () => {
    await http.post(`/api/relatorios/${idRel}/avaliar`).expect(409);
    const r1 = await um('SELECT id_resultado FROM resultado_ensaio WHERE fk_amostra_id_amostra = $1 LIMIT 1', [idAmostra]);
    await http.delete(`/api/resultados/${r1.id_resultado}`).expect(409);
    await http.post(`/api/resultados/${r1.id_resultado}/validacao`).set(como('ANALISTA')).send({ status_resultado: 'LANCADO' }).expect(409);
    const det = await http.get(`/api/relatorios/${idRel}`).expect(200);
    assert.equal(det.body.avaliacoes.length, 10);
  });
});

describe('critérios e unidades', () => {
  test('conversão de unidade na amostra de demonstração (µg/L contra limite em mg/L)', async () => {
    const rel = await um(`SELECT r.id_relatorio FROM relatorio r JOIN amostra a ON a.id_amostra = r.fk_amostra_id_amostra
       JOIN ponto_coleta p ON p.id_ponto_coleta = a.fk_ponto_coleta_id_ponto_coleta WHERE p.codigo_ponto = 'REDE-CENTRO'`);
    const r = await http.post(`/api/relatorios/${rel.id_relatorio}/avaliar`).expect(200);
    const diclo = r.body.linhas.find((l) => l.codigo_ensaio === '690');
    assert.equal(diclo.situacao, 'ATENDE');
    assert.match(diclo.justificativa, /convertido de 0,2 µg\/L/);
    assert.equal(r.body.linhas.find((l) => l.codigo_ensaio === '777').situacao, 'NAO_AVALIADO', 'critério descartado na importação (máx. = 0)');
    assert.equal(r.body.linhas.find((l) => l.codigo_ensaio === '348').situacao, 'INCONCLUSIVO', 'LQ acima do VMP');
  });
  test('cadastro de critério: perfil, coerência de limites e unicidade', async () => {
    const cl = await um("SELECT id_classe_legislacao AS id FROM classe_legislacao WHERE nome_classe = 'Sanitário'");
    const e = await um("SELECT id_ensaio AS id FROM ensaio WHERE codigo_ensaio = '93'");
    const base = { fk_classe_legislacao_id_classe_legislacao: cl.id, fk_ensaio_id_ensaio: e.id, valor_max_permitido: 150, texto_detalhado: '[DEMO] critério de teste' };
    await request(app).post('/api/criterios').send(base).expect(401);
    await http.post('/api/criterios').set(como('ANALISTA')).send(base).expect(403);
    await http.post('/api/criterios').set(como('GESTOR_QUALIDADE')).send({ ...base, valor_min_permitido: 200 }).expect(422);
    await http.post('/api/criterios').set(como('GESTOR_QUALIDADE')).send({ ...base, valor_max_permitido: null, texto_detalhado: null }).expect(422);
    const r = await http.post('/api/criterios').set(como('GESTOR_QUALIDADE')).send(base).expect(201);
    await http.post('/api/criterios').set(como('GESTOR_QUALIDADE')).send(base).expect(409);
    await http.delete(`/api/criterios/${r.body.id_criterio}`).set(como('GESTOR_QUALIDADE')).expect(200);
  });
  test('critério usado em avaliação não pode ser excluído (rastreabilidade)', async () => {
    const c = await um('SELECT fk_criterio_id_criterio AS id FROM avaliacao_conformidade WHERE fk_criterio_id_criterio IS NOT NULL LIMIT 1');
    await http.delete(`/api/criterios/${c.id}`).set(como('GESTOR_QUALIDADE')).expect(409);
  });
});

describe('análise histórica e alertas', () => {
  let ids;
  before(async () => {
    ids = await um(`SELECT p.id_ponto_coleta AS ponto, e.id_ensaio AS ensaio,
      (SELECT lp.fk_classe_legislacao_id_classe_legislacao FROM legislacao_classe_possui lp JOIN legislacao l ON l.id_legislacao = lp.fk_legislacao_id_legislacao WHERE l.nome_legislacao = 'Resolução CONSEMA nº 299') AS classe
      FROM ponto_coleta p, ensaio e WHERE p.codigo_ponto = 'ETE-SAIDA' AND e.codigo_ensaio = '106'`);
  });
  test('série ordenada, comparada ao limite, com tendência, desvio e recorrência', async () => {
    const r = await http.get(`/api/historico?ponto=${ids.ponto}&ensaio=${ids.ensaio}&classe=${ids.classe}`).expect(200);
    const datas = r.body.pontos.map((p) => p.data);
    assert.deepEqual(datas, [...datas].sort());
    assert.equal(r.body.pontos.length, 10);
    const tipos = r.body.analise.alertas.map((a) => a.tipo_alerta).sort();
    assert.deepEqual(tipos, ['DESVIO', 'RECORRENCIA', 'TENDENCIA']);
    assert.equal(r.body.analise.recorrencia.nao_atende, 4);
  });
  test('filtro de período e sem legislação: só estatística, com limitação informada', async () => {
    const r = await http.get(`/api/historico?ponto=${ids.ponto}&ensaio=${ids.ensaio}&de=2026-01-01&ate=2026-03-31`).expect(200);
    assert.equal(r.body.pontos.length, 3);
    assert.equal(r.body.analise.alertas.length, 0);
    assert.ok(r.body.analise.limitacoes.some((l) => /insuficientes/.test(l)));
    assert.ok(r.body.analise.limitacoes.some((l) => /legislação e classe/.test(l)));
    await http.get(`/api/historico?ponto=${ids.ponto}&ensaio=${ids.ensaio}&de=2026-05-01&ate=2026-01-01`).expect(422);
    await http.get('/api/historico?ponto=abc&ensaio=1').expect(422);
  });
  test('ponto com uma única amostra: sem conclusões', async () => {
    const p = await um(`SELECT p.id_ponto_coleta AS ponto, e.id_ensaio AS ensaio FROM ponto_coleta p, ensaio e WHERE p.codigo_ponto = 'POCO-01' AND e.codigo_ensaio = '877'`);
    const r = await http.get(`/api/historico?ponto=${p.ponto}&ensaio=${p.ensaio}`).expect(200);
    assert.equal(r.body.pontos.length, 1);
    assert.equal(r.body.analise.alertas.length, 0);
    assert.equal(r.body.analise.tendencia, null);
  });
  test('registrar alertas é idempotente e permite mudar o status', async () => {
    const corpo = { ponto: ids.ponto, ensaio: ids.ensaio, classe: ids.classe };
    const antes = (await um('SELECT count(*)::int AS n FROM alerta_desvio')).n;
    await http.post('/api/historico/alertas').send(corpo).expect(201);
    await http.post('/api/historico/alertas').send(corpo).expect(201);
    assert.equal((await um('SELECT count(*)::int AS n FROM alerta_desvio')).n, antes);
    const a = await um('SELECT id_alerta FROM alerta_desvio LIMIT 1');
    await http.patch(`/api/alertas/${a.id_alerta}`).send({ status_alerta: 'CIENTE' }).expect(200);
    await http.patch(`/api/alertas/${a.id_alerta}`).send({ status_alerta: 'QUALQUER' }).expect(422);
  });
});

describe('API e servidor', () => {
  test('painel, saúde, rota inexistente e SPA', async () => {
    const p = await http.get('/api/painel').expect(200);
    assert.ok(p.body.contagens.criterios > 0);
    await http.get('/api/saude').expect(200);
    await http.get('/api/nao-existe').expect(404);
    await http.get('/api/clientes/abc').expect(400);
    const html = await http.get('/qualquer/rota').expect(200);
    assert.match(html.text, /<!DOCTYPE html>/);
    assert.equal(html.headers['x-content-type-options'], 'nosniff');
  });
  test('JSON malformado devolve 400', async () => {
    await http.post('/api/clientes').set('Content-Type', 'application/json').send('{"x":').expect(400);
  });
});
