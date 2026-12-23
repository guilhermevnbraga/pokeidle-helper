import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const V = createRequire(import.meta.url)('../vote.js');
const base = { enabled: true, available: false, busy: false, modalOpen: false, now: 10 * V.INTERVAL_MS, lastCheck: 0 };

test('checa quando o intervalo venceu e nada ocupa a tela', () => {
  assert.equal(V.shouldCheck(base), true);
});

test('não checa desligado, com voto liberado, ocupado, com modal aberto ou antes do intervalo', () => {
  for (const o of [{ enabled: false }, { available: true }, { busy: true }, { modalOpen: true }, { lastCheck: base.now - 1000 }]) {
    assert.equal(V.shouldCheck({ ...base, ...o }), false, JSON.stringify(o));
  }
});

test('a 1ª checagem acontece FIRST_DELAY_MS após o boot', () => {
  const boot = 5e9, lastCheck = V.initialLastCheck(boot);
  assert.equal(V.shouldCheck({ ...base, lastCheck, now: boot + V.FIRST_DELAY_MS - 1 }), false);
  assert.equal(V.shouldCheck({ ...base, lastCheck, now: boot + V.FIRST_DELAY_MS }), true);
});

test('título marca a conta com voto disponível', () => {
  assert.equal(V.windowTitle('Ash', true), '[VOTO] Ash · Pokeidle');
  assert.equal(V.windowTitle('Ash', false), 'Ash · Pokeidle');
});
