# mcp-pncp-licitacoes

Servidor [MCP](https://modelcontextprotocol.io) que deixa um agente de IA (Claude, Cursor, VS Code e outros) consultar **licitações públicas** no [PNCP](https://pncp.gov.br), o Portal Nacional de Contratações Públicas.

[![CI](https://img.shields.io/github/actions/workflow/status/pefalne/mcp-pncp-licitacoes/ci.yml?branch=main&label=CI)](https://github.com/pefalne/mcp-pncp-licitacoes/actions/workflows/ci.yml) [![CodeQL](https://img.shields.io/github/actions/workflow/status/pefalne/mcp-pncp-licitacoes/codeql.yml?branch=main&label=CodeQL)](https://github.com/pefalne/mcp-pncp-licitacoes/actions/workflows/codeql.yml) [![Versão](https://img.shields.io/github/v/release/pefalne/mcp-pncp-licitacoes?label=vers%C3%A3o&color=FFD60A)](https://github.com/pefalne/mcp-pncp-licitacoes/releases) ![Dependências](https://img.shields.io/badge/depend%C3%AAncias-0-brightgreen) [![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE) [![mcp-pncp-licitacoes no Glama](https://glama.ai/mcp/servers/pefalne/mcp-pncp-licitacoes/badge)](https://glama.ai/mcp/servers/pefalne/mcp-pncp-licitacoes)

![Agente consultando pregões abertos em Caruaru no PNCP](docs/exemplo.png)

Pergunte em português e o agente busca no portal do governo:

> "Tem pregão aberto em Caruaru para equipamentos de informática?"
>
> "Detalha a licitação 10091536000113-1-000207/2026 e lista os itens."

Sem dependências: só Node.js 18 ou mais novo. Usa a API pública de consulta do PNCP, que não pede login.

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `licitacoes_abertas` | Licitações com prazo de proposta ainda aberto (padrão: próximos 30 dias, Pregão Eletrônico) |
| `buscar_licitacoes` | Contratações publicadas num período (padrão: últimos 7 dias) |
| `detalhar_licitacao` | Detalhes de uma contratação pelo número de controle PNCP, com os itens e valores estimados |
| `listar_modalidades` | Códigos das modalidades (Pregão, Dispensa, Concorrência...) |

Filtros: `uf`, `codigoMunicipioIbge`, `modalidade`, `termo` (palavra no objeto da compra, sem diferenciar acento), `pagina` e `tamanhoPagina`.

Cada resultado traz órgão, cidade, valor estimado, prazo das propostas e o link do edital no portal.

## Instalar

```
git clone https://github.com/pefalne/mcp-pncp-licitacoes.git
```

### Claude Code

```
claude mcp add pncp -- node /caminho/para/mcp-pncp-licitacoes/src/index.js
```

### Claude Desktop, Cursor e outros

No arquivo de configuração de servidores MCP do aplicativo:

```json
{
  "mcpServers": {
    "pncp": {
      "command": "node",
      "args": ["/caminho/para/mcp-pncp-licitacoes/src/index.js"]
    }
  }
}
```

### Docker

```
docker build -t mcp-pncp-licitacoes .
docker run -i --rm mcp-pncp-licitacoes
```

## Bom saber

- **A API do PNCP é lenta.** Cada busca pode levar de 10 a 40 segundos. O servidor espera até 90 s, tenta de novo uma vez se o portal der erro e guarda as respostas por 10 minutos.
- A busca exige uma modalidade (o padrão é 6, Pregão Eletrônico). Para dispensas, use `modalidade: 8`.
- O filtro `termo` olha só a página que veio da API. Se não achar, peça a próxima página.
- Os dados são públicos e vêm direto do PNCP. Confira sempre o edital oficial antes de participar de uma licitação.

## Desenvolvimento

```
npm test
```

Os testes usam respostas no formato real da API, sem acessar a internet. O protocolo MCP (JSON-RPC 2.0 por stdio) está implementado em `src/servidor.js`, sem SDK.

## Licença

MIT
