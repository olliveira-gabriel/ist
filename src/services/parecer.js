'use strict';
/**
 * Geração do texto do parecer (conclusão da amostra) a partir das avaliações.
 * Modelo de texto: exemplo do IST Ambiental (slide "Expectativa"):
 *   "Os resultados de ensaio atendem às especificações aplicadas neste documento,
 *    exceto o parâmetro de nitrogênio amoniacal."
 * O texto é uma SUGESTÃO: o responsável técnico pode editá-lo antes de aprovar.
 */
const { SITUACOES } = require('./regras-avaliacao');

function listar(nomes) {
  if (nomes.length <= 1) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/**
 * @param {Array<{ensaio:string, legislacao:string, situacao:string, parecer_favoravel?:string, parecer_desfavoravel?:string}>} avaliacoes
 * @param {number} qtdLegislacoes
 */
function gerarParecer(avaliacoes, qtdLegislacoes = 1) {
  const porEnsaio = new Map();
  for (const a of avaliacoes) {
    if (!porEnsaio.has(a.ensaio)) porEnsaio.set(a.ensaio, []);
    porEnsaio.get(a.ensaio).push(a);
  }
  const naoAtende = [], inconclusivos = [], naoAvaliados = [], atende = [];
  for (const [ensaio, lista] of porEnsaio) {
    const falhas = lista.filter((a) => a.situacao === SITUACOES.NAO_ATENDE);
    if (falhas.length) {
      const legs = [...new Set(falhas.map((f) => f.legislacao))];
      naoAtende.push(qtdLegislacoes > 1 ? `${ensaio} (${legs.join('; ')})` : ensaio);
    } else if (lista.some((a) => a.situacao === SITUACOES.INCONCLUSIVO)) inconclusivos.push(ensaio);
    else if (lista.every((a) => a.situacao === SITUACOES.NAO_AVALIADO)) naoAvaliados.push(ensaio);
    else atende.push(ensaio);
  }

  const frases = [];
  const avaliados = naoAtende.length + inconclusivos.length + atende.length;
  if (avaliados === 0) {
    frases.push('Não foi possível realizar a avaliação: não há critérios aplicáveis cadastrados para os ensaios desta amostra nas legislações e classes selecionadas.');
  } else if (naoAtende.length === 0) {
    frases.push(inconclusivos.length || naoAvaliados.length
      ? 'Os resultados de ensaio avaliados atendem às especificações aplicadas neste documento.'
      : 'Os resultados de ensaio atendem às especificações aplicadas neste documento.');
  } else if (atende.length === 0 && inconclusivos.length === 0) {
    frases.push(`Os resultados de ensaio não atendem às especificações aplicadas neste documento para ${naoAtende.length > 1 ? 'os parâmetros' : 'o parâmetro'} ${listar(naoAtende)}.`);
  } else {
    frases.push(`Os resultados de ensaio atendem às especificações aplicadas neste documento, exceto ${naoAtende.length > 1 ? 'os parâmetros' : 'o parâmetro'} ${listar(naoAtende)}.`);
  }
  if (inconclusivos.length) {
    frases.push(`${inconclusivos.length > 1 ? 'Os parâmetros' : 'O parâmetro'} ${listar(inconclusivos)} não ${inconclusivos.length > 1 ? 'puderam' : 'pôde'} ser avaliado${inconclusivos.length > 1 ? 's' : ''} de forma conclusiva e requer${inconclusivos.length > 1 ? 'em' : ''} análise do responsável técnico.`);
  }
  if (naoAvaliados.length && avaliados > 0) {
    frases.push(`Sem critério aplicável cadastrado para: ${listar(naoAvaliados)}.`);
  }
  // Textos de parecer cadastrados no próprio critério (CRITERIO_REGULATORIO.parecer_*), quando houver
  const extras = new Set();
  for (const a of avaliacoes) {
    if (a.situacao === SITUACOES.NAO_ATENDE && a.parecer_desfavoravel) extras.add(a.parecer_desfavoravel);
    if (a.situacao === SITUACOES.ATENDE && a.parecer_favoravel) extras.add(a.parecer_favoravel);
  }
  frases.push(...extras);

  return {
    texto: frases.join(' '),
    // favorável: nada fora do limite e nada inconclusivo; null = depende de decisão do RT
    favoravel: naoAtende.length ? false : inconclusivos.length || avaliados === 0 ? null : true,
    resumo: { atende, naoAtende, inconclusivos, naoAvaliados },
  };
}

module.exports = { gerarParecer };
