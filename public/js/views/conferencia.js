// Conferência da amostra: escolha das legislações, avaliação automática e parecer (UC14–UC16).
import { api } from '../api.js';
import { h, limpar, tabela, toast, confirmar, cabecalho, fmtDataHora, fmtNum, seloStatus, seloSituacao, caixaErro, modal, formulario, rotulo } from '../ui.js';

export async function render(el, ctx) {
  if (ctx.id) return conferir(el, Number(ctx.id), ctx);
  const fila = await api.get('/amostras?status=EM_CONFERENCIA');
  const busca = h('input', { type: 'search', placeholder: 'Código da amostra, cliente ou ponto', 'aria-label': 'Buscar amostra' });
  const resultado = h('div');
  let t;
  busca.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      if (!busca.value.trim()) { resultado.replaceChildren(); return; }
      const xs = await api.get(`/amostras?busca=${encodeURIComponent(busca.value.trim())}`);
      limpar(resultado, lista(xs.slice(0, 15)));
    }, 250);
  });
  const lista = (xs) => tabela([
    { titulo: 'Amostra', render: (a) => h('strong', {}, String(a.codigo_interno)) },
    { titulo: 'Coleta', render: (a) => fmtDataHora(a.data_hora_coleta) },
    { titulo: 'Cliente / ponto', render: (a) => h('div', {}, a.razao_social, h('div', { class: 'muted pequeno' }, a.nome_ponto)) },
    { titulo: 'Origem', campo: 'origem' },
    { titulo: 'Resultados', classe: 'num', render: (a) => `${a.qtd_validados}/${a.qtd_resultados} validados` },
    { titulo: 'Relatório', render: (a) => (a.id_relatorio ? 'Aberto' : 'Não aberto') },
    { titulo: 'Status', render: (a) => seloStatus(a.status_amostra) },
  ], xs, { aoClicar: (a) => { location.hash = `#/conferencia/${a.id_amostra}`; }, vazio: 'Nenhuma amostra.' });
  limpar(el,
    cabecalho('Conferência e parecer', 'Selecione a amostra. O sistema compara cada resultado com os limites da legislação e da classe escolhidas.'),
    h('section', { class: 'cartao' }, h('h2', {}, 'Aguardando conferência'), lista(fila)),
    h('section', { class: 'cartao' }, h('h2', {}, 'Outra amostra'), h('div', { class: 'filtros' }, h('div', { class: 'campo', style: 'flex:1' }, h('label', {}, 'Buscar'), busca)), resultado));
}

