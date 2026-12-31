// Histórico local acumulado de negócios (JSON). Cada export do jogo traz só as ~5.000 linhas mais
// recentes, então exports consecutivos se sobrepõem: a união é feita sem duplicar.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const STORE_VERSION = 2;
export const MAX_AGE_DAYS = 90;

export const emptyStore = () => ({ v: STORE_VERSION, trades: [], imports: [], alertsSeen: {} });

/** Chave de identidade de um negócio (o CSV não traz id). */
export const tradeKey = (t) => [t.at, t.type, t.item, t.qty, t.currency, t.total, t.seller, t.buyer, t.auction ? 1 : 0].join('|');

const countKeys = (list) => {
  const m = new Map();
  for (const t of list) m.set(tradeKey(t), (m.get(tradeKey(t)) || 0) + 1);
  return m;
};

/**
 * União como multiconjunto: negócios idênticos na mesma data/minuto são legítimos (ex.: duas vendas
 * iguais), então para cada chave vale max(ocorrências no histórico, ocorrências no novo export).
 * Reimportar o mesmo arquivo não adiciona nada.
 */
export function mergeTrades(existing, incoming) {
  const have = countKeys(existing);
  const seen = new Map();
  const added = [];
  for (const t of incoming) {
    const k = tradeKey(t);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    if (n > (have.get(k) || 0)) added.push(t);
  }
  return { trades: existing.concat(added).sort((a, b) => a.at - b.at), added: added.length };
}

export function pruneOld(trades, maxAgeDays = MAX_AGE_DAYS) {
  if (!trades.length) return trades;
  const newest = trades.reduce((m, t) => Math.max(m, t.at), 0);
  const cutoff = newest - maxAgeDays * 864e5;
  return trades.filter((t) => t.at >= cutoff);
}

export function loadStore(path) {
  if (!existsSync(path)) return emptyStore();
  let data;
  try { data = JSON.parse(readFileSync(path, 'utf8')); } catch (e) { throw new Error(`histórico corrompido em ${path}: ${e.message}`); }
  if (!data || data.v !== STORE_VERSION || !Array.isArray(data.trades)) throw new Error(`histórico em ${path} não é da versão ${STORE_VERSION}`);
  return { ...emptyStore(), ...data };
}

export function saveStore(path, store) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(store));
  renameSync(tmp, path);
}
