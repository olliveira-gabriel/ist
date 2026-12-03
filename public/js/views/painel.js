import { api } from '../api.js';
import { h, limpar, tabela, fmtDataHora, seloStatus, seloSituacao, cabecalho } from '../ui.js';

export async function render(el) {
  const d = await api.get('/painel');
  const c = d.contagens;
  const ind = (valor, rot, href) => h('a', { class: 'indicador', href }, h('div', { class: 'valor' }, valor), h('div', { class: 'rotulo' }, rot));
  limpar(el,
    cabecalho('Painel', 'Visão geral da conferência, dos resultados pendentes e dos desvios históricos.'),
    h('div', { class: 'indicadores' },
      ind(c.em_conferencia, 'Amostras em conferência', '#/conferencia'),
      ind(c.resultados_a_validar, 'Resultados a validar', '#/amostras?status=EM_CONFERENCIA'),
      ind(c.em_andamento, 'Amostras em andamento', '#/amostras'),
      ind(c.alertas_abertos, 'Alertas abertos', '#/alertas'),
      ind(c.relatorios_liberados, 'Relatórios liberados', '#/relatorios'),
      ind(c.criterios, 'Critérios regulatórios', '#/legislacoes')),
    h('div', { class: 'grade grade-2' },
      h('section', { class: 'cartao' },
        h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Fila de conferência'), h('a', { href: '#/conferencia', class: 'pequeno' }, 'Abrir conferência')),
        tabela([
          { titulo: 'Amostra', render: (l) => h('a', { href: `#/conferencia/${l.id_amostra}` }, String(l.codigo_interno)) },
          { titulo: 'Coleta', render: (l) => fmtDataHora(l.data_hora_coleta) },
          { titulo: 'Ponto / cliente', render: (l) => h('div', {}, l.nome_ponto, h('div', { class: 'muted pequeno' }, l.razao_social)) },
          { titulo: 'Situação', render: (l) => (l.pendentes ? h('span', { class: 'selo selo-atencao' }, `${l.pendentes} a validar`) : l.id_relatorio ? seloStatus('EM_ELABORACAO') : h('span', { class: 'selo selo-neutro' }, 'Sem relatório')) },
        ], d.fila_conferencia, { vazio: 'Nenhuma amostra aguardando conferência.', aoClicar: (l) => { location.hash = `#/conferencia/${l.id_amostra}`; } })),
      h('section', { class: 'cartao' },
        h('div', { class: 'cartao-titulo' }, h('h2', {}, 'Não conformidades recentes'), h('a', { href: '#/historico', class: 'pequeno' }, 'Ver histórico')),
        tabela([
          { titulo: 'Ensaio', campo: 'ensaio' },
          { titulo: 'Resultado', classe: 'num', render: (l) => `${l.resultado_original} ${l.unidade || ''}` },
          { titulo: 'Legislação', render: (l) => h('span', { class: 'pequeno' }, l.nome_legislacao) },
          { titulo: 'Amostra', render: (l) => h('a', { href: `#/relatorios/${l.id_relatorio}` }, String(l.codigo_interno)) },
          { titulo: '', render: () => seloSituacao('NAO_ATENDE') },
        ], d.nao_conformidades, { vazio: 'Nenhuma não conformidade registrada.' }))),
  );
}
