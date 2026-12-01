// Servidor MCP (Model Context Protocol) via stdio, JSON-RPC 2.0, uma mensagem por linha. Sem dependências.
import { createInterface } from 'node:readline';
import { criarFerramentas } from './ferramentas.js';

export const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05'];
const INFO = { name: 'mcp-pncp-licitacoes', version: '1.0.0' };

export function criarServidor({ ferramentas = criarFerramentas(), enviar }) {
  const porNome = new Map(ferramentas.map((f) => [f.name, f]));
  const responder = (id, result) => enviar({ jsonrpc: '2.0', id, result });
  const erro = (id, code, message) => enviar({ jsonrpc: '2.0', id, error: { code, message } });

  return async function tratar(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      if (msg && 'id' in msg && !msg.method) return; // resposta do cliente: ignorar
      return erro(msg?.id ?? null, -32600, 'Requisição inválida');
    }
    const { id, method, params = {} } = msg;
    const notificacao = !('id' in msg);
    switch (method) {
      case 'initialize': {
        const pedida = params.protocolVersion;
        return responder(id, {
          protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: INFO,
          instructions: 'Consulta licitações públicas no PNCP. A API do governo é lenta: cada busca pode levar até 40 s.',
        });
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return;
      case 'ping':
        return responder(id, {});
      case 'tools/list':
        return responder(id, { tools: ferramentas.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const f = porNome.get(params.name);
        if (!f) return erro(id, -32602, `Ferramenta desconhecida: ${params.name}`);
        try {
          const texto = await f.run(params.arguments || {});
          return responder(id, { content: [{ type: 'text', text: texto }] });
        } catch (e) {
          return responder(id, { content: [{ type: 'text', text: `Erro: ${e.message}` }], isError: true });
        }
      }
      default:
        if (notificacao) return;
        return erro(id, -32601, `Método não suportado: ${method}`);
    }
  };
}

export function iniciarStdio() {
  const enviar = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
  const tratar = criarServidor({ enviar });
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (linha) => {
    if (!linha.trim()) return;
    let msg;
    try { msg = JSON.parse(linha); } catch { return enviar({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }); }
    Promise.resolve(tratar(msg)).catch((e) => process.stderr.write(`erro: ${e.message}\n`));
  });
}
