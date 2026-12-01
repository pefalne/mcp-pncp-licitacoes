import { ClientePncp, MODALIDADES, lerNumeroControle, linkEdital } from './pncp.js';

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const brl = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'não informado');
const dataBr = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') + (iso.length > 10 ? ` ${iso.slice(11, 16)}` : '') : '—');
const hojeIso = () => new Date().toISOString().slice(0, 10);
const diasAtras = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

const props = {
  modalidade: { type: 'integer', description: 'Código da modalidade (6 = Pregão Eletrônico, 8 = Dispensa, 4 = Concorrência Eletrônica...). Use listar_modalidades.', default: 6 },
  uf: { type: 'string', description: 'Sigla do estado, ex.: PE, SP.' },
  codigoMunicipioIbge: { type: 'string', description: 'Código IBGE do município (7 dígitos), ex.: 2604106 para Caruaru.' },
  termo: { type: 'string', description: 'Palavra para filtrar no objeto da compra (sem diferenciar acento ou maiúscula). Filtra só a página trazida.' },
  pagina: { type: 'integer', minimum: 1, default: 1 },
  tamanhoPagina: { type: 'integer', minimum: 10, maximum: 50, default: 20 },
};

function resumir(c) {
  const numero = c.numeroControlePNCP;
  let link = '';
  try { link = linkEdital(lerNumeroControle(numero)); } catch { /* número fora do padrão */ }
  const u = c.unidadeOrgao || {};
  return [
    `• ${c.objetoCompra?.replace(/\s+/g, ' ').slice(0, 220) || '(sem objeto)'}`,
    `  Órgão: ${c.orgaoEntidade?.razaoSocial || '—'} (${u.municipioNome || '—'}/${u.ufSigla || '—'})`,
    `  ${c.modalidadeNome || MODALIDADES[c.modalidadeId] || ''} · valor estimado ${brl(c.valorTotalEstimado)} · propostas de ${dataBr(c.dataAberturaProposta)} até ${dataBr(c.dataEncerramentoProposta)}`,
    `  Nº PNCP: ${numero}${link ? ` · ${link}` : ''}`,
  ].join('\n');
}

function listar(resp, termo, cabecalho) {
  let dados = resp?.data || [];
  const total = resp?.totalRegistros ?? 0;
  if (termo) dados = dados.filter((c) => semAcento(c.objetoCompra).includes(semAcento(termo)));
  const pag = resp ? `página ${resp.numeroPagina} de ${resp.totalPaginas} (${total} no total)` : 'nenhum resultado';
  if (!dados.length) {
    return `${cabecalho}\nNada encontrado${termo ? ` com "${termo}" nesta página` : ''} (${pag}).${termo && resp?.paginasRestantes ? ' Tente a próxima página.' : ''}`;
  }
  return `${cabecalho}\n${pag}${termo ? `, ${dados.length} com "${termo}" nesta página` : ''}\n\n${dados.map(resumir).join('\n\n')}`;
}

export function criarFerramentas(cliente = new ClientePncp()) {
  return [
    {
      name: 'licitacoes_abertas',
      description: 'Licitações com prazo de proposta ainda aberto no PNCP (Portal Nacional de Contratações Públicas). Bom para achar oportunidades de venda para o governo.',
      inputSchema: { type: 'object', properties: { ...props, ate: { type: 'string', description: 'Propostas abertas até esta data (AAAA-MM-DD). Padrão: daqui a 30 dias.' } } },
      async run(a) {
        const ate = a.ate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
        const r = await cliente.abertas({ dataFinal: ate, modalidade: a.modalidade ?? 6, uf: a.uf, codigoMunicipioIbge: a.codigoMunicipioIbge, pagina: a.pagina, tamanhoPagina: a.tamanhoPagina });
        return listar(r, a.termo, `Licitações abertas até ${dataBr(ate)} – ${MODALIDADES[a.modalidade ?? 6]}${a.uf ? ` – ${a.uf.toUpperCase()}` : ''}`);
      },
    },
    {
      name: 'buscar_licitacoes',
      description: 'Contratações publicadas no PNCP num período (padrão: últimos 7 dias).',
      inputSchema: { type: 'object', properties: { ...props, dataInicial: { type: 'string', description: 'AAAA-MM-DD' }, dataFinal: { type: 'string', description: 'AAAA-MM-DD' } } },
      async run(a) {
        const di = a.dataInicial || diasAtras(7);
        const df = a.dataFinal || hojeIso();
        const r = await cliente.publicadas({ dataInicial: di, dataFinal: df, modalidade: a.modalidade ?? 6, uf: a.uf, codigoMunicipioIbge: a.codigoMunicipioIbge, pagina: a.pagina, tamanhoPagina: a.tamanhoPagina });
        return listar(r, a.termo, `Publicadas de ${dataBr(di)} a ${dataBr(df)} – ${MODALIDADES[a.modalidade ?? 6]}${a.uf ? ` – ${a.uf.toUpperCase()}` : ''}`);
      },
    },
    {
      name: 'detalhar_licitacao',
      description: 'Detalhes de uma contratação pelo número de controle PNCP (ex.: 10091536000113-1-000207/2026), com os itens.',
      inputSchema: { type: 'object', properties: { numeroControle: { type: 'string' } }, required: ['numeroControle'] },
      async run(a) {
        const [c, itens] = await Promise.all([cliente.detalhe(a.numeroControle), cliente.itens(a.numeroControle).catch(() => null)]);
        if (!c) return 'Contratação não encontrada.';
        const linhas = [resumir({ ...c, numeroControlePNCP: c.numeroControlePNCP || a.numeroControle })];
        if (c.informacaoComplementar) linhas.push(`\nInformação complementar: ${c.informacaoComplementar.slice(0, 500)}`);
        if (c.linkSistemaOrigem) linhas.push(`Sistema de origem: ${c.linkSistemaOrigem}`);
        if (c.amparoLegal?.nome) linhas.push(`Amparo legal: ${c.amparoLegal.nome}`);
        if (Array.isArray(itens) && itens.length) {
          linhas.push(`\nItens (${itens.length}${itens.length === 50 ? '+' : ''}):`);
          for (const i of itens.slice(0, 50)) {
            linhas.push(`  ${i.numeroItem}. ${String(i.descricao).slice(0, 120)} – ${i.quantidade} ${i.unidadeMedida || ''} × ${i.orcamentoSigiloso ? 'sigiloso' : brl(i.valorUnitarioEstimado)}`);
          }
        }
        return linhas.join('\n');
      },
    },
    {
      name: 'listar_modalidades',
      description: 'Códigos das modalidades de contratação usados nos filtros.',
      inputSchema: { type: 'object', properties: {} },
      async run() {
        return Object.entries(MODALIDADES).map(([k, v]) => `${k} = ${v}`).join('\n');
      },
    },
  ];
}
