import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarketCsv } from '../market/csv.mjs';
import { cleanTrades, computeRoutes, consensus, crossArbitrage, planWithBalance, rankGemToGold, rankGoldToGem, routeMetrics } from '../market/radar.mjs';
import { netItem } from '../market/fees.mjs';
import { matchLiquidItem } from '../market/items.mjs';
import { assessItem, bestBlock, dailySeries, judge } from '../market/timing.mjs';
import { buildAlerts, filterNew, naiveNow } from '../market/alerts.mjs';
import { exportPriceTableCsv, syntheticTrades } from './fixtures/exporter.mjs';

const load = (opts) => parseMarketCsv(exportPriceTableCsv({ lang: 'pt', linhas: syntheticTrades(opts) })).trades;

test('comissão de 15% arredondada para cima (igual ao legado)', () => {
  assert.deepEqual(netItem(100), { gross: 100, fee: 15, net: 85, netPerUnit: 85, effPct: 15 });
  assert.equal(netItem(3).fee, 1); // ceil(0,45)
  assert.equal(netItem(10, 10).fee, 15);
  assert.equal(netItem(0).net, 0);
});

test('routeMetrics: Ouro->Gema e Gema->Ouro', () => {
  const m = routeMetrics(150e6, 900, 1);
  assert.equal(m.netGemsUnit, 900 - 135);
  assert.ok(Math.abs(m.coinsPerGem - 150e6 / 765) < 1e-6);
  assert.equal(m.netCoinsUnit, 150e6 - 22.5e6);
  assert.ok(Math.abs(m.netCoinsPerGem - 127.5e6 / 900) < 1e-6);
});

test('nomes de itens nos 3 idiomas casam com o mesmo id', () => {
  for (const n of ['Fragmento de Chave', 'Key Fragment', 'Fragmento de llave', '3× Key Fragment']) assert.equal(matchLiquidItem(n)?.id, 'key-frag');
  assert.equal(matchLiquidItem('Boss Token').id, 'bronze-token');
  assert.equal(matchLiquidItem('Thunder Stone'), null);
});

test('limpeza descarta banidos, trolls, outliers e itens fora da lista', () => {
  const rows = syntheticTrades({ days: 5, perDay: 4 });
  const end = rows[rows.length - 1][0];
  rows.push([end, 'item', 'Fragmento de Chave', 1, 'gold', 1, 'a', 'b']); // troll
  rows.push([end, 'item', 'Fragmento de Chave', 1, 'gold', 9e9, 'a', 'b']); // outlier P2P
  rows.push([end, 'item', 'Fragmento de Chave', 1, 'gold', 150e6, 'a', 'b', null, true]); // leilão banidos
  rows.push([end, 'item', 'Thunder Stone', 1, 'gold', 5000, 'a', 'b']); // fora da lista
  rows.push([end, 'pokemon', 'Pikachu', 1, 'orb', 100, 'a', 'b']);
  const t = parseMarketCsv(exportPriceTableCsv({ lang: 'pt', tipo: 'todos', linhas: rows })).trades;
  const c = cleanTrades(t);
  assert.deepEqual(c.discarded, { notItem: 1, banned: 1, unlisted: 1, lowPrice: 1, outlier: 1 });
  assert.equal(c.kept.length, 5 * 3 * 4 * 2);
  assert.equal(cleanTrades(t, { allItems: true }).kept.length, c.kept.length + 1);
});

test('radar: rotas por item, rankings e consenso', () => {
  const { kept, endAt } = cleanTrades(load({ days: 14 }));
  const { routes, insufficient } = computeRoutes(kept, { endAt, windowDays: 7 });
  assert.equal(routes.length, 3);
  assert.equal(insufficient.length, 0);
  const key = routes.find((r) => r.id === 'key-frag');
  assert.ok(Math.abs(key.coinsRef / 160e6 - 1) < 0.05);
  assert.ok(Math.abs(key.gemsRef / 960 - 1) < 0.05);
  const g2g = rankGoldToGem(routes);
  for (let i = 1; i < g2g.length; i++) assert.ok(g2g[i - 1].coinsPerGem <= g2g[i].coinsPerGem);
  const g2o = rankGemToGold(routes);
  for (let i = 1; i < g2o.length; i++) assert.ok(g2o[i - 1].netCoinsPerGem >= g2o[i].netCoinsPerGem);
  assert.ok(consensus(routes).coinsPerGem > 0);
  // lote do Boss Token (10) usa a comissão sobre o lote
  assert.equal(routes.find((r) => r.id === 'bronze-token').lot, 10);
});

test('radar: poucos negócios vira "insuficiente", não rota', () => {
  const { kept, endAt } = cleanTrades(load({ days: 1, perDay: 2 }));
  const r = computeRoutes(kept, { endAt, windowDays: 7, minTrades: 5 });
  assert.equal(r.routes.length, 0);
  assert.equal(r.insufficient.length, 3);
});

test('plano com saldo', () => {
  const { kept, endAt } = cleanTrades(load({ days: 10 }));
  const { routes } = computeRoutes(kept, { endAt });
  const p = planWithBalance(routes, { gold: 1e9, gems: 5000 });
  assert.ok(p.goldToGem.lots >= 1 && p.goldToGem.gemsReceived > 0);
  assert.ok(p.gemToGold.units >= 1 && p.gemToGold.coinsReceived > 0);
  assert.match(planWithBalance(routes, { gold: 10 }).goldToGem.note, /menor que 1 lote/);
});

