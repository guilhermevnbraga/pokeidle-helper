// Itens fungíveis líquidos do Radar RMT (portado de rmt.js: LIQUID_ITEMS) com nomes nos 3 idiomas
// do exportador (pt/en/es) e nomes antigos. Itens fora da lista só entram com --all-items.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const LIQUID_ITEMS = [
  { id: 'bike-frag', label: 'Frag. Bicicleta', minSanityCoins: 100e6, lot: 1, aliases: ['Fragmento de Bicicleta', 'Bicycle Fragment', 'Fragmento de bicicleta'] },
  { id: 'key-frag', label: 'Frag. Chave', minSanityCoins: 100e6, lot: 1, aliases: ['Fragmento de Chave', 'Key Fragment', 'Fragmento de llave'] },
  { id: 'shiny-frag', label: 'Frag. Shiny Stone', minSanityCoins: 80e6, lot: 1, aliases: ['Fragmento de Shiny Stone', 'Shiny Stone Fragment'] },
  { id: 'zmove-frag', label: 'Frag. Z-Move', minSanityCoins: 100e6, lot: 1, aliases: ['Fragmento de Z-Move', 'Z-Move Fragment'] },
  { id: 'mega-frag', label: 'Frag. MEGA Stone', minSanityCoins: 100e6, lot: 1, aliases: ['Fragmento de MEGA Stone', 'Fragmento de Mega Stone', 'Mega Stone Fragment'] },
  { id: 'mshiny-frag', label: 'Frag. MEGA Shiny', minSanityCoins: 200e6, lot: 1, aliases: ['Fragmento de MEGA Shiny Stone', 'Fragmento de Mega Stone Shiny', 'Mega Shiny Stone Fragment'] },
  { id: 'aoe-piece', label: 'Frag. AoE', minSanityCoins: 200e6, lot: 1, aliases: ['Fragmento de AoE', 'AoE Fragment', 'AoE TM Disk Piece'] },
  { id: 'bronze-token', label: 'Boss Token', minSanityCoins: 2e6, lot: 10, aliases: ['Boss Token', 'Bronze Boss Token', 'Boss Tokens'] },
];

const BY_ALIAS = new Map();
for (const it of LIQUID_ITEMS) for (const a of it.aliases) BY_ALIAS.set(norm(a), it);

/** Retorna o item líquido conhecido (ou null). Aceita prefixo de quantidade ("10× "). */
export function matchLiquidItem(name) {
  return BY_ALIAS.get(norm(String(name ?? '').replace(/^\d+\s*[×x]\s*/i, ''))) ?? null;
}

/** Identidade de um item qualquer: conhecido -> id canônico; desconhecido -> slug do nome. */
export function itemIdentity(name) {
  const known = matchLiquidItem(name);
  if (known) return { id: known.id, label: known.label, known: true, lot: known.lot, minSanityCoins: known.minSanityCoins };
  const clean = String(name ?? '').trim();
  return { id: norm(clean).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item', label: clean, known: false, lot: 1, minSanityCoins: 0 };
}
