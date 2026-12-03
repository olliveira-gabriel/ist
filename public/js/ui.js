// Utilitários de interface. Todo texto vindo do banco entra via textContent (sem innerHTML).

/** Cria elemento: h('div', {class:'x', onclick: fn}, 'texto', outroEl) */
export function h(tag, attrs = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const f of filhos.flat(Infinity)) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return el;
}

export function limpar(el, ...filhos) { el.replaceChildren(); for (const f of filhos.flat()) if (f) el.append(f); return el; }

// ----------------------------- Formatação -----------------------------
export const fmtData = (v) => {
  if (!v) return '—';
  const s = String(v);
  const [d] = s.split('T');
  const [a, m, dia] = d.split('-');
  return dia ? `${dia}/${m}/${a}` : s;
};
export const fmtDataHora = (v) => {
  if (!v) return '—';
  const s = String(v).replace(' ', 'T');
  return `${fmtData(s)} ${s.slice(11, 16)}`.trim();
};
export const fmtNum = (v, casas = 6) => (v === null || v === undefined || v === '' ? '—'
  : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: casas }));
const ROTULOS = {
  EM_ELABORACAO: 'Em elaboração', EM_CONFERENCIA: 'Em conferência', EM_ENSAIO: 'Em ensaio', EM_EXECUCAO: 'Em execução',
  CONCLUIDA: 'Concluída', CONCLUIDO: 'Concluído', LANCADO: 'Lançado', MEDIA: 'Média', RECEPCAO: 'Recepção',
  RESPONSAVEL_TECNICO: 'Responsável técnico', GESTOR_QUALIDADE: 'Gestor da qualidade', NAO_ATENDE: 'Não atende',
  NAO_AVALIADO: 'Não avaliado', TENDENCIA: 'Tendência', RECORRENCIA: 'Recorrência', MUDANCA_RELEVANTE: 'Mudança relevante',
};
export const rotulo = (s) => (s ? ROTULOS[s] || String(s).replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : '—');

// ----------------------------- Selos -----------------------------
const SITUACAO = {
  ATENDE: ['selo-ok', '✓', 'Atende'],
  NAO_ATENDE: ['selo-falha', '✕', 'Não atende'],
  INCONCLUSIVO: ['selo-atencao', '?', 'Inconclusivo'],
  NAO_AVALIADO: ['selo-neutro', '–', 'Não avaliado'],
};
export function seloSituacao(s, alarme = false) {
  const [cls, icone, txt] = SITUACAO[s] || ['selo-neutro', '·', rotulo(s)];
  return h('span', { class: `selo ${cls}`, title: alarme ? 'Dentro do limite, mas fora da faixa de alarme' : null },
    h('span', { 'aria-hidden': 'true' }, icone), txt, alarme ? ' · alarme' : '');
}
const STATUS_CLASSE = {
  VALIDADO: 'selo-ok', LIBERADO: 'selo-ok', APROVADO: 'selo-ok', APROVADA: 'selo-ok', CONCLUIDA: 'selo-ok', ENCERRADO: 'selo-neutro',
  REPROVADO: 'selo-falha', CANCELADO: 'selo-falha', CANCELADA: 'selo-falha', RECUSADA: 'selo-falha', ALTA: 'selo-falha', ABERTO: 'selo-falha',
  EM_CONFERENCIA: 'selo-atencao', LANCADO: 'selo-atencao', PENDENTE: 'selo-atencao', MEDIA: 'selo-atencao', CIENTE: 'selo-info',
  EM_ELABORACAO: 'selo-info', ENVIADA: 'selo-info', EM_ENSAIO: 'selo-info', BAIXA: 'selo-neutro',
};
export function seloStatus(s) { return h('span', { class: `selo ${STATUS_CLASSE[s] || 'selo-neutro'}` }, rotulo(s)); }

// ----------------------------- Estados -----------------------------
export const carregando = (txt = 'Carregando...') => h('div', { class: 'carregando', role: 'status' }, txt);
export const vazio = (txt) => h('div', { class: 'vazio' }, txt);

