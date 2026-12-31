// Análise temporal offline (portada de timing.js): a taxa de agora é boa ou vale esperar?
// "Agora" = últimos `recentDays` do export; referência justa = 7 dias anteriores (análogo à média 7d
// do jogo); histórico = série diária dos dias anteriores. Mesma regra de veredito do legado.
import { median } from './stats.mjs';
import { routeMetrics, summarize } from './radar.mjs';

const DAY = 864e5;
export const NOW_PCT = 2;       // >= +2% vs normal => bom momento
export const WAIT_PCT = -5;     // <= -5% vs normal => esperar
export const HIST_MIN_N = 7;    // dias com leitura para confiar no histórico
export const HIST_MIN_SPAN_DAYS = 7;
export const BLOCK_H = 6;       // janelas do dia (4 blocos)

const dirOf = (d) => (d === 'gem-to-gold' ? 'gem-to-gold' : 'gold-to-gem');
const metricOf = (m, dir) => (dir === 'gem-to-gold' ? m.netCoinsPerGem : m.coinsPerGem);
// "goodness" em log: maior = melhor. Ouro->Gema quer Coins/Gema baixo; Gema->Ouro quer alto.
const good = (v, dir) => (dir === 'gem-to-gold' ? Math.log(v) : -Math.log(v));
const pctOf = (dlog) => (Math.exp(dlog) - 1) * 100;
export const sgn = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1).replace('.', ',')}%`;

function pooled(trades, lot, minTrades) {
  const c = summarize(trades.filter((t) => t.currency === 'coins'));
  const g = summarize(trades.filter((t) => t.currency === 'gems'));
  if (!c || !g || c.n < minTrades || g.n < minTrades) return null;
  return { ...routeMetrics(c.ref, g.ref, lot), coinsRef: c.ref, gemsRef: g.ref, n: Math.min(c.n, g.n) };
}

/** Série diária (um ponto por dia com >= minTrades em cada moeda). */
export function dailySeries(trades, { minTrades = 2, lot = 1 } = {}) {
  const days = new Map();
  for (const t of trades) {
    const d = Math.floor(t.at / DAY);
    (days.get(d) || days.set(d, []).get(d)).push(t);
  }
  return [...days].sort((a, b) => a[0] - b[0]).map(([d, ts]) => {
    const m = pooled(ts, lot, minTrades);
    return m ? { day: d * DAY, ...m } : null;
  }).filter(Boolean);
}

/** Núcleo comum do veredito (judge() do legado). */
export function judge(gc, fairGood, histGoods, spanDays) {
  const o = {
    verdict: 'UNKNOWN', scorePct: null, fairPct: null, histPct: null, percentile: null, n: histGoods.length, spanDays,
    reliable: histGoods.length >= HIST_MIN_N && spanDays >= HIST_MIN_SPAN_DAYS, medianUpsidePct: null, bestUpsidePct: null,
  };
  if (fairGood != null) o.fairPct = pctOf(gc - fairGood);
  if (histGoods.length) {
    o.percentile = (histGoods.filter((g) => g <= gc).length / histGoods.length) * 100;
    if (o.reliable) {
      const med = median(histGoods);
      o.histPct = pctOf(gc - med);
      o.medianUpsidePct = Math.max(0, pctOf(med - gc));
      o.bestUpsidePct = Math.max(0, pctOf(Math.max(...histGoods) - gc));
    }
  }
  const parts = [o.fairPct, o.histPct].filter((v) => v != null);
  if (!parts.length) return o;
  o.scorePct = parts.reduce((a, b) => a + b, 0) / parts.length;
  let v = o.scorePct >= NOW_PCT ? 'NOW' : (o.scorePct <= WAIT_PCT ? 'WAIT' : 'NEUTRAL');
  if (o.reliable) {
    if (o.percentile >= 80 && o.scorePct > WAIT_PCT) v = 'NOW';
    else if (o.percentile <= 20 && o.scorePct < NOW_PCT) v = 'WAIT';
  }
  o.verdict = v;
  return o;
}

/** Melhor janela de 6h do dia (hora do jogo) pela taxa realizada; exige >=3 negócios por moeda no bloco. */
export function bestBlock(trades, dir, lot = 1) {
  const blocks = new Map();
  for (const t of trades) {
    const b = Math.floor(new Date(t.at).getUTCHours() / BLOCK_H);
    (blocks.get(b) || blocks.set(b, []).get(b)).push(t);
  }
  const rated = [...blocks].map(([b, ts]) => [b, pooled(ts, lot, 3)]).filter(([, m]) => m)
    .map(([b, m]) => [b, good(metricOf(m, dir), dir)]);
  if (rated.length < 2) return null;
  const med = median(rated.map(([, g]) => g));
  const [bb, bg] = rated.reduce((p, q) => (q[1] > p[1] ? q : p));
  const gainPct = pctOf(bg - med);
  if (gainPct < 3) return null;
  const f = (n) => String(n).padStart(2, '0');
  return { from: bb * BLOCK_H, to: (bb + 1) * BLOCK_H, gainPct, text: `${f(bb * BLOCK_H)}–${f((bb + 1) * BLOCK_H)}h (+${gainPct.toFixed(1).replace('.', ',')}% vs mediana dos blocos)` };
}

/** Avalia um item ({id,label,lot}) numa direção. `trades` = negócios limpos do item (qualquer moeda). */
export function assessItem(trades, ident, dir, { endAt, recentDays = 2, minTrades = 3 } = {}) {
  dir = dirOf(dir);
  const end = endAt ?? trades.reduce((m, t) => Math.max(m, t.at), 0);
  const recentFrom = end - recentDays * DAY;
  const out = { id: ident.id, label: ident.label, direction: dir, verdict: 'UNKNOWN', reliable: false, reasons: [] };
  const recent = trades.filter((t) => t.at > recentFrom && t.at <= end);
  const cur = pooled(recent, ident.lot, minTrades);
  if (!cur) { out.reasons.push(`poucos negócios nas últimas ${recentDays * 24}h (mín. ${minTrades} por moeda)`); return out; }
  const older = trades.filter((t) => t.at <= recentFrom);
  const fair = pooled(older.filter((t) => t.at > recentFrom - 7 * DAY), ident.lot, 5);
  const series = dailySeries(older, { lot: ident.lot });
  const gc = good(metricOf(cur, dir), dir);
  const histGoods = series.map((p) => good(metricOf(p, dir), dir));
  const spanDays = series.length ? (series[series.length - 1].day - series[0].day) / DAY + 1 : 0;
  const j = judge(gc, fair ? good(metricOf(fair, dir), dir) : null, histGoods, spanDays);
  Object.assign(out, j, { current: metricOf(cur, dir) });
  if (j.fairPct != null) out.reasons.push(`${sgn(j.fairPct)} vs 7 dias anteriores`);
  if (j.reliable) out.reasons.push(`${sgn(j.histPct)} vs mediana diária (${j.n} dias, melhor que ${Math.round(j.percentile)}%)`);
  else if (j.n) out.reasons.push(`histórico curto (${j.n} dia(s) com leitura): importe mais exports`);
  if (j.verdict === 'WAIT' && j.medianUpsidePct) out.reasons.push(`voltar à mediana rende ~+${j.medianUpsidePct.toFixed(1).replace('.', ',')}%`);
  if (!j.fairPct && !j.histPct) out.reasons.push('sem referência anterior (importe um export mais antigo ou mais longo)');
  if (j.reliable) out.bestWindow = bestBlock(older, dir, ident.lot);
  return out;
}
