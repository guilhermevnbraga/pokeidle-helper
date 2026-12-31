// Comissões oficiais do Mercado da Comunidade (portado de rmt.js: netItemGems/netItemCoins).
// Item em Gemas e em Coins: 15% sobre o total do lote, arredondado para cima.
export const ITEM_FEE_RATE = 0.15;

export function netItem(unitPrice, lotSize = 1) {
  const qty = Math.max(1, Math.floor(lotSize) || 1);
  const gross = unitPrice * qty;
  if (!Number.isFinite(gross) || gross <= 0) return { gross: 0, fee: 0, net: 0, netPerUnit: 0, effPct: 0 };
  const fee = Math.ceil(gross * ITEM_FEE_RATE);
  const net = Math.max(0, gross - fee);
  return { gross, fee, net, netPerUnit: net / qty, effPct: (fee / gross) * 100 };
}
export const netItemGems = netItem;
export const netItemCoins = netItem;