// ----------------------------- Avisos -----------------------------
export function toast(msg, tipo = 'ok') {
  const el = h('div', { class: `toast ${tipo === 'erro' ? 'erro' : ''}`, role: tipo === 'erro' ? 'alert' : 'status' }, msg);
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 7000 : 4000);
}
export function caixaErro(erro) {
  const lista = Array.isArray(erro?.detalhes) && erro.detalhes.length
    ? h('ul', {}, erro.detalhes.map((d) => h('li', {}, typeof d === 'string' ? d : `${d.mensagem}`)))
    : null;
  return h('div', { class: 'alerta-erro', role: 'alert' }, erro?.message || String(erro), lista);
}

// ----------------------------- Tabela -----------------------------
/**
 * colunas: [{ titulo, campo | render(linha), classe }]
 * opcoes: { aoClicar(linha), vazio }
 */
export function tabela(colunas, linhas, opcoes = {}) {
  if (!linhas.length) return h('div', { class: 'tabela-wrap' }, vazio(opcoes.vazio || 'Nenhum registro encontrado.'));
  return h('div', { class: 'tabela-wrap' }, h('table', { class: opcoes.classe || '' },
    h('thead', {}, h('tr', {}, colunas.map((c) => h('th', { class: c.classe || '', scope: 'col' }, c.titulo)))),
    h('tbody', {}, linhas.map((l) => {
      const tr = h('tr', { class: [opcoes.aoClicar ? 'clicavel' : '', opcoes.classeLinha ? opcoes.classeLinha(l) : ''].join(' ').trim() || null },
        colunas.map((c) => {
          const v = c.render ? c.render(l) : l[c.campo];
          return h('td', { class: c.classe || '' }, v === null || v === undefined || v === '' ? '—' : v);
        }));
      if (opcoes.aoClicar) {
        tr.tabIndex = 0;
        tr.addEventListener('click', (ev) => { if (!ev.target.closest('button, a, input, select')) opcoes.aoClicar(l); });
        tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') opcoes.aoClicar(l); });
      }
      return tr;
    }))));
}

// ----------------------------- Formulário -----------------------------
/**
 * campos: [{ nome, rotulo, tipo: text|number|date|datetime-local|select|textarea|checkbox, opcoes:[{valor,texto}],
 *            obrigatorio, ajuda, largo, passo, max }]
 * Retorna { el, valores(), erros(detalhes), definir(obj) }
 */
