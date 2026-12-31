// Cópia fiel da lógica do exportador do jogo (baixarTabelaDePrecosCsv + cel + numeroCsv + dataHoraCsv,
// pokeidle.io v1.595.14) usada para gerar CSVs de teste. Os textos de cabeçalho/enum vêm do i18n público.
const L = {
  pt: {
    sep: ';', data: 'Data', tipo: 'Tipo', item: 'Item', qtd: 'Quantidade', moeda: 'Moeda', total: 'Valor total', unit: 'Valor unitário',
    vend: 'Vendedor', comp: 'Comprador', nivel: 'Nível', shiny: 'Shiny', nota: 'Nota', iv: 'IV total', pot: 'Potência', qual: 'Qualidade',
    pokemon: 'Pokemon', itemT: 'Item', diamante: 'Diamante', coins: 'Coins', gemas: 'Gemas', sim: 'sim', banida: 'Conta banida', leilao: 'Leilão Banidos',
    jogador: 'Jogador', gemasH: 'Gemas', rede: 'Rede', status: 'Status', saque: 'Saque de gemas', deposito: 'Depósito de gemas',
  },
  en: {
    sep: ',', data: 'Date', tipo: 'Type', item: 'Item', qtd: 'Quantity', moeda: 'Currency', total: 'Total amount', unit: 'Unit amount',
    vend: 'Seller', comp: 'Buyer', nivel: 'Level', shiny: 'Shiny', nota: 'Score', iv: 'Total IV', pot: 'Power tier', qual: 'Quality',
    pokemon: 'Pokemon', itemT: 'Item', diamante: 'Diamond', coins: 'Coins', gemas: 'Gems', sim: 'yes', banida: 'Banned account', leilao: 'Banned Auction',
    jogador: 'Player', gemasH: 'Gems', rede: 'Network', status: 'Status', saque: 'Gem withdrawal', deposito: 'Gem deposit',
  },
  es: {
    sep: ';', data: 'Fecha', tipo: 'Tipo', item: 'Artículo', qtd: 'Cantidad', moeda: 'Moneda', total: 'Valor total', unit: 'Valor unitario',
    vend: 'Vendedor', comp: 'Comprador', nivel: 'Nivel', shiny: 'Shiny', nota: 'Nota', iv: 'IV total', pot: 'Potencia', qual: 'Calidad',
    pokemon: 'Pokemon', itemT: 'Objeto', diamante: 'Diamante', coins: 'Coins', gemas: 'Gemas', sim: 'sí', banida: 'Cuenta baneada', leilao: 'Subasta de Baneados',
    jogador: 'Jugador', gemasH: 'Gemas', rede: 'Red', status: 'Estado', saque: 'Saque de gemas', deposito: 'Depósito de gemas',
  },
};

