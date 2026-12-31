# stones.js - Venda de Pedras de evolução no RMT (Coins)

## 1. Propósito

Módulo puro (`const PK_STONES`) que decide, para cada tipo de pedra de evolução do
inventário, **se vale vender e por qual preço unitário em Coins** no Mercado da
Comunidade (RMT). Combina o book de ofertas atual, a média/volume de 7 dias e as
vendas recentes comprovadas, protege contra dumps/iscas e calcula o líquido após a
comissão de 15%. É a versão simplificada (só Coins, só pedras) da lógica de itens
de `sell.js`.

## 2. Constantes oficiais

| Nome | Valor | Significado |
|---|---|---|
| `COMMISSION_RATE` | 0.15 | Comissão do RMT em Coins (15% do bruto, arredondada para cima) |
| `MIN_PRICE` | 2 | Preço unitário mínimo aceito (Coins) |
| `KNOWN_STONES` | 17 pedras (tabela abaixo) | Catálogo estático confirmado no DOM (RMT -> Itens -> Pedras, `data-cat="stone"`) |
| `KNOWN_STONE_IDS` | Set dos ids acima | Atalho de reconhecimento por id |

Pedras conhecidas (id : nome): 2 Ancient Stone, 23 Cocoon Stone, 31 Darkness
Stone, 40 Earth Stone, 45 Enigma Stone, 49 Feather Stone, 53 Fire Stone,
66 Heart Stone, 71 Ice Stone, 76 Leaf Stone, 87 Metal Stone, 106 Punch Stone,
109 Rock Stone, 133 Thunder Stone, 139 Venom Stone, 142 Water Stone, 209 Sun Stone.

Limiares embutidos no código (não exportados): micro-isca = nível com `qty<=3`,
acumulado `<=5` un. e `preço < 0.92 * próximo nível`; parede de dump = preço
`< 0.50*avg7d` com unidades dos níveis `< 0.60*avg7d` somando `<=100`; filtro de
vendas: `> 1.85*ref` (qty=1) ou `> 2.5*ref` (lote) e `< max(2, floor(0.15*ref))`;
proteção anti-dump: preço final `< floor(0.50*avg7d)`; confirmação de crash:
`maxProven < 0.65*avg7d`.

## 3. Funções públicas

- `norm(s)`: minúsculas, sem acentos, espaços colapsados.
- `parseIntClean(raw)` -> `number|null`: mantém só dígitos; `null` se vazio, "-",
  "—" ou 0.
- `isStoneItem({id, name, hasTypeChip, stoneIds})` -> boolean. Ordem:
  1. nome contendo `frag|fragmento|fragment` -> false;
  2. se `stoneIds` (catálogo dinâmico lido da aba Pedras) não-vazio: id presente
     -> true; id presente mas sem chip de tipo -> false;
  3. id em `KNOWN_STONE_IDS` -> true; nome em `KNOWN_STONE_NAMES` -> true;
  4. chip de tipo + nome com "stone|pedra" -> true; senão false.
- `parseAvg7d(text)` -> `{avg7d, vol7d}`: do texto "Preço médio vendido nos
  últimos 7 dias: 107.786 /un. · 197.716 un. vendidas" extrai média por unidade e
  volume; `null` quando não casa.
- `parseHistoryRow({itemText, valueText, isOrb})` -> `{name, normName, qty,
  totalCoins, unitPrice} | null`. Entrada "219× Leaf Stone" + "16.994.400".
  `unitPrice = round(totalCoins/qty)`. Retorna `null` se `isOrb` (venda em Gemas),
  se não casa "N× nome", se qty/total inválidos ou `unitPrice < 2`.
- `summarizeProvenSales(sales, {avg7d})` -> `{validCount, totalUnits, maxProven,
  minProven, weightedAvg, discarded}`:
  1. mantém vendas com `unitPrice >= 2` e `qty > 0`;
  2. referência `ref = avg7d` (se > 0) senão mediana dos preços (se >= 3 vendas)
     senão 0 (sem filtro);
  3. se `ref > 0` descarta `unitPrice > ref*maxMult` (maxMult 1.85 se qty=1, 2.5
     caso contrário) ou `unitPrice < max(2, floor(ref*0.15))`;
  4. sobre as válidas: max, min, `totalUnits = soma(qty)`,
     `weightedAvg = round(soma(preço*qty)/totalUnits)`.
  Isso elimina, por exemplo, uma transferência P2P de 1 pedra por milhões.
- `analyzeFreeBook(offers, {avg7d})` -> `{bestFree, bestFreeQty, totalFreeUnits,
  freeLevels (até 8), bestHeld, heldBelowUnits, skippedBaitLevels, skippedBaitUnits}`:
  1. ignora ofertas com `price<2` ou `own` (do próprio jogador);
  2. separa `free` e `held` (retidas), ordena por preço crescente;
  3. agrupa `free` em níveis de preço exato somando qty;
  4. pula micro-iscas do topo (regra de limiares acima);
  5. se `avg7d` conhecida e o primeiro nível `< 0.50*avg7d`, soma unidades dos
     níveis consecutivos `< 0.60*avg7d`; se houver um nível normal depois e a soma
     `<= 100`, pula toda a parede;
  6. `bestFree` = preço do primeiro nível restante; `totalFreeUnits` = soma dos
     níveis restantes; `heldBelowUnits` = unidades retidas com preço `< bestFree`
     (ou todas se não há livre).
