// Parser do CSV "Tabela de preços" exportado pelo próprio jogo (botão de exportar do Mercado).
// Formato confirmado no código público do exportador (baixarTabelaDePrecosCsv, pokeidle.io v1.595.14):
//  - começa com BOM; separador ";" (pt/es) ou "," (en); decimal com vírgula só quando o separador é ";"
//  - aspas duplas escapadas como "" quando a célula tem separador, aspas ou quebra de linha
//  - data local "YYYY-MM-DD HH:MM" (sem fuso)
//  - 9 colunas (Itens/Diamantes), 15 colunas (Tudo/Pokémon, com nível/shiny/nota/IV/potência/qualidade)
//    ou 7 colunas (Depósitos/Saques de Gemas: não é análise de mercado e é recusado)
// Só lê texto de um arquivo que o usuário baixou; nunca toca no jogo.
import { itemIdentity } from './items.mjs';

export class CsvFormatError extends Error {}

const BOM = '﻿';
const HEADER_FIRST = { data: 'pt', date: 'en', fecha: 'es' };
const TYPE_MAP = { pokemon: 'pokemon', item: 'item', objeto: 'item', diamante: 'diamond', diamond: 'diamond' };
const CURRENCY_MAP = { coins: 'coins', gemas: 'gems', gems: 'gems' };
const YES = new Set(['sim', 'yes', 'si']);
const BANNED_AUCTION = /\s*·\s*(leil[aã]o banidos|banned auction|subasta de baneados)\s*$/i;
const BANNED_ACCOUNT = new Set(['conta banida', 'banned account', 'cuenta baneada']);
const strip = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Divide o texto em linhas de células respeitando aspas (RFC 4180 com separador configurável). */
export function splitCsv(text, sep) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  if (quoted) throw new CsvFormatError('aspas não fechadas no CSV (arquivo truncado?)');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function detectSeparator(text) {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const semi = (first.match(/;/g) || []).length;
  const comma = (first.match(/,/g) || []).length;
  if (!semi && !comma) throw new CsvFormatError('cabeçalho sem separador ";" ou ",": não parece o CSV do Mercado');
  return semi >= comma ? ';' : ',';
}

function parseNumber(raw, sep) {
  const s = String(raw ?? '').trim();
  if (s === '') return null;
  const n = Number(sep === ';' ? s.replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
}

function parseDate(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(raw ?? '').trim());
  if (!m) return null;
  // Hora "ingênua" do jogo: guardada como UTC só para ter ordem estável e independente do fuso desta máquina.
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

/**
 * Lê o CSV exportado da Tabela de preços.
 * Retorna { locale, separator, columns, hasPokemon, trades, skipped }.
 * Cada trade: { at, type, item, itemId, itemKnown, qty, currency, total, unit, seller, buyer, auction, bannedSeller, pokemon? }
 */
export function parseMarketCsv(input) {
  let text = String(input ?? '');
  if (text.startsWith(BOM)) text = text.slice(1);
  if (!text.trim()) throw new CsvFormatError('arquivo vazio');
  const sep = detectSeparator(text);
  const table = splitCsv(text, sep);
  const header = table[0];
  const locale = HEADER_FIRST[strip(header[0])];
  if (!locale) throw new CsvFormatError(`primeira coluna "${header[0]}" não é Data/Date/Fecha: não parece a Tabela de preços`);
  if (header.length === 7) throw new CsvFormatError('CSV de depósitos/saques de Gemas (7 colunas): não contém preços de mercado. Exporte a aba Tudo, Itens ou Pokémon.');
  if (header.length !== 9 && header.length !== 15) throw new CsvFormatError(`esperava 9 ou 15 colunas, encontrei ${header.length}`);
  const hasPokemon = header.length === 15;

  const trades = [];
  const skipped = [];
  for (let i = 1; i < table.length; i++) {
    const r = table[i];
    const line = i + 1;
    if (r.length !== header.length) { skipped.push({ line, reason: `${r.length} colunas (esperado ${header.length})` }); continue; }
    const at = parseDate(r[0]);
    const type = TYPE_MAP[strip(r[1])];
    const currency = CURRENCY_MAP[strip(r[4])];
    const qty = parseNumber(r[3], sep);
    const total = parseNumber(r[5], sep);
    if (at == null) { skipped.push({ line, reason: 'data inválida' }); continue; }
    if (!type) { skipped.push({ line, reason: `tipo desconhecido "${r[1]}"` }); continue; }
    if (!currency) { skipped.push({ line, reason: `moeda desconhecida "${r[4]}"` }); continue; }
    if (!(qty > 0) || !(total > 0)) { skipped.push({ line, reason: 'quantidade ou valor inválido' }); continue; }
    const rawItem = r[2];
    const auction = BANNED_AUCTION.test(rawItem);
    const item = rawItem.replace(BANNED_AUCTION, '').trim();
    const id = type === 'item' ? itemIdentity(item) : { id: type, label: item, known: false };
    const t = {
      at, type, item, itemId: id.id, itemKnown: id.known, qty, currency, total,
      unit: total / qty, seller: r[7], buyer: r[8], auction,
      bannedSeller: BANNED_ACCOUNT.has(strip(r[7])),
    };
    if (hasPokemon && type === 'pokemon') {
      t.pokemon = {
        level: parseNumber(r[9], sep), shiny: YES.has(strip(r[10])), score: parseNumber(r[11], sep),
        iv: parseNumber(r[12], sep), power: parseNumber(r[13], sep), quality: parseNumber(r[14], sep),
      };
    }
    trades.push(t);
  }
  return { locale, separator: sep, columns: header.length, hasPokemon, trades, skipped };
}
