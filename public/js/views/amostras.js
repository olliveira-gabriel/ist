import { api, qs } from '../api.js';
import { h, limpar, tabela, formulario, modal, toast, confirmar, cabecalho, opcoes, fmtDataHora, fmtData, fmtNum, seloStatus, carregando } from '../ui.js';

const STATUS = ['COLETADA', 'RECEBIDA', 'LIBERADA', 'EM_ENSAIO', 'EM_CONFERENCIA', 'CONCLUIDA', 'PENDENTE', 'CANCELADA'];
const optStatus = STATUS.map((s) => ({ valor: s, texto: s.replace('_', ' ').toLowerCase() }));

async function abrirFormAmostra(amostra, aoSalvar) {
  const [pontos, origens, prox] = await Promise.all([api.get('/pontos'), api.get('/origens'), amostra ? null : api.get('/amostras/proximo-codigo')]);
  let m;
  const f = formulario([
    { nome: 'codigo_interno', rotulo: 'Código interno', tipo: 'number', obrigatorio: true },
    { nome: 'codigo_externo', rotulo: 'Código externo (cliente)', max: 30 },
    { nome: 'status_amostra', rotulo: 'Status', tipo: 'select', semVazio: true, opcoes: optStatus },
    { nome: 'fk_ponto_coleta_id_ponto_coleta', rotulo: 'Ponto de coleta', tipo: 'select', obrigatorio: true, largo: true, opcoes: opcoes(pontos, 'id_ponto_coleta', (p) => `${p.razao_social} — ${p.codigo_ponto} (${p.nome_ponto})`) },
    { nome: 'fk_origem_amostra_id_origem', rotulo: 'Origem da amostra', tipo: 'select', obrigatorio: true, opcoes: opcoes(origens, 'id_origem', (o) => `${o.descricao} · ${o.nome_matriz}`), ajuda: 'Define quais critérios das listas se aplicam.' },
    { nome: 'data_hora_coleta', rotulo: 'Data/hora da coleta', tipo: 'datetime-local', obrigatorio: true },
    { nome: 'data_hora_recebimento', rotulo: 'Data/hora do recebimento', tipo: 'datetime-local' },
    { nome: 'temperatura_ambiente', rotulo: 'Temperatura ambiente (°C)', tipo: 'number' },
    { nome: 'temperatura_transporte', rotulo: 'Temperatura de transporte (°C)', tipo: 'number' },
    { nome: 'condicao_climatica', rotulo: 'Condição climática', tipo: 'textarea', largo: true },
    { nome: 'observacao', rotulo: 'Observações (integridade, conservação)', tipo: 'textarea', largo: true },
  ], amostra || { codigo_interno: prox.codigo, status_amostra: 'COLETADA' }, {
    aoCancelar: () => m.fechar(),
    aoEnviar: async (v) => {
      const r = amostra ? await api.put(`/amostras/${amostra.id_amostra}`, v) : await api.post('/amostras', v);
      toast(r.mensagem); m.fechar(); aoSalvar && aoSalvar(r);
    },
  });
  m = modal(amostra ? `Editar amostra ${amostra.codigo_interno}` : 'Registrar amostra', f.el);
}

export async function render(el, { id, params }) {
  if (id) return detalhe(el, Number(id));
  const status = h('select', { 'aria-label': 'Status' }, h('option', { value: '' }, 'Todos'), optStatus.map((o) => h('option', { value: o.valor }, o.texto)));
  status.value = params.status || '';
  const busca = h('input', { type: 'search', placeholder: 'Código, cliente ou ponto', 'aria-label': 'Buscar amostra' });
  const lista = h('div', {}, carregando());
  const carregar = async () => {
    const dados = await api.get(`/amostras${qs({ status: status.value, busca: busca.value })}`);
    limpar(lista, tabela([
      { titulo: 'Código', render: (a) => h('strong', {}, String(a.codigo_interno)) },
      { titulo: 'Coleta', render: (a) => fmtDataHora(a.data_hora_coleta) },
      { titulo: 'Cliente / ponto', render: (a) => h('div', {}, a.razao_social, h('div', { class: 'muted pequeno' }, `${a.codigo_ponto} · ${a.nome_ponto}`)) },
      { titulo: 'Origem', campo: 'origem' },
      { titulo: 'Resultados', classe: 'num', render: (a) => `${a.qtd_validados}/${a.qtd_resultados} validados` },
      { titulo: 'Status', render: (a) => seloStatus(a.status_amostra) },
    ], dados, { aoClicar: (a) => { location.hash = `#/amostras/${a.id_amostra}`; }, vazio: 'Nenhuma amostra encontrada.' }));
  };
  let t;
  busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });
  status.addEventListener('change', carregar);
  limpar(el,
    cabecalho('Amostras e resultados', 'Registro da amostragem, recebimento e lançamento dos resultados (UC07, UC09, UC12, UC13).',
      h('button', { class: 'btn btn-primario', onclick: () => abrirFormAmostra(null, (r) => { location.hash = `#/amostras/${r.id_amostra}`; }) }, '+ Registrar amostra')),
    h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Status'), status), h('div', { class: 'campo' }, h('label', {}, 'Buscar'), busca)),
    lista);
  await carregar();
}

