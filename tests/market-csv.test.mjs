import test from 'node:test';
import assert from 'node:assert/strict';
import { CsvFormatError, parseMarketCsv, splitCsv } from '../market/csv.mjs';
import { exportPriceTableCsv } from './fixtures/exporter.mjs';

const T0 = Date.UTC(2026, 11, 20, 10, 5);
const linhas = [
  [T0, 'item', 'Fragmento de Chave', 1, 'gold', 150000000, 'Ash', 'Misty'],
  [T0 + 60e3, 'item', 'Fragmento de Chave', 2, 'orb', 1901, 'Brock; "Rocket"', 'Gary'],
  [T0 + 120e3, 'item', 'Boss Token', 10, 'orb', 245, 'Conta', 'X', null, true],
];

for (const lang of ['pt', 'en', 'es']) {
  test(`parse ${lang}: 9 colunas, BOM, separador e decimais`, () => {
    const p = parseMarketCsv(exportPriceTableCsv({ lang, linhas }));
    assert.equal(p.locale, lang);
    assert.equal(p.columns, 9);
    assert.equal(p.separator, lang === 'en' ? ',' : ';');
    assert.equal(p.trades.length, 3);
    assert.equal(p.skipped.length, 0);
    const [a, b, c] = p.trades;
    assert.equal(a.currency, 'coins');
    assert.equal(a.unit, 150000000);
    assert.equal(a.at, T0);
    assert.equal(b.currency, 'gems');
    assert.equal(b.qty, 2);
    assert.equal(b.unit, 950.5); // 1901 / 2 (o CSV traz 950,5 com vírgula em pt/es)
    assert.equal(b.seller, 'Brock; "Rocket"'); // separador e aspas dentro da célula
    assert.equal(c.auction, true);
    assert.equal(c.bannedSeller, true);
    assert.equal(c.item, 'Boss Token');
  });
}

test('sem BOM também funciona e CRLF é aceito', () => {
  const csv = exportPriceTableCsv({ lang: 'pt', linhas, bom: false }).replace(/\n/g, '\r\n');
  assert.equal(parseMarketCsv(csv).trades.length, 3);
});

test('15 colunas (Tudo/Pokémon) lê nível, shiny, nota, IV, potência e qualidade', () => {
  const csv = exportPriceTableCsv({
    lang: 'pt', tipo: 'todos',
    linhas: [
      [T0, 'pokemon', 'Charizard', 1, 'orb', 5000, 'A', 'B', [85, true, 1.234, 120, 3, 1.15]],
      [T0, 'item', 'Fragmento de Chave', 1, 'gold', 150000000, 'A', 'B'],
    ],
  });
  const p = parseMarketCsv(csv);
  assert.equal(p.columns, 15);
  assert.equal(p.hasPokemon, true);
  assert.deepEqual(p.trades[0].pokemon, { level: 85, shiny: true, score: 1.234, iv: 120, power: 3, quality: 1.15 });
  assert.equal(p.trades[1].pokemon, undefined);
  assert.equal(p.trades[1].itemKnown, true);
});

test('CSV de depósitos/saques (7 colunas) é recusado com mensagem clara', () => {
  const csv = exportPriceTableCsv({ lang: 'pt', tipo: 'saque', linhas: [[T0, 'saque', 100, 5, 'BSC', 'Ash', 'confirmado']] });
  assert.throws(() => parseMarketCsv(csv), (e) => e instanceof CsvFormatError && /7 colunas/.test(e.message));
});

test('arquivos que não são o CSV do jogo são recusados', () => {
  assert.throws(() => parseMarketCsv(''), CsvFormatError);
  assert.throws(() => parseMarketCsv('nome;idade\nana;3\n'), /Data\/Date\/Fecha/);
  assert.throws(() => parseMarketCsv('abc'), CsvFormatError);
  assert.throws(() => parseMarketCsv('Data;Tipo;Item\n1;2;3\n'), /9 ou 15 colunas/);
  assert.throws(() => parseMarketCsv('Data;Tipo;Item;Quantidade;Moeda;Valor total;Valor unitário;Vendedor;Comprador\n2026-01-01 10:00;Item;"x'), /aspas/);
});

test('linhas ruins são puladas e contadas, não derrubam o arquivo', () => {
  const csv = exportPriceTableCsv({ lang: 'pt', linhas }).trimEnd()
    + '\ndata-ruim;Item;X;1;Coins;10;10;a;b\n2026-12-20 10:00;Item;X;0;Coins;10;10;a;b\n2026-12-20 10:00;Item;X;1;Euro;10;10;a;b\ncurta;1\n';
  const p = parseMarketCsv(csv);
  assert.equal(p.trades.length, 3);
  assert.equal(p.skipped.length, 4);
  assert.match(p.skipped.map((s) => s.reason).join('|'), /data inválida.*quantidade.*moeda desconhecida.*colunas/);
});

test('célula com quebra de linha entre aspas', () => {
  assert.deepEqual(splitCsv('a;"b\nc";d\ne;f;g\n', ';'), [['a', 'b\nc', 'd'], ['e', 'f', 'g']]);
});
