// Cliente da API pública de consulta do PNCP (Portal Nacional de Contratações Públicas).
// Sem login. A API é lenta (10 a 40 s por página), por isso há cache e tempo limite alto.

export const BASE_CONSULTA = 'https://pncp.gov.br/api/consulta/v1';
export const BASE_PNCP = 'https://pncp.gov.br/api/pncp/v1';
const USER_AGENT = 'mcp-pncp-licitacoes (+https://github.com/pefalne/mcp-pncp-licitacoes)';

// Códigos de modalidade de contratação do PNCP, iguais à tabela oficial
// https://pncp.gov.br/api/pncp/v1/modalidades (conferida em 01/12/2026).
export const MODALIDADES = {
  1: 'Leilão - Eletrônico',
  2: 'Diálogo Competitivo',
  3: 'Concurso',
  4: 'Concorrência - Eletrônica',
  5: 'Concorrência - Presencial',
  6: 'Pregão - Eletrônico',
  7: 'Pregão - Presencial',
  8: 'Dispensa',
  9: 'Inexigibilidade',
  10: 'Manifestação de Interesse',
  11: 'Pré-qualificação',
  12: 'Credenciamento',
  13: 'Leilão - Presencial',
  14: 'Inaplicabilidade da Licitação',
  15: 'Chamada pública',
  16: 'Concorrência - Eletrônica Internacional',
  17: 'Concorrência - Presencial Internacional',
  18: 'Pregão - Eletrônico Internacional',
  19: 'Pregão - Presencial Internacional',
  20: 'Diálogo Competitivo Internacional',
};

export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE',
  'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];

/** "2026-11-25" ou "20261125" -> "20261125". Lança erro se inválida. */
export function dataPncp(valor, nome = 'data') {
  const s = String(valor ?? '').trim().replace(/-/g, '');
  if (!/^\d{8}$/.test(s)) throw new Error(`${nome} inválida: use AAAA-MM-DD.`);
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
  if (d.getUTCFullYear() !== +s.slice(0, 4) || d.getUTCMonth() + 1 !== +s.slice(4, 6) || d.getUTCDate() !== +s.slice(6, 8)) {
    throw new Error(`${nome} inválida: ${valor}.`);
  }
  return s;
}

/** "92854876000113-1-000093/2026" -> { cnpj, ano, sequencial } */
export function lerNumeroControle(numero) {
  const m = String(numero ?? '').trim().match(/^(\d{14})-\d+-(\d{1,6})\/(\d{4})$/);
  if (!m) throw new Error('Número de controle PNCP inválido. Formato: 00000000000000-1-000000/AAAA.');
  return { cnpj: m[1], sequencial: Number(m[2]), ano: Number(m[3]) };
}

export const linkEdital = ({ cnpj, ano, sequencial }) => `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${sequencial}`;

export function validarModalidade(cod) {
  const n = Number(cod);
  if (!MODALIDADES[n]) {
    throw new Error(`Modalidade inválida. Use um destes códigos: ${Object.entries(MODALIDADES).map(([k, v]) => `${k} (${v})`).join(', ')}.`);
  }
  return n;
}

export function validarUf(uf) {
  if (uf == null || uf === '') return undefined;
  const u = String(uf).trim().toUpperCase();
  if (!UFS.includes(u)) throw new Error(`UF inválida: ${uf}.`);
  return u;
}

export class ClientePncp {
  constructor({ fetch: f = globalThis.fetch, tempoLimiteMs = 90000, cacheMs = 10 * 60 * 1000 } = {}) {
    this.fetch = f;
    this.tempoLimiteMs = tempoLimiteMs;
    this.cacheMs = cacheMs;
    this.cache = new Map();
  }

  async get(url) {
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.t < this.cacheMs) return hit.v;
    let ultimoErro;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.tempoLimiteMs);
      try {
        const r = await this.fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: ctrl.signal });
        if (r.status === 204) { this.cache.set(url, { t: Date.now(), v: null }); return null; }
        if (r.status >= 500) { ultimoErro = new Error(`PNCP respondeu ${r.status}. Tente de novo em instantes.`); continue; }
        if (!r.ok) {
          const corpo = await r.text().catch(() => '');
          let msg = corpo;
          try { msg = JSON.parse(corpo).message || corpo; } catch { /* corpo não é JSON */ }
          throw new Error(`PNCP respondeu ${r.status}${msg ? `: ${String(msg).slice(0, 200)}` : ''}`);
        }
        const v = await r.json();
        this.cache.set(url, { t: Date.now(), v });
        return v;
      } catch (e) {
        if (e.name === 'AbortError') ultimoErro = new Error(`O PNCP não respondeu em ${this.tempoLimiteMs / 1000} s.`);
        else throw e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw ultimoErro;
  }

  static montar(base, caminho, params) {
    const u = new URL(base + caminho);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
    return u.toString();
  }

  /** Contratações publicadas no período. */
  publicadas({ dataInicial, dataFinal, modalidade, uf, codigoMunicipioIbge, pagina = 1, tamanhoPagina = 20 }) {
    return this.get(ClientePncp.montar(BASE_CONSULTA, '/contratacoes/publicacao', {
      dataInicial: dataPncp(dataInicial, 'dataInicial'), dataFinal: dataPncp(dataFinal, 'dataFinal'),
      codigoModalidadeContratacao: validarModalidade(modalidade), uf: validarUf(uf), codigoMunicipioIbge, pagina, tamanhoPagina,
    }));
  }

  /** Contratações com prazo de proposta aberto até dataFinal. */
  abertas({ dataFinal, modalidade, uf, codigoMunicipioIbge, pagina = 1, tamanhoPagina = 20 }) {
    return this.get(ClientePncp.montar(BASE_CONSULTA, '/contratacoes/proposta', {
      dataFinal: dataPncp(dataFinal, 'dataFinal'), codigoModalidadeContratacao: validarModalidade(modalidade),
      uf: validarUf(uf), codigoMunicipioIbge, pagina, tamanhoPagina,
    }));
  }

  detalhe(numeroControle) {
    const { cnpj, ano, sequencial } = lerNumeroControle(numeroControle);
    return this.get(`${BASE_CONSULTA}/orgaos/${cnpj}/compras/${ano}/${sequencial}`);
  }

  itens(numeroControle, { pagina = 1, tamanhoPagina = 50 } = {}) {
    const { cnpj, ano, sequencial } = lerNumeroControle(numeroControle);
    return this.get(ClientePncp.montar(BASE_PNCP, `/orgaos/${cnpj}/compras/${ano}/${sequencial}/itens`, { pagina, tamanhoPagina }));
  }
}