- `netCoins(unitPrice, qty)` -> `{gross, fee, net}`:
  `gross = floor(p)*floor(q)`; `fee = ceil(gross*0.15)`; `net = max(0, gross-fee)`;
  tudo 0 se `gross<=0`.
- `chooseStonePrice({id, name, qty, offers, avg7d, vol7d, recentSales})` ->
  plano do item com `action` (`'sell'|'skip'`), `reason`, `price`, `gross`, `fee`,
  `net`, `source`, `provenCeiling` e os campos de mercado (`avg7d, vol7d, bestFree,
  bestFreeQty, totalFreeUnits, bestHeld, heldBelowUnits, maxProvenRecent,
  provenSalesCount, provenUnits`). Passos:
  1. `avg = round(avg7d)` se `>= 2`, senão `null`;
  2. `book = analyzeFreeBook`, `proven = summarizeProvenSales`;
  3. `qty <= 0` -> skip "sem estoque";
  4. `provenCeiling = max(avg||0, proven.maxProven||0) || null`;
     sem teto e sem `bestFree` -> skip "sem dados de mercado";
  5. `bookTarget = max(2, bestFree - 1)` (undercut fixo de 1 Coin) ou, sem
     livre, o próprio teto;
  6. escolha do preço:
     - com teto e sem livre: `price = provenCeiling`;
     - com teto e `bookTarget <= provenCeiling`: `price = bookTarget`
       ("1 abaixo do menor livre");
     - com teto e `bookTarget > provenCeiling`: `price = provenCeiling` (não pede
       mais do que já foi comprovado vendido);
     - sem teto (só book): `price = bookTarget` ("sem hist.");
  7. `price = max(2, floor(price))`;
  8. proteção anti-dump: se `avg != null` e `price < floor(0.50*avg)` e as vendas
     recentes NÃO confirmam crash (`maxProven < 0.65*avg` com `validCount>0`),
     devolve skip com `source: 'proteção anti-dump'` e `reason` informando
     "book livre muito abaixo da média 7d";
  9. senão `action:'sell'` com `netCoins(price, qty)`.
- `summarizePlan(items)` -> `{totalTypes, sellTypes, skipTypes, totalUnits,
  totalGross, totalFee, totalNet}` somando apenas itens `action==='sell'`.
- `formatCoins(n)`: `>=1e9` "B", `>=1e6` "M", `>=1e4` "K" (1 casa), senão inteiro
  em pt-BR; `0` para não positivo/NaN.

## 4. Casos de borda e filtros

- Fragmentos de pedra nunca são pedras (`frag|fragmento|fragment`).
- Vendas em Gemas (`isOrb`) são ignoradas no histórico.
- Outliers de venda (muito acima/abaixo da referência) são descartados e
  contados em `discarded`; se tudo é descartado, `maxProven = null` e o preço cai
  na média 7d ou no book.
- Ofertas próprias e ofertas retidas (`held`) não definem `bestFree`; retidas só
  alimentam `bestHeld`/`heldBelowUnits` para diagnóstico.
- Micro-iscas (até 5 un. a menos de 92% do próximo nível) e paredes de dump
  (<50% da média, até 100 un.) são puladas.
- Sem média 7d e menos de 3 vendas: nenhum filtro de outlier de vendas (`ref=0`).
- Undercut é fixo (1 Coin) e o preço nunca excede o teto comprovado
  (`max(avg7d, maiorVendaValida)`).
- Preço final e unitário sempre `>= 2`.
- Não há teto por volume/liquidez: `vol7d` é só informativo.

## 5. DOM vs lógica pura

Lido da página em `content.js` (funções `parseStoneBook`, leitura do histórico e
do inventário, aprox. `content.js:1712-2110`):
- Texto de `.cmp-media` (média e volume 7d).
- Linhas do book `.cmv-linha`: `.cmv-qtd`, `.cmv-preco .cm-preco`, `.cmv-quem`;
  flags `held` (`.cm-retido`, `[data-retido-ate]` ou botão com "retid/held") e
  `own` (linha sem botão comprar `.cmv-comprar` nem DM `.cmv-dm`).
- Histórico global: `.cm-folha`, `.cm-hist-linha`, `.cm-hist-item`,
  `.cm-hist-valor`, marcador de Gemas `.cm-preco.orb`; paginado até `maxPages`.
- Inventário de pedras: `button.cm-slot[data-id]`, `.cm-slot-nome`, `<b>`
  (quantidade), `.cm-chip.tipo` (chip de tipo).
- Ações (abrir folha, preencher quantidade/preço, listar) também são DOM e não
  fazem parte do módulo.

Todo o módulo é lógica pura: recebe `offers`, `recentSales`, `avg7d`, `vol7d`,
`qty` e devolve a decisão; reaproveitável offline sem alterações.

## 6. Referências arquivo:linha

- Constantes e `KNOWN_STONES`: `stones.js:4-27`
- `norm`: `stones.js:29`; `parseIntClean`: `stones.js:32`
- `isStoneItem`: `stones.js:42`
- `parseAvg7d`: `stones.js:59`
- `parseHistoryRow`: `stones.js:73`
- `median`: `stones.js:93`
- `summarizeProvenSales`: `stones.js:101`
- `analyzeFreeBook`: `stones.js:144`
- `netCoins`: `stones.js:217`
- `chooseStonePrice`: `stones.js:227`
- `formatCoins`: `stones.js:322`; `summarizePlan`: `stones.js:330`
- Exports: `stones.js:349`
- Uso no DOM: `content.js:1712`, `content.js:1757`, `content.js:1838`, `content.js:1884`, `content.js:2066`
