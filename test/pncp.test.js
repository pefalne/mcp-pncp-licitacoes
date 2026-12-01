import test from 'node:test';
import assert from 'node:assert/strict';
import { dataPncp, lerNumeroControle, linkEdital, validarModalidade, validarUf, ClientePncp } from '../src/pncp.js';
import { criarFerramentas } from '../src/ferramentas.js';
import { criarServidor, VERSOES } from '../src/servidor.js';

// Resposta no mesmo formato da API real (capturada em 01/12/2026, encurtada)
const CONTRATACAO = {
  numeroControlePNCP: '10091536000113-1-000207/2026', modalidadeId: 6, modalidadeNome: 'Pregão - Eletrônico',
  objetoCompra: 'Registro de preços para futura e eventual aquisição de equipamentos de informática',
  valorTotalEstimado: 1439238.16, dataAberturaProposta: '2026-11-25T08:00:00', dataEncerramentoProposta: '2026-12-09T08:59:00',
  orgaoEntidade: { cnpj: '10091536000113', razaoSocial: 'MUNICIPIO DE CARUARU' },
  unidadeOrgao: { municipioNome: 'Caruaru', ufSigla: 'PE', codigoIbge: '2604106' },
};
const PAGINA = { data: [CONTRATACAO], totalRegistros: 289, totalPaginas: 29, numeroPagina: 1, paginasRestantes: 28, empty: false };

function fetchFalso(rotas) {
  const chamadas = [];
  const f = async (url) => {
    chamadas.push(url);
    for (const [trecho, resp] of rotas) {
      if (url.includes(trecho)) {
        const { status = 200, body } = typeof resp === 'function' ? resp(url) : resp;
        return { status, ok: status < 400, json: async () => body, text: async () => JSON.stringify(body) };
      }
    }
    return { status: 404, ok: false, json: async () => ({}), text: async () => 'not found' };
  };
  f.chamadas = chamadas;
  return f;
}

test('datas, número de controle, modalidade e UF', () => {
  assert.equal(dataPncp('2026-11-25'), '20261125');
  assert.equal(dataPncp('20261125'), '20261125');
  assert.throws(() => dataPncp('2026-02-30'));
  assert.throws(() => dataPncp('25/11/2026'));
  assert.deepEqual(lerNumeroControle('92854876000113-1-000093/2026'), { cnpj: '92854876000113', ano: 2026, sequencial: 93 });
  assert.throws(() => lerNumeroControle('123'));
  assert.equal(linkEdital({ cnpj: '92854876000113', ano: 2026, sequencial: 93 }), 'https://pncp.gov.br/app/editais/92854876000113/2026/93');
  assert.equal(validarModalidade('6'), 6);
  assert.throws(() => validarModalidade(99), /Modalidade inválida/);
  assert.equal(validarModalidade(20), 20); // tabela oficial vai até 20
  assert.throws(() => validarModalidade(0));
  assert.equal(validarUf('pe'), 'PE');
  assert.equal(validarUf(''), undefined);
  assert.throws(() => validarUf('XX'));
});

test('cliente monta a URL certa e usa cache', async () => {
  const f = fetchFalso([['/contratacoes/proposta', { body: PAGINA }]]);
  const c = new ClientePncp({ fetch: f });
  await c.abertas({ dataFinal: '2026-12-10', modalidade: 6, uf: 'pe' });
  await c.abertas({ dataFinal: '2026-12-10', modalidade: 6, uf: 'pe' });
  assert.equal(f.chamadas.length, 1);
  const u = new URL(f.chamadas[0]);
  assert.equal(u.pathname, '/api/consulta/v1/contratacoes/proposta');
  assert.equal(u.searchParams.get('dataFinal'), '20261210');
  assert.equal(u.searchParams.get('codigoModalidadeContratacao'), '6');
  assert.equal(u.searchParams.get('uf'), 'PE');
});