export const cel = (v) => {
  const s = String(v ?? '');
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function numeroCsv(sep, v, casas = 0, fixo = false) {
  if (v == null || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  const s = fixo ? n.toFixed(casas) : String(Number(n.toFixed(casas)));
  return sep === ';' ? s.replace('.', ',') : s;
}

function dataHoraCsv(ms) {
  const d = new Date(ms);
  const p2 = (n) => String(n).padStart(2, '0');
  // o jogo usa hora local; nos testes usamos UTC para ser determinístico
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}

/**
 * linhas de mercado: [em, tipo('pokemon'|'item'|'diamante'), descricao, qtd, moedaId('gold'|'orb'), bruto, vendedor, comprador, pk, leilao]
 * tipo da aba: 'todos'|'pokemon'|'item'|'diamante' (9 ou 15 colunas) ou 'deposito'|'saque' (7 colunas).
 */
export function exportPriceTableCsv({ lang = 'pt', tipo = 'item', linhas = [], bom = true }) {
  const t = L[lang];
  const sep = t.sep;
  const gemas = tipo === 'deposito' || tipo === 'saque';
  const comPokemon = tipo === 'todos' || tipo === 'pokemon';
  const cabecalho = gemas
    ? [t.data, t.tipo, t.jogador, t.gemasH, 'USDT', t.rede, t.status]
    : [t.data, t.tipo, t.item, t.qtd, t.moeda, t.total, t.unit, t.vend, t.comp,
      ...(comPokemon ? [t.nivel, t.shiny, t.nota, t.iv, t.pot, t.qual] : [])];
  const tipoTxt = { pokemon: t.pokemon, item: t.itemT, diamante: t.diamante };
  const moedaTxt = { gold: t.coins, orb: t.gemas };
  const rows = gemas
    ? linhas.map(([em, tp, orbs, usdt, rede, jogador, status]) => [
      cel(dataHoraCsv(em)), cel(tp === 'saque' ? t.saque : t.deposito), cel(jogador ?? ''), numeroCsv(sep, orbs), numeroCsv(sep, usdt, 2, true), cel(rede ?? ''), cel(status ?? ''),
    ])
    : linhas.map(([em, tp, descricao, qtd, moedaId, bruto, vendedor, comprador, pk, leilao]) => {
      const q = Number(qtd) || 1;
      const base = tp === 'diamante' ? t.diamante : (descricao ?? '');
      const item = leilao === true ? `${base} · ${t.leilao}` : base;
      const [nivel, shiny, nota, iv, pot, qual] = pk ?? [];
      return [
        cel(dataHoraCsv(em)), cel(tipoTxt[tp] ?? tp ?? ''), cel(item), numeroCsv(sep, q), cel(moedaTxt[moedaId] ?? moedaId ?? ''),
        numeroCsv(sep, bruto), numeroCsv(sep, bruto == null ? null : Number(bruto) / q, 2),
        cel(leilao === true ? t.banida : (vendedor ?? '')), cel(comprador ?? ''),
        ...(comPokemon ? [numeroCsv(sep, nivel), shiny ? cel(t.sim) : '', numeroCsv(sep, nota, 3), numeroCsv(sep, iv), numeroCsv(sep, pot), numeroCsv(sep, qual, 3)] : []),
      ];
    });
  const texto = [cabecalho.map(cel), ...rows].map((c) => c.join(sep)).join('\n');
  return `${bom ? '﻿' : ''}${texto}\n`;
}

/** PRNG determinístico (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = {
  pt: { 'bike-frag': 'Fragmento de Bicicleta', 'key-frag': 'Fragmento de Chave', 'bronze-token': 'Boss Token' },
  en: { 'bike-frag': 'Bicycle Fragment', 'key-frag': 'Key Fragment', 'bronze-token': 'Boss Token' },
  es: { 'bike-frag': 'Fragmento de bicicleta', 'key-frag': 'Fragmento de llave', 'bronze-token': 'Boss Token' },
};

/**
 * Gera `days` dias de negócios sintéticos terminando em `endMs` (UTC naive). A taxa Coins/Gema de cada item
 * é `base[item] * trend(dia)`, com ruído. NÃO são dados reais do jogo.
 */
export function syntheticTrades({ lang = 'pt', days = 20, endMs = Date.UTC(2026, 11, 20, 23, 0), seed = 7, perDay = 6, trendLastDays = 0 } = {}) {
  const r = rng(seed);
  const base = { 'bike-frag': { coins: 150e6, gems: 900 }, 'key-frag': { coins: 160e6, gems: 960 }, 'bronze-token': { coins: 4e6, gems: 24 } };
  const rows = [];
  for (let d = days - 1; d >= 0; d--) {
    for (const [id, p] of Object.entries(base)) {
      for (let i = 0; i < perDay; i++) {
        const at = endMs - d * 864e5 - Math.floor(r() * 20 * 36e5);
        const noise = () => 0.96 + r() * 0.08;
        // nos últimos `trendLastDays` dias o Coins/Gema cai 12% (Coins mais baratos em relação às Gemas)
        const drop = d < trendLastDays ? 0.88 : 1;
        const qtd = id === 'bronze-token' ? 10 : 1 + Math.floor(r() * 2);
        const coinsUnit = Math.round(p.coins * noise() * drop);
        const gemsUnit = Math.round(p.gems * noise());
        const name = NAMES[lang][id];
        rows.push([at, 'item', name, qtd, 'gold', coinsUnit * qtd, `vend${i}`, `comp${i}`]);
        rows.push([at + 60e3, 'item', name, qtd, 'orb', gemsUnit * qtd, `vendG${i}`, `compG${i}`]);
      }
    }
  }
  return rows.sort((a, b) => a[0] - b[0]);
}