export function formulario(campos, valores = {}, { aoEnviar, textoBotao = 'Salvar', aoCancelar } = {}) {
  const entradas = {};
  const msgs = {};
  const area = h('div', { class: 'erros-form' });
  const grid = h('div', { class: 'campos' }, campos.map((c) => {
    const id = `f-${c.nome}-${Math.random().toString(36).slice(2, 7)}`;
    let input;
    if (c.tipo === 'select') {
      input = h('select', { id, name: c.nome, required: c.obrigatorio || null },
        c.semVazio ? null : h('option', { value: '' }, c.placeholder || 'Selecione...'),
        (c.opcoes || []).map((o) => h('option', { value: o.valor }, o.texto)));
    } else if (c.tipo === 'textarea') {
      input = h('textarea', { id, name: c.nome, required: c.obrigatorio || null, maxlength: c.max || null });
    } else if (c.tipo === 'checkbox') {
      input = h('input', { id, name: c.nome, type: 'checkbox' });
    } else {
      input = h('input', { id, name: c.nome, type: c.tipo || 'text', required: c.obrigatorio || null, step: c.passo || (c.tipo === 'number' ? 'any' : null), maxlength: c.max || null, placeholder: c.placeholder || null });
    }
    entradas[c.nome] = input;
    msgs[c.nome] = h('span', { class: 'erro-campo', id: `${id}-erro` });
    input.setAttribute('aria-describedby', `${id}-erro`);
    return h('div', { class: `campo ${c.largo ? 'largo' : ''}` },
      h('label', { for: id }, c.rotulo, c.obrigatorio ? h('span', { class: 'obrig', 'aria-hidden': 'true' }, ' *') : null),
      input, c.ajuda ? h('span', { class: 'ajuda' }, c.ajuda) : null, msgs[c.nome]);
  }));

  const botao = h('button', { class: 'btn btn-primario', type: 'submit' }, textoBotao);
  const form = h('form', { novalidate: true }, area, grid,
    h('div', { class: 'acoes-form' }, aoCancelar ? h('button', { class: 'btn', type: 'button', onclick: aoCancelar }, 'Cancelar') : null, botao));

  const api = {
    el: form,
    entradas,
    definir(obj) {
      for (const c of campos) {
        const v = obj[c.nome];
        if (c.tipo === 'checkbox') entradas[c.nome].checked = v === undefined ? true : !!v;
        else if (c.tipo === 'datetime-local') entradas[c.nome].value = v ? String(v).replace(' ', 'T').slice(0, 16) : '';
        else if (c.tipo === 'date') entradas[c.nome].value = v ? String(v).slice(0, 10) : '';
        else entradas[c.nome].value = v === null || v === undefined ? '' : String(v);
      }
    },
    valores() {
      const o = {};
      for (const c of campos) {
        const e = entradas[c.nome];
        o[c.nome] = c.tipo === 'checkbox' ? e.checked : e.value.trim();
      }
      return o;
    },
    limparErros() {
      area.replaceChildren();
      for (const n of Object.keys(entradas)) { entradas[n].removeAttribute('aria-invalid'); msgs[n].textContent = ''; }
    },
    mostrarErro(erro) {
      api.limparErros();
      area.append(caixaErro(erro));
      for (const d of erro?.detalhes || []) {
        if (d && d.campo && entradas[d.campo]) { entradas[d.campo].setAttribute('aria-invalid', 'true'); msgs[d.campo].textContent = d.mensagem; }
      }
    },
    /** Validação no navegador: obrigatórios (o servidor valida tudo de novo). */
    validarLocal() {
      api.limparErros();
      const faltando = campos.filter((c) => c.obrigatorio && c.tipo !== 'checkbox' && !entradas[c.nome].value.trim());
      for (const c of faltando) { entradas[c.nome].setAttribute('aria-invalid', 'true'); msgs[c.nome].textContent = `${c.rotulo} é obrigatório.`; }
      if (faltando.length) { area.append(caixaErro(new Error('Preencha os campos obrigatórios.'))); entradas[faltando[0].nome].focus(); }
      return !faltando.length;
    },
  };
  api.definir(valores);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!api.validarLocal() || !aoEnviar) return;
    botao.disabled = true;
    const original = botao.textContent;
    botao.textContent = 'Salvando...';
    try { await aoEnviar(api.valores(), api); } catch (e) { api.mostrarErro(e); } finally { botao.disabled = false; botao.textContent = original; }
  });
  return api;
}

// ----------------------------- Modal -----------------------------
export function modal(titulo, conteudo) {
  const fechar = h('button', { class: 'btn btn-pequeno', type: 'button', 'aria-label': 'Fechar' }, '✕');
  const dlg = h('dialog', { 'aria-label': titulo },
    h('div', { class: 'modal-cab' }, h('h2', {}, titulo), fechar),
    h('div', { class: 'modal-corpo' }, conteudo));
  document.body.append(dlg);
  const api = { el: dlg, fechar: () => { dlg.close(); dlg.remove(); } };
  fechar.addEventListener('click', api.fechar);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); api.fechar(); });
  dlg.showModal();
  return api;
}

export function confirmar(mensagem, { titulo = 'Confirmar', textoOk = 'Confirmar', perigo = false } = {}) {
  return new Promise((resolve) => {
    let m;
    const ok = h('button', { class: `btn ${perigo ? 'btn-perigo' : 'btn-primario'}`, type: 'button', onclick: () => { m.fechar(); resolve(true); } }, textoOk);
    const nao = h('button', { class: 'btn', type: 'button', onclick: () => { m.fechar(); resolve(false); } }, 'Cancelar');
    m = modal(titulo, h('div', {}, h('p', {}, mensagem), h('div', { class: 'acoes-form' }, nao, ok)));
    ok.focus();
  });
}

/** Opções de select a partir de lista. */
export const opcoes = (lista, valor, texto) => lista.map((x) => ({ valor: x[valor], texto: typeof texto === 'function' ? texto(x) : x[texto] }));

export function cabecalho(titulo, subtitulo, ...acoes) {
  return h('div', { class: 'cabecalho' }, h('div', {}, h('h1', {}, titulo), subtitulo ? h('p', {}, subtitulo) : null), h('div', { class: 'acoes' }, acoes));
}