async function conferir(el, idAmostra, ctx) {
  const [amostra, opcoesLeg] = await Promise.all([api.get(`/amostras/${idAmostra}`), api.get('/legislacoes/classes')]);
  const rel = amostra.id_relatorio ? await api.get(`/relatorios/${amostra.id_relatorio}`) : null;
  const liberado = rel && rel.status_relatorio === 'LIBERADO';
  const recarregar = () => conferir(el, idAmostra, ctx);
  const msg = h('div');

  // -------------------- Seleção das legislações (até 3) --------------------
  const legislacoes = new Map();
  for (const o of opcoesLeg) {
    if (!legislacoes.has(o.id_legislacao)) legislacoes.set(o.id_legislacao, { nome: o.nome_legislacao, classes: [] });
    legislacoes.get(o.id_legislacao).classes.push(o);
  }
  const selecao = rel ? rel.legislacoes.map((l) => ({ id_legislacao: l.id_legislacao, id_classe_legislacao: l.id_classe_legislacao })) : [{}];
  const areaSel = h('div');
  const desenharSelecao = () => {
    limpar(areaSel, selecao.map((s, i) => {
      const selLeg = h('select', { 'aria-label': `Legislação ${i + 1}`, disabled: liberado || null }, h('option', { value: '' }, 'Selecione a legislação...'),
        [...legislacoes.entries()].map(([id, l]) => h('option', { value: id }, l.nome)));
      selLeg.value = s.id_legislacao || '';
      const selCl = h('select', { 'aria-label': `Classe da legislação ${i + 1}`, disabled: liberado || null });
      const preencherClasses = () => {
        const l = legislacoes.get(Number(selLeg.value));
        limpar(selCl, h('option', { value: '' }, l ? 'Selecione a classe...' : '—'),
          l ? l.classes.map((c) => h('option', { value: c.id_classe_legislacao }, `${c.nome_classe} (${c.qtd_criterios} critérios)`)) : []);
        if (l && l.classes.length === 1) { selCl.value = String(l.classes[0].id_classe_legislacao); s.id_classe_legislacao = l.classes[0].id_classe_legislacao; }
      };
      preencherClasses();
      if (s.id_classe_legislacao) selCl.value = String(s.id_classe_legislacao);
      selLeg.addEventListener('change', () => { s.id_legislacao = Number(selLeg.value) || null; s.id_classe_legislacao = null; preencherClasses(); });
      selCl.addEventListener('change', () => { s.id_classe_legislacao = Number(selCl.value) || null; });
      return h('div', { class: 'selecao-leg' },
        h('span', { class: 'ordem' }, `${i + 1}ª`),
        h('div', { class: 'campo' }, i === 0 ? h('label', {}, 'Legislação') : null, selLeg),
        h('div', { class: 'campo' }, i === 0 ? h('label', {}, 'Classe') : null, selCl),
        !liberado && selecao.length > 1 ? h('button', { class: 'btn btn-pequeno', type: 'button', 'aria-label': 'Remover legislação', onclick: () => { selecao.splice(i, 1); desenharSelecao(); } }, '✕') : h('span'));
    }), !liberado && selecao.length < 3 ? h('button', { class: 'link-btn', type: 'button', onclick: () => { selecao.push({}); desenharSelecao(); } }, '+ adicionar legislação (máx. 3)') : null);
  };
  desenharSelecao();

  const salvarSelecao = async () => {
    const escolhidas = selecao.filter((s) => s.id_legislacao);
    if (!escolhidas.length || escolhidas.some((s) => !s.id_classe_legislacao)) {
      limpar(msg, caixaErro(new Error('Escolha a legislação e a classe de cada linha (ou remova a linha vazia).')));
      return null;
    }
    msg.replaceChildren();
    if (rel) { await api.put(`/relatorios/${rel.id_relatorio}/legislacoes`, { legislacoes: escolhidas }); return rel.id_relatorio; }
    const r = await api.post('/relatorios', { fk_amostra_id_amostra: idAmostra, legislacoes: escolhidas });
    return r.id_relatorio;
  };
  const botaoAvaliar = h('button', { class: 'btn btn-primario', disabled: liberado || !amostra.resultados.length || null, onclick: async () => {
    botaoAvaliar.disabled = true;
    botaoAvaliar.textContent = 'Avaliando...';
    try {
      const idRel = await salvarSelecao();
      if (idRel) { await api.post(`/relatorios/${idRel}/avaliar`); toast('Avaliação concluída e registrada.'); await recarregar(); return; }
    } catch (e) { limpar(msg, caixaErro(e)); }
    botaoAvaliar.disabled = false;
    botaoAvaliar.textContent = 'Salvar seleção e avaliar';
  } }, 'Salvar seleção e avaliar');

  // -------------------- Tabela de conferência --------------------
  const areaAvaliacao = h('div');
  if (!rel || !rel.avaliacoes.length) {
    areaAvaliacao.append(h('p', { class: 'nota' }, amostra.resultados.length
      ? 'Escolha as legislações e clique em "Salvar seleção e avaliar". Nenhum resultado é considerado conforme sem critério aplicável.'
      : 'A amostra ainda não tem resultados lançados.'));
  } else {
    const legs = rel.legislacoes;
    const porResultado = new Map();
    for (const a of rel.avaliacoes) {
      if (!porResultado.has(a.id_resultado)) porResultado.set(a.id_resultado, { base: a, porLeg: {} });
      porResultado.get(a.id_resultado).porLeg[a.id_legislacao] = a;
    }
    const linhas = [...porResultado.values()];
    const cont = { ATENDE: 0, NAO_ATENDE: 0, INCONCLUSIVO: 0, NAO_AVALIADO: 0 };
    rel.avaliacoes.forEach((a) => { cont[a.situacao]++; });
    areaAvaliacao.append(
      h('div', { class: 'resumo-situacao' }, Object.entries(cont).map(([s, n]) => h('span', {}, seloSituacao(s), ` ${n}`)),
        h('span', { class: 'muted pequeno' }, ` · ${rel.avaliacoes.length} comparações (${linhas.length} resultados × ${legs.length} legislação${legs.length > 1 ? 'ões' : ''})`)),
      tabela([
        { titulo: 'Ensaio', render: (l) => h('div', {}, l.base.ensaio, h('div', { class: 'muted pequeno' }, `cód. ${l.base.codigo_ensaio}`)) },
        { titulo: 'Resultado', classe: 'res num', render: (l) => l.base.resultado_original },
        { titulo: 'Un. trab.', render: (l) => l.base.unidade_resultado || '—' },
        { titulo: 'LQ', classe: 'num', render: (l) => fmtNum(l.base.limite_quantificacao) },
        ...legs.map((lg) => ({
          titulo: `${lg.ordem}ª ${lg.nome_legislacao.replace(/^(Resolução|Portaria) /, '')} — ${lg.nome_classe}`,
          render: (l) => {
            const a = l.porLeg[lg.id_legislacao];
            if (!a) return '—';
            return h('div', {},
              h('div', { class: 'limite' }, `VMP: ${a.limite_texto || 'não cadastrado'}`),
              seloSituacao(a.situacao, a.em_alarme),
              h('details', { class: 'justificativa' }, h('summary', {}, 'por quê?'),
                h('div', { class: 'pequeno' }, a.justificativa),
                a.fonte_criterio ? h('div', { class: 'pequeno muted' }, `Origem do limite: ${a.fonte_criterio}`) : null,
                a.id_criterio ? h('div', { class: 'pequeno muted' }, `Critério nº ${a.id_criterio}`) : null));
          },
        })),
        { titulo: 'Validação', render: (l) => seloStatus(l.base.status_resultado) },
      ], linhas, { classe: 'conferencia', classeLinha: (l) => (Object.values(l.porLeg).some((a) => a.situacao === 'NAO_ATENDE') ? 'linha-falha' : '') }),
      h('p', { class: 'muted pequeno' }, `Avaliado em ${fmtDataHora(rel.avaliacoes[0].data_avaliacao)}. Unidades diferentes da unidade do limite são convertidas quando a conversão é exata (mg/L ↔ µg/L); caso contrário, o resultado fica inconclusivo.`));
  }

  // -------------------- Alertas do ponto --------------------
  const alertas = (await api.get('/alertas')).filter((x) => x.id_ponto_coleta === amostra.fk_ponto_coleta_id_ponto_coleta && x.status_alerta !== 'ENCERRADO');
  const areaHistorico = h('section', { class: 'cartao' },
    h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Histórico do ponto de coleta'),
      h('a', { class: 'btn btn-pequeno', href: `#/historico?ponto=${amostra.fk_ponto_coleta_id_ponto_coleta}` }, 'Abrir análise histórica')),
    alertas.length
      ? tabela([
        { titulo: 'Tipo', render: (x) => rotulo(x.tipo_alerta) },
        { titulo: 'Ensaio', campo: 'ensaio' },
        { titulo: 'Severidade', render: (x) => seloStatus(x.severidade) },
        { titulo: 'Descrição', render: (x) => h('span', { class: 'pequeno' }, x.descricao) },
        { titulo: '', render: (x) => h('a', { href: `#/historico?ponto=${x.id_ponto_coleta}&ensaio=${x.id_ensaio}` }, 'Ver série') },
      ], alertas)
      : h('p', { class: 'muted' }, 'Nenhum alerta de desvio aberto para este ponto.'));

  // -------------------- Parecer --------------------
  const sugerido = rel && rel.parecer_sugerido ? rel.parecer_sugerido : null;
  const conclusao = h('textarea', { id: 'conclusao', rows: 4, disabled: liberado || null, 'aria-label': 'Conclusão da amostra' });
  conclusao.value = (rel && rel.conclusao_geral) || (sugerido ? sugerido.texto : '');
  const diagnostico = h('textarea', { id: 'diagnostico', rows: 3, disabled: liberado || null, 'aria-label': 'Diagnóstico' });
  diagnostico.value = (rel && rel.diagnostico) || '';
  const perfil = ctx.sessao.profissional ? ctx.sessao.profissional.perfil_acesso : null;
  const areaParecer = rel ? h('section', { class: 'cartao' },
    h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Parecer técnico'),
      sugerido ? h('span', {}, 'Sugestão do sistema: ', sugerido.favoravel === true ? h('span', { class: 'selo selo-ok' }, '✓ Favorável') : sugerido.favoravel === false ? h('span', { class: 'selo selo-falha' }, '✕ Desfavorável') : h('span', { class: 'selo selo-atencao' }, '? Requer decisão do RT')) : null),
    sugerido ? h('div', { class: 'nota', style: 'margin-bottom:10px' }, h('strong', {}, 'Texto sugerido: '), sugerido.texto, ' ',
      !liberado ? h('button', { class: 'link-btn', type: 'button', onclick: () => { conclusao.value = sugerido.texto; } }, 'usar este texto') : null) : null,
    h('div', { class: 'campo' }, h('label', { for: 'conclusao' }, 'Conclusão da amostra'), conclusao),
    h('div', { class: 'campo', style: 'margin-top:10px' }, h('label', { for: 'diagnostico' }, 'Diagnóstico / recomendações'), diagnostico),
    liberado
      ? h('p', { class: 'nota', style: 'margin-top:12px' }, `Relatório ${rel.numero_relatorio} liberado em ${rel.data_emissao} por ${rel.profissional || '—'}. `, h('a', { href: `#/relatorios/${rel.id_relatorio}` }, 'Ver relatório'))
      : h('div', { class: 'acoes-form' },
        h('button', { class: 'btn', onclick: async () => {
          try { toast((await api.put(`/relatorios/${rel.id_relatorio}/parecer`, { conclusao_geral: conclusao.value, diagnostico: diagnostico.value })).mensagem); recarregar(); } catch (e) { limpar(msg, caixaErro(e)); window.scrollTo(0, 0); }
        } }, 'Salvar parecer'),
        h('button', { class: 'btn btn-perigo', onclick: () => devolver(rel, recarregar) }, 'Devolver para ajuste'),
        h('button', { class: 'btn btn-sucesso', title: perfil !== 'RESPONSAVEL_TECNICO' ? 'Somente o responsável técnico aprova' : null, onclick: async () => {
          if (!(await confirmar('Aprovar e liberar o relatório? Depois de liberado, resultados e avaliação ficam bloqueados.', { textoOk: 'Aprovar e liberar' }))) return;
          try {
            if (conclusao.value.trim() !== (rel.conclusao_geral || '')) await api.put(`/relatorios/${rel.id_relatorio}/parecer`, { conclusao_geral: conclusao.value, diagnostico: diagnostico.value });
            toast((await api.post(`/relatorios/${rel.id_relatorio}/aprovar`)).mensagem);
            location.hash = `#/relatorios/${rel.id_relatorio}`;
          } catch (e) { limpar(msg, caixaErro(e)); window.scrollTo(0, 0); }
        } }, 'Aprovar e liberar')))
    : null;

  limpar(el,
    cabecalho(`Conferência — amostra ${amostra.codigo_interno}`, `${amostra.razao_social} · ${amostra.codigo_ponto} — ${amostra.nome_ponto} · ${amostra.origem}`,
      h('a', { class: 'btn', href: '#/conferencia' }, '← Fila'), h('a', { class: 'btn', href: `#/amostras/${idAmostra}` }, 'Resultados da amostra')),
    msg,
    h('section', { class: 'cartao' },
      h('dl', { class: 'dados' },
        ...[['Relatório', rel ? `${rel.numero_relatorio}` : 'ainda não aberto'], ['Status do relatório', rel ? seloStatus(rel.status_relatorio) : '—'],
          ['Coleta', fmtDataHora(amostra.data_hora_coleta)], ['Recebimento', fmtDataHora(amostra.data_hora_recebimento)],
          ['Matriz / origem', `${amostra.nome_matriz} · ${amostra.origem}`], ['Resultados validados', `${amostra.qtd_validados} de ${amostra.qtd_resultados}`]]
          .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
      amostra.qtd_validados < amostra.qtd_resultados ? h('p', { class: 'nota', style: 'margin-top:12px' }, `Há ${amostra.qtd_resultados - amostra.qtd_validados} resultado(s) não validado(s): a avaliação pode ser feita, mas o relatório só pode ser aprovado após a validação (UC13). `, h('a', { href: `#/amostras/${idAmostra}` }, 'Validar resultados')) : null),
    h('section', { class: 'cartao' },
      h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Legislações aplicadas'), !liberado ? botaoAvaliar : null),
      areaSel),
    h('section', { class: 'cartao' }, h('h2', {}, 'Avaliação de conformidade'), areaAvaliacao),
    areaHistorico,
    areaParecer,
  );
}

function devolver(rel, aoConcluir) {
  let m;
  const f = formulario([{ nome: 'motivo', rotulo: 'Pendência encontrada', tipo: 'textarea', obrigatorio: true, largo: true }], {}, {
    textoBotao: 'Devolver', aoCancelar: () => m.fechar(),
    aoEnviar: async (v) => { toast((await api.post(`/relatorios/${rel.id_relatorio}/devolver`, v)).mensagem); m.fechar(); aoConcluir(); },
  });
  m = modal('Devolver relatório para ajuste', f.el);
}