test('judge: regras NOW/WAIT/NEUTRAL do legado', () => {
  const hist = Array.from({ length: 10 }, (_, i) => (i - 4.5) / 100); // espalhado em torno de 0
  assert.equal(judge(Math.log(1.10), null, hist, 10).verdict, 'NOW');
  assert.equal(judge(Math.log(0.90), null, hist, 10).verdict, 'WAIT');
  assert.equal(judge(0, null, hist, 10).verdict, 'NEUTRAL');
  assert.equal(judge(0, null, [], 0).verdict, 'UNKNOWN');
  assert.equal(judge(0, null, [0, 0], 2).reliable, false); // histórico curto não é confiável
});

test('timing: queda de 12% no Coins/Gema recente vira NOW em Ouro->Gema e WAIT em Gema->Ouro', () => {
  const { kept } = cleanTrades(load({ days: 25, trendLastDays: 2 }));
  const key = kept.filter((t) => t.itemId === 'key-frag');
  const ident = { id: 'key-frag', label: 'Frag. Chave', lot: 1 };
  const buy = assessItem(key, ident, 'gold-to-gem');
  assert.equal(buy.verdict, 'NOW');
  assert.equal(buy.reliable, true);
  assert.ok(buy.scorePct > 5, `score ${buy.scorePct}`);
  const sell = assessItem(key, ident, 'gem-to-gold');
  assert.equal(sell.verdict, 'WAIT');
});

test('timing: histórico curto não dá veredito confiável', () => {
  const { kept } = cleanTrades(load({ days: 4, perDay: 8 }));
  const a = assessItem(kept.filter((t) => t.itemId === 'key-frag'), { id: 'key-frag', label: 'Frag. Chave', lot: 1 }, 'gold-to-gem');
  assert.equal(a.reliable, false);
});

test('série diária e melhor bloco do dia', () => {
  const { kept } = cleanTrades(load({ days: 10 }));
  const key = kept.filter((t) => t.itemId === 'key-frag');
  assert.ok(dailySeries(key).length >= 8);
  const b = bestBlock(key, 'gold-to-gem');
  assert.ok(b === null || (b.from % 6 === 0 && b.gainPct >= 3));
});

test('alertas: oportunidade com tendência, aviso de dados velhos e --only-new', () => {
  const { kept, endAt } = cleanTrades(load({ days: 25, trendLastDays: 2 }));
  const { routes } = computeRoutes(kept, { endAt, windowDays: 7 });
  const by = new Map();
  for (const t of kept) (by.get(t.itemId) || by.set(t.itemId, []).get(t.itemId)).push(t);
  const fresh = buildAlerts({ routes, cleanByItem: by, endAt, now: endAt + 3600e3 });
  assert.ok(fresh.alerts.some((a) => a.level === 'oportunidade' && a.direction === 'gold-to-gem'));
  assert.ok(fresh.alerts.some((a) => a.level === 'atenção' && a.direction === 'gem-to-gold'));
  assert.ok(!fresh.alerts.some((a) => a.kind === 'stale'));
  const old = buildAlerts({ routes, cleanByItem: by, endAt, now: endAt + 72 * 3600e3 });
  assert.ok(old.alerts.some((a) => a.kind === 'stale' && /72h/.test(a.message)));
  const seen = {};
  assert.equal(filterNew(fresh.alerts, seen, endAt).length, fresh.alerts.length);
  assert.equal(filterNew(fresh.alerts, seen, endAt).length, 0);
  assert.ok(Number.isFinite(naiveNow()));
});

test('alerta de divergência entre itens (cross-item)', () => {
  const mk = (id, coins, gems) => ({ id, label: id, lot: 1, coinsRef: coins, gemsRef: gems, ...routeMetrics(coins, gems, 1) });
  const routes = [mk('a', 100e6, 1000), mk('b', 100e6, 1000), mk('c', 70e6, 1000)];
  const r = buildAlerts({ routes, cleanByItem: new Map(), endAt: 0, now: 0 });
  const x = r.alerts.filter((a) => a.kind === 'cross-item');
  assert.ok(x.some((a) => a.item === 'c' && a.direction === 'gold-to-gem'));
});

test('arbitragem cruzada: só vale quando as taxas implícitas divergem além das comissões', () => {
  const mk = (id, coins, gems) => ({ id, label: id, lot: 1, coinsRef: coins, gemsRef: gems, ...routeMetrics(coins, gems, 1) });
  const normal = crossArbitrage([mk('a', 100e6, 1000), mk('b', 102e6, 1000)]);
  assert.equal(normal.worth, false);
  assert.ok(normal.roiPct < 0);
  // A: Gemas caras (Coins/Gema baixo na entrada) e B: Gema vale muito em Coins na saída
  const gap = crossArbitrage([mk('a', 100e6, 1000), mk('b', 200e6, 1000)]);
  assert.equal(gap.worth, true);
  assert.equal(gap.buyId, 'a');
  assert.equal(gap.sellId, 'b');
  assert.equal(crossArbitrage([mk('a', 1, 1)]), null);
});
