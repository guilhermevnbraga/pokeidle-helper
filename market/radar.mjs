// Radar RMT offline (Ouro <-> Gema), portado de rmt.js. Em vez do book ao vivo, usa a taxa REALIZADA:
// mediana ponderada por quantidade dos preços unitários dos negócios concluídos na janela.
// Sem book, o preço que você conseguiria agora pode diferir (ver README, "limites").
import { itemIdentity } from './items.mjs';
import { netItem } from './fees.mjs';
import { median, weightedQuantile } from './stats.mjs';

export const DEFAULTS = { windowDays: 7, minTrades: 5, minPrice: 2 };
const DAY = 864e5;

/** Remove o que o legado também ignorava: leilão de banidos, conta banida, preços troll e outliers P2P. */
export function cleanTrades(trades, { allItems = false, baselineDays = 30, minPrice = DEFAULTS.minPrice } = {}) {
  const discarded = { notItem: 0, banned: 0, unlisted: 0, lowPrice: 0, outlier: 0 };
  const endAt = trades.reduce((m, t) => Math.max(m, t.at), 0);
  const scope = [];
  for (const t of trades) {
    if (t.type !== 'item') { discarded.notItem++; continue; }
    if (t.auction || t.bannedSeller) { discarded.banned++; continue; }
    if (!allItems && !t.itemKnown) { discarded.unlisted++; continue; }
    if (t.unit < minPrice) { discarded.lowPrice++; continue; }
    scope.push(t);
  }
  // Outlier por (item, moeda): referência = mediana dos últimos `baselineDays` (regra de stones.js:
  // unitário > ref x1,85 (qtd 1) ou x2,5, ou < 15% da ref).
  const groups = new Map();
  for (const t of scope) {
    if (t.at < endAt - baselineDays * DAY) continue;
    const k = `${t.itemId}|${t.currency}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(t.unit);
  }
  const refs = new Map([...groups].map(([k, v]) => [k, v.length >= 3 ? median(v) : 0]));
  const kept = [];
  for (const t of scope) {
    const ref = refs.get(`${t.itemId}|${t.currency}`) || 0;
    if (ref > 0) {
      const maxMult = t.qty === 1 ? 1.85 : 2.5;
      if (t.unit > ref * maxMult || t.unit < Math.max(minPrice, Math.floor(ref * 0.15))) { discarded.outlier++; continue; }
    }
    kept.push(t);
  }
  return { kept, discarded, endAt };
}

export function summarize(trades) {
  if (!trades.length) return null;
  const pts = trades.map((t) => ({ v: t.unit, w: t.qty }));
  const ref = weightedQuantile(pts, 0.5);
  const p25 = weightedQuantile(pts, 0.25);
  const p75 = weightedQuantile(pts, 0.75);
  return {
    n: trades.length,
    units: trades.reduce((s, t) => s + t.qty, 0),
    ref, p25, p75,
    dispersion: ref > 0 ? (p75 - p25) / ref : 0,
    lastAt: trades.reduce((m, t) => Math.max(m, t.at), 0),
  };
}

/** Métricas das duas direções a partir dos preços de referência (mesmas fórmulas de evaluateItemRoute). */
export function routeMetrics(coinsRef, gemsRef, lot = 1) {
  const netGems = netItem(gemsRef, lot);
  const netCoins = netItem(coinsRef, 1);
  const coinsPerGem = coinsRef / netGems.netPerUnit; // Ouro -> Gema: menor é melhor
  const netCoinsPerGem = netCoins.netPerUnit / gemsRef; // Gema -> Ouro: maior é melhor
  return {
    coinsPerGem, netCoinsPerGem,
    netGemsUnit: netGems.netPerUnit, netGemsLot: netGems.net, effFeePct: netGems.effPct,
    netCoinsUnit: netCoins.netPerUnit,
    coinsFor1000Gems: coinsPerGem * 1000,
    coinsFor1000GemsOut: netCoinsPerGem * 1000,
  };
}

export function computeRoutes(trades, { endAt, windowDays = DEFAULTS.windowDays, minTrades = DEFAULTS.minTrades } = {}) {
  const end = endAt ?? trades.reduce((m, t) => Math.max(m, t.at), 0);
  const from = end - windowDays * DAY;
  const byItem = new Map();
  for (const t of trades) {
    if (t.at > end || t.at <= from) continue;
    (byItem.get(t.itemId) || byItem.set(t.itemId, { name: t.item, coins: [], gems: [] }).get(t.itemId))[t.currency].push(t);
  }
  const routes = [];
  const insufficient = [];
  for (const [id, g] of byItem) {
    const ident = itemIdentity(g.name);
    const c = summarize(g.coins);
    const m = summarize(g.gems);
    if (!c || !m || c.n < minTrades || m.n < minTrades) {
      insufficient.push({ id, label: ident.label, coinsTrades: g.coins.length, gemsTrades: g.gems.length });
      continue;
    }
    const warnings = [];
    if (ident.minSanityCoins && c.ref < ident.minSanityCoins) warnings.push('preço Coins abaixo do esperado');
    if (c.dispersion > 0.6 || m.dispersion > 0.6) warnings.push('preço instável (faixa P25-P75 larga)');
    if (Math.min(c.n, m.n) < minTrades * 2) warnings.push('poucos negócios');
    if (end - Math.min(c.lastAt, m.lastAt) > 2 * DAY) warnings.push('sem negócios recentes (>48h)');
    routes.push({
      id, label: ident.label, known: ident.known, lot: ident.lot, endAt: end, windowDays,
      coins: c, gems: m, coinsRef: c.ref, gemsRef: m.ref,
      ...routeMetrics(c.ref, m.ref, ident.lot), warnings,
    });
  }
  return { routes, insufficient, endAt: end };
}

export const rankGoldToGem = (routes) => routes.slice().sort((a, b) => a.coinsPerGem - b.coinsPerGem);
export const rankGemToGold = (routes) => routes.slice().sort((a, b) => b.netCoinsPerGem - a.netCoinsPerGem);

/** Taxa de consenso entre itens: mediana de Coins/Gema (cada item é uma "ponte" Ouro<->Gema). */
export const consensus = (routes) => ({
  coinsPerGem: median(routes.map((r) => r.coinsPerGem)),
  netCoinsPerGem: median(routes.map((r) => r.netCoinsPerGem)),
});

/** Plano simples com saldo: quanto rende se o jogador usar a melhor rota hoje (preços realizados). */
export function planWithBalance(routes, { gold = 0, gems = 0 } = {}) {
  const out = {};
  if (gold > 0 && routes.length) {
    const r = rankGoldToGem(routes)[0];
    const lots = Math.floor(gold / (r.coinsRef * r.lot));
    out.goldToGem = lots > 0
      ? { item: r.label, lots, units: lots * r.lot, coinsSpent: Math.round(lots * r.lot * r.coinsRef), gemsReceived: lots * r.netGemsLot, coinsPerGem: r.coinsPerGem }
      : { item: r.label, lots: 0, note: `saldo menor que 1 lote (${Math.round(r.coinsRef * r.lot)} Coins)` };
  }
  if (gems > 0 && routes.length) {
    const r = rankGemToGold(routes)[0];
    const units = Math.floor(gems / r.gemsRef);
    out.gemToGold = units > 0
      ? { item: r.label, units, gemsSpent: Math.round(units * r.gemsRef), coinsReceived: Math.round(units * r.netCoinsUnit), netCoinsPerGem: r.netCoinsPerGem }
      : { item: r.label, units: 0, note: `saldo menor que 1 unidade (${Math.round(r.gemsRef)} Gemas)` };
  }
  return out;
}

/**
 * Arbitragem cruzada (buildTradingPlan do legado): compra Gemas com Ouro usando o item A e converte de volta
 * com o item B (A != B). ROI = netCoinsPerGem(B) / coinsPerGem(A) - 1. Com 15% de comissão em cada perna só
 * há lucro se as taxas implícitas dos dois itens divergirem muito; com taxas realizadas isso é raro.
 */
export function crossArbitrage(routes, { minRoiPct = 3 } = {}) {
  let best = null;
  for (const a of routes) {
    for (const b of routes) {
      if (a.id === b.id) continue;
      const roiPct = (b.netCoinsPerGem / a.coinsPerGem - 1) * 100;
      if (!Number.isFinite(roiPct)) continue;
      if (!best || roiPct > best.roiPct) best = { buyId: a.id, buyLabel: a.label, sellId: b.id, sellLabel: b.label, roiPct, coinsPerGemIn: a.coinsPerGem, netCoinsPerGemOut: b.netCoinsPerGem };
    }
  }
  return best ? { ...best, worth: best.roiPct >= minRoiPct } : null;
}
