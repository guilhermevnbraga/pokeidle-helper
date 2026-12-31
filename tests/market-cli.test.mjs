import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../market/run.mjs';
import { exportPriceTableCsv, syntheticTrades } from './fixtures/exporter.mjs';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'pkm-cli-'));
  const rows = syntheticTrades({ days: 25, trendLastDays: 2 });
  const f1 = join(dir, 'a.csv');
  const f2 = join(dir, 'b.csv');
  writeFileSync(f1, exportPriceTableCsv({ lang: 'pt', linhas: rows.slice(0, Math.floor(rows.length * 0.7)) }));
  writeFileSync(f2, exportPriceTableCsv({ lang: 'pt', linhas: rows.slice(Math.floor(rows.length * 0.5)) }));
  return { dir, f1, f2, store: join(dir, 'h.json') };
}
const exec = (args) => {
  const out = [];
  const code = run(args, (s) => out.push(s));
  return { code, text: out.join('\n') };
};

test('fluxo completo: import (com sobreposição) -> status -> radar -> alerts', () => {
  const { f1, f2, store } = setup();
  const i1 = exec(['import', f1, '--store', store]);
  assert.match(i1.text, /negócios lidos \(pt, 9 colunas\)/);
  const i2 = exec(['import', f2, f1, '--store', store]);
  assert.match(i2.text, /, 0 novos/); // f1 reimportado não soma
  assert.match(exec(['status', '--store', store]).text, /\d+ negócios, 3 itens/);
  const radar = exec(['radar', '--store', store, '--gold', '1000000000', '--gems', '5000']);
  assert.match(radar.text, /Ouro → Gema/);
  assert.match(radar.text, /Frag\. Chave/);
  assert.match(radar.text, /Com seu ouro: \d+ lote/);
  const alerts = exec(['alerts', '--store', store, '--verbose']);
  assert.match(alerts.text, /\[OPORTUNIDADE\]/);
  assert.match(alerts.text, /\[ATENÇÃO\]/);
  const first = exec(['alerts', '--store', store, '--only-new']);
  assert.match(first.text, /OPORTUNIDADE/);
  assert.match(exec(['alerts', '--store', store, '--only-new']).text, /Nenhum alerta/);
});

test('--json e --file (sem usar histórico)', () => {
  const { f1 } = setup();
  const j = JSON.parse(exec(['radar', '--file', f1, '--json']).text);
  assert.equal(j.routes.length, 3);
  assert.ok(j.discarded.outlier >= 0);
});

test('erros claros: sem histórico, CSV inválido, comando e opção inválidos', () => {
  const { dir, store } = setup();
  assert.throws(() => exec(['radar', '--store', store]), /histórico vazio/);
  const bad = join(dir, 'x.csv');
  writeFileSync(bad, 'a;b\n1;2\n');
  assert.throws(() => exec(['import', bad, '--store', store]), /não parece a Tabela de preços/);
  assert.throws(() => exec(['xyz']), /comando desconhecido/);
  assert.throws(() => exec(['radar', '--window', '-3', '--store', store]), /inválido|vazio/);
  assert.throws(() => exec(['alerts', '--file', bad, '--only-new']), /Data\/Date\/Fecha/);
  assert.equal(exec([]).code, 0);
});

import { execFileSync, spawnSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'market', 'cli.mjs');

test('entrada real: --help imprime e erros saem com código 1', () => {
  const help = execFileSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' });
  assert.match(help, /PokeIdle Market Analyzer 2\.0/);
  const bad = spawnSync(process.execPath, [CLI, 'xyz'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /comando desconhecido/);
});

test('entrada real via symlink (como o bin do npm)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pkm-link-'));
  const link = join(dir, 'pokeidle-market');
  symlinkSync(CLI, link);
  assert.match(execFileSync(process.execPath, [link, '--help'], { encoding: 'utf8' }), /Uso: node market\/cli\.mjs/);
});

test('entrada real: import + radar de ponta a ponta no processo', () => {
  const { f1, store } = setup();
  const out = execFileSync(process.execPath, [CLI, 'import', f1, '--store', store], { encoding: 'utf8' });
  assert.match(out, /Histórico: \d+ negócios/);
  assert.match(execFileSync(process.execPath, [CLI, 'radar', '--store', store], { encoding: 'utf8' }), /Radar RMT offline/);
});
