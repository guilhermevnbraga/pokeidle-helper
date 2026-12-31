import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadStore, mergeTrades, pruneOld, saveStore, emptyStore } from '../market/history.mjs';
import { parseMarketCsv } from '../market/csv.mjs';
import { exportPriceTableCsv, syntheticTrades } from './fixtures/exporter.mjs';

const parse = (rows) => parseMarketCsv(exportPriceTableCsv({ lang: 'en', linhas: rows })).trades;

test('reimportar o mesmo export não duplica; export sobreposto só soma o novo', () => {
  const all = syntheticTrades({ days: 6, perDay: 3 });
  const a = parse(all.slice(0, 40));
  const b = parse(all.slice(20));
  const m1 = mergeTrades([], a);
  assert.equal(m1.added, 40);
  assert.equal(mergeTrades(m1.trades, a).added, 0);
  const m2 = mergeTrades(m1.trades, b);
  assert.equal(m2.added, all.length - 40);
  assert.equal(m2.trades.length, all.length);
});

test('negócios idênticos no mesmo minuto são preservados (multiconjunto)', () => {
  const row = [Date.UTC(2026, 11, 1, 10, 0), 'item', 'Key Fragment', 1, 'gold', 150e6, 'a', 'b'];
  const two = parse([row, row]);
  const m = mergeTrades([], two);
  assert.equal(m.trades.length, 2);
  assert.equal(mergeTrades(m.trades, two).added, 0);
  assert.equal(mergeTrades(m.trades, parse([row, row, row])).added, 1);
});

test('pruneOld mantém só os últimos N dias a partir do mais recente', () => {
  const t = parse(syntheticTrades({ days: 10, perDay: 1 }));
  assert.ok(pruneOld(t, 3).length < t.length);
  assert.equal(pruneOld([], 3).length, 0);
});

test('salvar e carregar; arquivo corrompido/versão errada dá erro claro', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pkm-'));
  const p = join(dir, 'sub', 'h.json');
  assert.deepEqual(loadStore(p), emptyStore());
  const s = emptyStore();
  s.trades = parse(syntheticTrades({ days: 2, perDay: 1 }));
  saveStore(p, s);
  assert.equal(loadStore(p).trades.length, s.trades.length);
  writeFileSync(p, '{nao json');
  assert.throws(() => loadStore(p), /corrompido/);
  writeFileSync(p, JSON.stringify({ v: 1, trades: [] }));
  assert.throws(() => loadStore(p), /versão/);
  assert.ok(readFileSync(p, 'utf8').length > 0);
});