test('cliente: 204 vira vazio, 5xx tenta de novo, 4xx mostra a mensagem', async () => {
  let n = 0;
  const f = fetchFalso([
    ['/compras/2026/1', { status: 204 }],
    ['/compras/2026/2', () => (++n === 1 ? { status: 503, body: {} } : { body: { ok: true } })],
    ['/compras/2026/3', { status: 400, body: { message: 'parâmetro errado' } }],
  ]);
  const c = new ClientePncp({ fetch: f });
  assert.equal(await c.detalhe('00000000000191-1-000001/2026'), null);
  assert.deepEqual(await c.detalhe('00000000000191-1-000002/2026'), { ok: true });
  await assert.rejects(c.detalhe('00000000000191-1-000003/2026'), /400: parâmetro errado/);
});

test('ferramenta licitacoes_abertas formata e filtra por termo sem acento', async () => {
  const f = fetchFalso([['/contratacoes/proposta', { body: PAGINA }]]);
  const [abertas] = criarFerramentas(new ClientePncp({ fetch: f }));
  const txt = await abertas.run({ uf: 'PE', ate: '2026-12-10', termo: 'INFORMÁTICA' });
  assert.match(txt, /MUNICIPIO DE CARUARU \(Caruaru\/PE\)/);
  assert.match(txt, /R\$\s?1\.439\.238,16/);
  assert.match(txt, /09\/12\/2026 08:59/);
  assert.match(txt, /pncp\.gov\.br\/app\/editais\/10091536000113\/2026\/207/);
  const nada = await abertas.run({ uf: 'PE', ate: '2026-12-10', termo: 'ambulância' });
  assert.match(nada, /Nada encontrado com "ambulância"/);
});

test('ferramenta detalhar_licitacao junta detalhe e itens', async () => {
  const f = fetchFalso([
    ['/itens', { body: [{ numeroItem: 1, descricao: 'Notebook', quantidade: 10, unidadeMedida: 'UN', valorUnitarioEstimado: 4500, orcamentoSigiloso: false }] }],
    ['/compras/2026/207', { body: { ...CONTRATACAO, informacaoComplementar: 'Entrega em 30 dias' } }],
  ]);
  const det = criarFerramentas(new ClientePncp({ fetch: f })).find((t) => t.name === 'detalhar_licitacao');
  const txt = await det.run({ numeroControle: '10091536000113-1-000207/2026' });
  assert.match(txt, /Itens \(1\)/);
  assert.match(txt, /1\. Notebook – 10 UN × R\$\s?4\.500,00/);
  assert.match(txt, /Entrega em 30 dias/);
});

test('servidor MCP: initialize, tools/list, tools/call e erros', async () => {
  const saida = [];
  const f = fetchFalso([['/contratacoes/publicacao', { body: PAGINA }]]);
  const tratar = criarServidor({ ferramentas: criarFerramentas(new ClientePncp({ fetch: f })), enviar: (m) => saida.push(m) });

  await tratar({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(saida[0].result.protocolVersion, '2025-03-26');
  assert.ok(saida[0].result.capabilities.tools);
  await tratar({ jsonrpc: '2.0', id: 9, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal(saida[1].result.protocolVersion, VERSOES[0]);

  await tratar({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(saida.length, 2); // notificação não tem resposta

  await tratar({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(saida[2].result.tools.map((t) => t.name), ['licitacoes_abertas', 'buscar_licitacoes', 'detalhar_licitacao', 'listar_modalidades']);

  await tratar({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'buscar_licitacoes', arguments: { uf: 'PE', dataInicial: '2026-11-25', dataFinal: '2026-11-26' } } });
  assert.match(saida[3].result.content[0].text, /Publicadas de 25\/11\/2026 a 26\/11\/2026/);

  await tratar({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'buscar_licitacoes', arguments: { uf: 'ZZ' } } });
  assert.equal(saida[4].result.isError, true);
  assert.match(saida[4].result.content[0].text, /UF inválida/);

  await tratar({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nao_existe' } });
  assert.equal(saida[5].error.code, -32602);
  await tratar({ jsonrpc: '2.0', id: 6, method: 'recursos/qualquer' });
  assert.equal(saida[6].error.code, -32601);
  await tratar({ jsonrpc: '2.0', id: 7, method: 'ping' });
  assert.deepEqual(saida[7].result, {});
});
