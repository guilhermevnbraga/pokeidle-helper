// Formatação em texto (PT-BR) dos resultados.
import { crossArbitrage, rankGemToGold, rankGoldToGem } from './radar.mjs';

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const fmt = (n) => (Number.isFinite(n) ? (Math.abs(n) >= 100 ? nf0.format(n) : nf2.format(n)) : '—');
export function fmtCoins(n) {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return `${nf2.format(n / 1e9)}B`;
  if (a >= 1e6) return `${nf2.format(n / 1e6)}M`;
  if (a >= 1e3) return `${nf2.format(n / 1e3)}K`;
  return nf2.format(n);
}
export const fmtDate = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const pad = (s, n) => String(s).padEnd(n);

export function formatRadar({ routes, insufficient, endAt, discarded, windowDays, plan }) {
  const L = [];
  L.push(`Radar RMT offline · janela ${windowDays}d até ${fmtDate(endAt)} (hora do jogo) · taxa REALIZADA, sem book`);
  if (!routes.length) {
    L.push('Nenhum item com negócios suficientes nas duas moedas. Importe mais exports ou use --min-trades menor.');
  } else {
    L.push('', 'Ouro → Gema (menos Coins por Gema é melhor; já com a comissão de 15%):');
    rankGoldToGem(routes).forEach((r, i) => L.push(`  ${i + 1}. ${pad(r.label, 20)} ${fmtCoins(r.coinsPerGem)} Coins/Gema · 1000 Gemas = ${fmtCoins(r.coinsFor1000Gems)} · compra ${fmtCoins(r.coinsRef)}/un (${r.coins.n} neg.) vende ${fmt(r.gemsRef)} Gemas/un (${r.gems.n} neg.)${r.warnings.length ? ` ⚠ ${r.warnings.join('; ')}` : ''}`));
    L.push('', 'Gema → Ouro (mais Coins líquidos por Gema é melhor):');
    rankGemToGold(routes).forEach((r, i) => L.push(`  ${i + 1}. ${pad(r.label, 20)} ${fmtCoins(r.netCoinsPerGem)} Coins/Gema · 1000 Gemas = ${fmtCoins(r.coinsFor1000GemsOut)}`));
  }
  const arb = crossArbitrage(routes);
  if (arb) L.push('', `Arbitragem cruzada: melhor par ${arb.buyLabel} (Ouro→Gema) + ${arb.sellLabel} (Gema→Ouro) = ${arb.roiPct >= 0 ? '+' : ''}${nf2.format(arb.roiPct)}% por ciclo: ${arb.worth ? 'VALE TRADING (confirme os preços no jogo)' : 'NÃO VALE TRADING AGORA'}.`);
  if (plan?.goldToGem) {
    const p = plan.goldToGem;
    L.push('', p.lots ? `Com seu ouro: ${p.lots} lote(s) de ${p.item} (${p.units} un) gastam ~${fmtCoins(p.coinsSpent)} Coins e rendem ~${fmt(p.gemsReceived)} Gemas.` : `Com seu ouro: ${p.note}.`);
  }
  if (plan?.gemToGold) {
    const p = plan.gemToGold;
    L.push(p.units ? `Com suas gemas: ${p.units} un de ${p.item} gastam ~${fmt(p.gemsSpent)} Gemas e rendem ~${fmtCoins(p.coinsReceived)} Coins.` : `Com suas gemas: ${p.note}.`);
  }
  if (insufficient.length) L.push('', `Sem dados suficientes: ${insufficient.map((x) => `${x.label} (${x.coinsTrades} Coins/${x.gemsTrades} Gemas)`).join(', ')}.`);
  const d = discarded;
  L.push('', `Descartados na limpeza: ${d.outlier} outliers, ${d.banned} de banidos/leilão, ${d.lowPrice} preço troll, ${d.unlisted} itens fora da lista líquida, ${d.notItem} não-itens.`);
  return L.join('\n');
}

export function formatAlerts({ alerts, assessments }, { verbose = false } = {}) {
  const L = [];
  if (!alerts.length) L.push('Nenhum alerta agora.');
  for (const a of alerts) L.push(`[${a.level.toUpperCase()}] ${a.message}`);
  if (verbose) {
    L.push('', 'Veredito por item/direção:');
    for (const a of assessments) L.push(`  ${pad(a.label, 20)} ${pad(a.direction, 12)} ${pad(a.verdict, 8)} ${a.reasons.join('; ')}${a.bestWindow ? ` · melhor janela ${a.bestWindow.text}` : ''}`);
  }
  return L.join('\n');
}
