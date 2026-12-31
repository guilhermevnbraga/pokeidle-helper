// Alertas de oportunidade. Só informam: não executam nada no jogo.
import { assessItem } from './timing.mjs';
import { consensus, crossArbitrage } from './radar.mjs';

export const ALERT_DEFAULTS = { minScorePct: 3, crossItemPct: 8, staleHours: 24 };
const DIR_LABEL = { 'gold-to-gem': 'Ouro → Gema', 'gem-to-gold': 'Gema → Ouro' };

/** Hora "ingênua" do jogo equivalente ao relógio desta máquina (as datas do CSV não trazem fuso). */
export const naiveNow = (now = new Date()) => now.getTime() - now.getTimezoneOffset() * 60e3;

export function buildAlerts({ routes, cleanByItem, endAt, now = naiveNow(), opts = {} }) {
  const o = { ...ALERT_DEFAULTS, ...opts };
  const alerts = [];
  const assessments = [];
  const ageH = (now - endAt) / 36e5;
  if (ageH > o.staleHours) {
    alerts.push({ level: 'info', kind: 'stale', message: `dados com ${Math.round(ageH)}h: o negócio mais recente do export é antigo. Baixe um export novo (o jogo limita a 1 por hora).` });
  }
  for (const r of routes) {
    for (const dir of ['gold-to-gem', 'gem-to-gold']) {
      const a = assessItem(cleanByItem.get(r.id) || [], r, dir, { endAt });
      assessments.push(a);
      const tag = `${r.label} · ${DIR_LABEL[dir]}`;
      if (a.verdict === 'NOW' && a.reliable && a.scorePct >= o.minScorePct) {
        alerts.push({ level: 'oportunidade', kind: 'timing', item: r.id, direction: dir, scorePct: a.scorePct, message: `${tag}: taxa ${a.scorePct.toFixed(1).replace('.', ',')}% melhor que o normal. ${a.reasons.join('; ')}.` });
      } else if (a.verdict === 'WAIT' && a.reliable) {
        alerts.push({ level: 'atenção', kind: 'timing', item: r.id, direction: dir, scorePct: a.scorePct, message: `${tag}: taxa abaixo do normal, melhor esperar. ${a.reasons.join('; ')}.` });
      }
    }
  }
  // Divergência entre itens: se um item é "ponte" bem mais barata/lucrativa que o consenso.
  if (routes.length >= 3) {
    const c = consensus(routes);
    for (const r of routes) {
      const cheaper = (1 - r.coinsPerGem / c.coinsPerGem) * 100;
      if (cheaper >= o.crossItemPct) alerts.push({ level: 'oportunidade', kind: 'cross-item', item: r.id, direction: 'gold-to-gem', scorePct: cheaper, message: `${r.label} · Ouro → Gema: ${cheaper.toFixed(1).replace('.', ',')}% mais barato que a taxa de consenso entre itens.` });
      const richer = (r.netCoinsPerGem / c.netCoinsPerGem - 1) * 100;
      if (richer >= o.crossItemPct) alerts.push({ level: 'oportunidade', kind: 'cross-item', item: r.id, direction: 'gem-to-gold', scorePct: richer, message: `${r.label} · Gema → Ouro: rende ${richer.toFixed(1).replace('.', ',')}% mais Coins por Gema que o consenso entre itens.` });
    }
  }
  const arb = crossArbitrage(routes);
  if (arb?.worth) alerts.push({ level: 'oportunidade', kind: 'arbitrage', item: arb.buyId, direction: 'gold-to-gem', scorePct: arb.roiPct, message: `Arbitragem cruzada: Ouro → Gema via ${arb.buyLabel} e Gema → Ouro via ${arb.sellLabel} rende ${arb.roiPct.toFixed(1).replace('.', ',')}% (taxas realizadas, sem book: confirme preços no jogo antes de agir).` });
  const order = { oportunidade: 0, 'atenção': 1, info: 2 };
  alerts.sort((a, b) => order[a.level] - order[b.level] || (b.scorePct ?? 0) - (a.scorePct ?? 0));
  return { alerts, assessments };
}

/** Marca como já vistos (por dia do export) para `--only-new`. */
export function filterNew(alerts, seen, endAt) {
  const day = new Date(endAt).toISOString().slice(0, 10);
  const fresh = [];
  for (const a of alerts) {
    const key = `${a.kind}|${a.item ?? ''}|${a.direction ?? ''}|${a.level}|${day}`;
    if (seen[key]) continue;
    seen[key] = day;
    fresh.push(a);
  }
  return fresh;
}