async function abrirFormResultado(amostra, resultado, aoSalvar) {
  const [ensaios, celulas, profs] = await Promise.all([api.get('/ensaios?limite=1000'), api.get('/celulas'), api.get('/profissionais')]);
  let m;
  const f = formulario([
    { nome: 'fk_ensaio_id_ensaio', rotulo: 'Ensaio', tipo: 'select', obrigatorio: true, largo: true, opcoes: opcoes(ensaios, 'id_ensaio', (e) => `${e.descricao} (${e.codigo_ensaio})${e.unidade ? ` — ${e.unidade}` : ''}`) },
    { nome: 'resultado_original', rotulo: 'Resultado', obrigatorio: true, max: 50, ajuda: 'Número (ex.: 7,91), "<LQ" (ex.: <5,00) ou Ausente/Presente.' },
    { nome: 'limite_quantificacao', rotulo: 'Limite de quantificação (LQ)', tipo: 'number' },
    { nome: 'limite_deteccao', rotulo: 'Limite de detecção (LD)', tipo: 'number' },
    { nome: 'lote', rotulo: 'Lote', max: 20 },
    { nome: 'data_inicio_ensaio', rotulo: 'Início do ensaio', tipo: 'date' },
    { nome: 'data_conclusao_ensaio', rotulo: 'Conclusão do ensaio', tipo: 'date' },
    { nome: 'fk_celula_realizacao_id_celula', rotulo: 'Célula de realização', tipo: 'select', opcoes: opcoes(celulas, 'id_celula', (c) => `${c.sigla} — ${c.descricao || ''}`) },
    { nome: 'fk_profissional_id_profissional', rotulo: 'Analista', tipo: 'select', opcoes: opcoes(profs.filter((p) => ['ANALISTA', 'RESPONSAVEL_TECNICO'].includes(p.perfil_acesso)), 'id_profissional', 'nome') },
  ], resultado || { data_inicio_ensaio: new Date().toISOString().slice(0, 10) }, {
    aoCancelar: () => m.fechar(),
    aoEnviar: async (v) => {
      const corpo = { ...v, fk_amostra_id_amostra: amostra.id_amostra };
      const r = resultado ? await api.put(`/resultados/${resultado.id_resultado}`, corpo) : await api.post('/resultados', corpo);
      toast(r.mensagem); m.fechar(); aoSalvar && aoSalvar();
    },
  });
  m = modal(resultado ? 'Corrigir resultado' : `Lançar resultado — amostra ${amostra.codigo_interno}`, f.el);
}

