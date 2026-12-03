// Alertas de desvio registrados (UC19).
import { api, qs } from '../api.js';
import { h, limpar, tabela, toast, cabecalho, fmtData, fmtDataHora, seloStatus, carregando } from '../ui.js';

const TIPO = { TENDENCIA: 'Tendência', RECORRENCIA: 'Recorrência', DESVIO: 'Desvio', MUDANCA_RELEVANTE: 'Mudança relevante' };

export async function render(el) {
  const status = h('select', { 'aria-label': 'Status' }, ['ABERTO', 'CIENTE', 'ENCERRADO', ''].map((s) => h('option', { value: s }, s ? s.toLowerCase() : 'todos')));
  const lista = h('div', {}, carregando());
  const mudar = async (a, novo) => {
    try { toast((await api.patch(`/alertas/${a.id_alerta}`, { status_alerta: novo })).mensagem); window.dispatchEvent(new Event('alertas-mudaram')); carregar(); } catch (e) { toast(e.message, 'erro'); }
  };
  const carregar = async () => {
    const dados = await api.get(`/alertas${qs({ status: status.value })}`);
    limpar(lista, tabela([
      { titulo: 'Severidade', render: (a) => seloStatus(a.severidade) },
      { titulo: 'Tipo', render: (a) => TIPO[a.tipo_alerta] },
      { titulo: 'Ponto / cliente', render: (a) => h('div', {}, `${a.codigo_ponto} — ${a.nome_ponto}`, h('div', { class: 'muted pequeno' }, a.razao_social)) },
      { titulo: 'Ensaio', campo: 'ensaio' },
      { titulo: 'Resultado atual', render: (a) => h('div', {}, `${a.resultado_original} ${a.unidade || ''}`, h('div', { class: 'muted pequeno' }, `amostra ${a.codigo_interno} · ${fmtData(a.data_hora_coleta)}`)) },
      { titulo: 'Descrição', render: (a) => h('span', { class: 'pequeno' }, a.descricao) },
      { titulo: 'Gerado em', render: (a) => fmtDataHora(a.data_geracao) },
      { titulo: 'Status', render: (a) => seloStatus(a.status_alerta) },
      { titulo: '', render: (a) => h('div', { class: 'acoes' },
        h('a', { class: 'btn btn-pequeno', href: `#/historico?ponto=${a.id_ponto_coleta}&ensaio=${a.id_ensaio}` }, 'Série'),
        a.status_alerta === 'ABERTO' ? h('button', { class: 'btn btn-pequeno', onclick: () => mudar(a, 'CIENTE') }, 'Ciente') : null,
        a.status_alerta !== 'ENCERRADO' ? h('button', { class: 'btn btn-pequeno', onclick: () => mudar(a, 'ENCERRADO') }, 'Encerrar') : h('button', { class: 'btn btn-pequeno', onclick: () => mudar(a, 'ABERTO') }, 'Reabrir')) },
    ], dados, { vazio: 'Nenhum alerta com este status.' }));
  };
  status.addEventListener('change', carregar);
  limpar(el, cabecalho('Alertas de desvio', 'Padrões históricos registrados a partir da análise histórica, para apoiar o parecer técnico.'),
    h('div', { class: 'filtros' }, h('div', { class: 'campo' }, h('label', {}, 'Status'), status)), lista);
  await carregar();
}