async function detalhe(el, id) {
  const a = await api.get(`/amostras/${id}`);
  const recarregar = () => detalhe(el, id);
  const validar = async (r, status) => {
    try { toast((await api.post(`/resultados/${r.id_resultado}/validacao`, { status_resultado: status })).mensagem); recarregar(); } catch (e) { toast(e.message, 'erro'); }
  };
  const pendentes = a.resultados.filter((r) => r.status_resultado === 'LANCADO');
  const statusSel = h('select', { 'aria-label': 'Alterar status' }, optStatus.map((o) => h('option', { value: o.valor }, o.texto)));
  statusSel.value = a.status_amostra;
  statusSel.addEventListener('change', async () => {
    try { toast((await api.patch(`/amostras/${id}/status`, { status_amostra: statusSel.value })).mensagem); recarregar(); } catch (e) { toast(e.message, 'erro'); }
  });

  limpar(el,
    cabecalho(`Amostra ${a.codigo_interno}`, `${a.razao_social} · ${a.codigo_ponto} — ${a.nome_ponto}`,
      h('a', { class: 'btn', href: '#/amostras' }, '← Voltar'),
      h('button', { class: 'btn', onclick: () => abrirFormAmostra(a, recarregar) }, 'Editar'),
      h('a', { class: 'btn btn-primario', href: `#/conferencia/${id}` }, 'Conferência e parecer →')),
    h('section', { class: 'cartao' },
      h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Dados da amostra'), h('div', { class: 'acoes' }, h('label', { class: 'pequeno muted' }, 'Status '), statusSel)),
      h('dl', { class: 'dados' },
        ...[['Código externo', a.codigo_externo], ['Origem', `${a.origem} (${a.nome_matriz})`], ['Coleta', fmtDataHora(a.data_hora_coleta)],
          ['Recebimento', fmtDataHora(a.data_hora_recebimento)], ['Temp. ambiente', a.temperatura_ambiente !== null ? `${fmtNum(a.temperatura_ambiente, 1)} °C` : '—'],
          ['Temp. transporte', a.temperatura_transporte !== null ? `${fmtNum(a.temperatura_transporte, 1)} °C` : '—'],
          ['Condição climática', a.condicao_climatica], ['Observação', a.observacao]]
          .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v || '—'))))),
    h('section', { class: 'cartao' },
      h('div', { class: 'cartao-titulo' },
        h('h2', {}, `Resultados de ensaio (${a.resultados.length})`),
        h('div', { class: 'acoes' },
          pendentes.length ? h('button', { class: 'btn', onclick: async () => {
            if (!(await confirmar(`Validar os ${pendentes.length} resultado(s) lançado(s)?`))) return;
            for (const r of pendentes) { try { await api.post(`/resultados/${r.id_resultado}/validacao`, { status_resultado: 'VALIDADO' }); } catch (e) { toast(e.message, 'erro'); return; } }
            toast('Resultados validados.'); recarregar();
          } }, `Validar pendentes (${pendentes.length})`) : null,
          h('button', { class: 'btn btn-primario', onclick: () => abrirFormResultado(a, null, recarregar) }, '+ Lançar resultado'))),
      tabela([
        { titulo: 'Ensaio', render: (r) => h('div', {}, r.ensaio, h('div', { class: 'muted pequeno' }, `cód. ${r.codigo_ensaio}`)) },
        { titulo: 'Resultado', classe: 'num', render: (r) => h('strong', {}, r.resultado_original) },
        { titulo: 'Unidade', campo: 'unidade' },
        { titulo: 'LQ', classe: 'num', render: (r) => fmtNum(r.limite_quantificacao) },
        { titulo: 'Lote', campo: 'lote' },
        { titulo: 'Célula', campo: 'celula' },
        { titulo: 'Conclusão', render: (r) => fmtData(r.data_conclusao_ensaio) },
        { titulo: 'Analista', campo: 'profissional' },
        { titulo: 'Situação', render: (r) => seloStatus(r.status_resultado) },
        { titulo: '', render: (r) => h('div', { class: 'acoes' },
          r.status_resultado === 'LANCADO' ? [
            h('button', { class: 'btn btn-pequeno btn-sucesso', onclick: () => validar(r, 'VALIDADO') }, 'Validar'),
            h('button', { class: 'btn btn-pequeno', onclick: () => validar(r, 'REPROVADO') }, 'Reprovar'),
            h('button', { class: 'btn btn-pequeno', onclick: () => abrirFormResultado(a, r, recarregar) }, 'Corrigir'),
            h('button', { class: 'btn btn-pequeno btn-perigo', onclick: async () => {
              if (!(await confirmar('Excluir este resultado?', { perigo: true, textoOk: 'Excluir' }))) return;
              try { toast((await api.del(`/resultados/${r.id_resultado}`)).mensagem); recarregar(); } catch (e) { toast(e.message, 'erro'); }
            } }, 'Excluir')]
            : h('button', { class: 'btn btn-pequeno', onclick: () => validar(r, 'LANCADO') }, 'Reabrir')) },
      ], a.resultados, { vazio: 'Nenhum resultado lançado para esta amostra.' }),
      h('p', { class: 'muted pequeno' }, 'A validação exige o perfil Analista ou Responsável técnico (selecione no topo da tela).')),
    a.relatorios.length ? h('section', { class: 'cartao' }, h('h2', {}, 'Relatórios'),
      tabela([
        { titulo: 'Número', render: (r) => h('a', { href: `#/relatorios/${r.id_relatorio}` }, r.numero_relatorio) },
        { titulo: 'Emissão', render: (r) => fmtData(r.data_emissao) },
        { titulo: 'Status', render: (r) => seloStatus(r.status_relatorio) },
      ], a.relatorios)) : null,
  );
  if (!a.resultados.length && a.status_amostra === 'COLETADA') el.append(h('p', { class: 'nota' }, 'Fluxo sugerido: registre o recebimento (status "Recebida"), libere para os laboratórios e lance os resultados.'));
}
