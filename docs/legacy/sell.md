# sell.js - Analisador de Venda de Inventário (Gold vs Gema)

## 1. Propósito

Módulo puro (`const PK_SELL = (() => {...})()`, export CommonJS no fim) que, dado o
mercado (RMT) do pokeidle.io, decide **por quanto e em qual moeda** vender um item
ou um Pokémon: Gold (Coins) ou Gemas. Calcula comissões oficiais, filtra ofertas
suspeitas, estima preço por comparáveis e compara as duas moedas usando a taxa de
câmbio Coins/Gema. Não acessa DOM nem rede; recebe dados já lidos e devolve objetos.

## 2. Constantes oficiais

| Nome | Valor | Significado |
|---|---|---|
| `TAXA_GOLD` | 0.15 | Comissão de 15% sobre o bruto em venda por Gold (itens e Pokémon) |
| `TAXA_ITEM_GEM` | 0.15 | Comissão de 15% para itens em Gemas (na prática usa 1500/10000 em `gemFeeTotal`) |
| `MIN_PRICE_GOLD` | 2 | Preço unitário mínimo em Gold |
| `MIN_PRICE_GEM` | 2 | Preço unitário mínimo em Gemas |
| `TIE_BAND_PCT` | 3 | Diferença <= 3% entre as moedas conta como empate técnico |
| `POKEMON_GEM_BRACKETS` | `[{upTo:500,bp:1300},{upTo:5000,bp:1000},{upTo:Infinity,bp:750}]` | Faixas progressivas (em basis points) da comissão em Gemas para Pokémon (13% ate 500, 10% de 500 a 5000, 7,5% acima) |
| `DAY_MS` | 86400000 | Milissegundos por dia |
| `HIST_WINDOW_DAYS` | 30 | Janela da tabela de preços do jogo |
| `DEFAULT_HORIZON_DAYS` | 14 | Prazo máximo aceitável de espera por venda de Pokémon |
| `MIN_PROVEN_SHARE` | 0.15 | Fração mínima (ponderada) das vendas comparáveis que precisa ter alcançado o preço recomendado |
| `RECENCY_HALF_LIFE_DAYS` | 14 | Meia-vida do peso de recência das vendas |

Constantes locais relevantes (não exportadas): ridge `LAMBDA = 1.5`, `K = 3` na
regressão; limites de slope `bN<=1.0`, `bL<=0.8`, `bP<=0.5`; fator de ajuste
limitado a [0.5, 2]; multiplicadores de outlier de vendas de item (1.85 para
qty=1, 2.5 para lotes, mínimo 0.15 da referência); outlier de Pokémon
[0.25x, 3.5x] da mediana.

## 3. Funções públicas e lógica

### 3.1 Comissões

- `netGold(unitPrice, qty=1)` -> `{gross, fee, net, netPerUnit, effPct}`.
  `gross = p*q`; `fee = min(gross, ceil(gross*0.15))`; `net = max(0, gross-fee)`;
  `netPerUnit = net/q`; `effPct = fee/gross*100`. Qty e preço são `floor`ados e
  forçados a >=1 / >=0.
- `gemFeeTotal(total, kind='item')` -> inteiro.
  - Item: `min(t, ceil(t*1500/10000))` (15% com teto no próprio total).
  - Pokémon: soma progressiva por faixa. Para cada faixa, `ceil=min(t, upTo)`;
    `bp += (ceil - floor)*bp_faixa`; `floor=ceil`; no fim
    `min(t, ceil(bp/10000))`. Ex.: t=1000 -> (500*1300 + 500*1000)/10000 = 115.
- `netGems(unitPrice, qty=1, kind='item')`: igual a `netGold`, mas usa
  `gemFeeTotal`. Para Pokémon `qty` é sempre 1.

### 3.2 Elegibilidade de Pokémon

- `pokemonOnlyGems(pk)` -> `true` se `pk.shiny` (Shiny só vende em Gemas).
- `pokemonEligibility(pk)` -> `{eligible, reason}`. Ordem: shiny (elegível),
  potência 5 (elegível), lendário (elegível); caso contrário exige `level >= 50`
  e `nota >= 3.5`.

### 3.3 Parsers (texto -> número/objeto)

- `norm(s)`: remove acentos (NFD), minúsculas, colapsa espaços.
- `parseIntClean(raw)`: só dígitos; `null` para vazio/"-"/"—"/0.
- `parseCompactNum(raw)`: aceita "200.000.000", "6,5B", "32M" (K/M/B/T); aceita
  ponto de milhar e vírgula decimal.
- `parseDecimal(raw)`: decimal com vírgula ou ponto.
- `parseAvg7d(text)` -> `{avg7d, vol7d}`: extrai "média: N/un" e "· N un vendidas".
- `parseItemHistoryRow({itemText, valueText, isOrb})`: formato "N x Nome" +
  total; `unitPrice = round(total/qty)`; descarta se abaixo do mínimo da moeda.
- `cleanSpeciesName(raw)`: remove estrelas/"shiny" e badge "+N".
- `parsePokemonAttrs(text)` -> `{potency(P1-5), iv, quality(Q), nota(N), level, shiny, mega}`.
- `parsePokemonHistoryRow({...})`: espécie + nível + preço + atributos + `ts`.
- `parseHistDate(text)`: "dd/mm/aaaa, hh:mm" (troca dia/mês se só o 2o campo > 12).

### 3.4 Câmbio

- `extractExchangeRate({rmtRoutes, fallbackCoinsPerGem, fallbackLabel})`: ignora
  rotas de Pokémon, ordena por `coinsPerGem` crescente e usa a **menor**
  (melhor rota líquida). `source` = `radar-book` ou `radar-list`; senão
  `fallback`; senão `null`.
- `estimateRateFromItemList(rows[{coins,gems,name}])`: por linha (coins>0,
  gems>=2): `lot = gems<10 ? 10 : 1`; preço usado
  `max(2, gems - (gems>=5 ? 1 : 0))`; `netPerUnit = netGems(preço, lot,'item').netPerUnit`;
  `coinsPerGem = coins / netPerUnit`. Retorna a menor taxa (`source:'rmt-list'`).

### 3.5 Itens

- `summarizeProvenItemSales(sales, {avg7d, currency})`: referência
  `ref = avg7d` (se >= mínimo) senão mediana (se >=3 vendas) senão 0. Descarta
  venda com `unitPrice > ref*maxMult` (1.85 se qty=1, 2.5 caso contrário) ou
  `< max(minP, floor(ref*0.15))`. Devolve `validCount, totalUnits, maxProven,
  minProven, weightedAvg (ponderada por qty), medianPrice, discarded`.
- `analyzeItemBook(offers, {avg7d, currency})`: ignora ofertas próprias
  (`own`); separa `free` e `held` (ofertas retidas/reservadas); agrupa por nível de preço.
  Dois filtros de isca no topo:
  1. micro-iscas: pula nível com `qty<=3`, acumulado `<=5` un., e
     `price < 0.92*próximo`.
  2. dump: se `avg7d` conhecida e o menor nível `< 0.50*avg7d`, soma as
     unidades dos níveis `< 0.60*avg7d`; se `<=100` un., pula para o primeiro
     nível normal.
  Retorna `bestFree, bestFreeQty, totalFreeUnits, freeLevels (6), bestHeld, skippedBaitUnits`.
- `evaluateItemCurrency({currency, qty, offers, avg7d, vol7d, recentSales})`:
  1. `provenCeiling = max(avg7d||0, maxProven||0)`; sem teto e sem `bestFree`
     -> `available:false`, `confidence:'none'`.
  2. `undercut`: Gold = 1; Gemas = 1 só se `bestFree >= 5`, senão 0.
  3. `bookTarget = max(minP, bestFree - undercut)` (ou teto se não há book).
  4. Preço: sem livre -> teto; `bookTarget <= teto` -> `bookTarget`; senão teto.
     Sem histórico -> `bookTarget` e aviso.
  5. `unitPrice = max(minP, floor(unitPrice))`.
  6. `suspect` quando `unitPrice < floor(0.50*avg)` e as vendas recentes não
     confirmam queda (`maxProven < 0.65*avg`).
  7. Aviso de baixa liquidez (`vol==0` e nenhuma venda válida); em Gemas aviso se
     `effPct >= 22`.
  8. `confidence`: `high` (com histórico/média e com book livre), `medium` (sem
     book), `low` caso contrário.
  Retorna `currency, available(net>0), unitPrice, gross, fee, net, effPct, source, bestFree, avg7d, vol7d, maxProven, provenCount, confidence, suspect, warnings`.

### 3.6 Pokémon

- `scoreComparablePokemon(target, comp)` -> peso [0..1]:
  - 0 se espécie, shiny, mega ou "é P5" diferem.
  - `score=1`; se ambas as notas: `diff>1.8 -> 0`; `score *= max(0.2, 1 - diffN/2.2)`.
  - (P1-P4) `score *= max(0.35, 1 - diffP*0.22)`.
  - Nível: `ratio = min/max`; se algum >= 200: `ratio<0.45 -> 0`, `score *= max(0.35, ratio)`;
    senão `score *= max(0.6, 0.6 + 0.4*ratio)`.
  - Z-Move ou AoE divergentes (quando informados): `score *= 0.55` cada.
- `fitAttributeSlopes(points, target)`: regressão ridge ponderada de
  `log(preço)` contra `[nota - nota_alvo, ln(nível/nível_alvo), potência - potência_alvo]`
  (centrada na média ponderada, `A = X'WX + 1.5*I`, resolve 3x3 por eliminação
  gaussiana). Menos de 6 pontos ou pivô < 1e-9 -> slopes 0. Slopes travados em
  `[0, teto]` (atributo melhor nunca vale menos).
- `attributeFactor` (interno): `exp(bN*(notaAlvo-notaComp) + bL*ln(lvAlvo/lvComp) + bP*(pAlvo-pComp))`
  limitado a [0.5, 2].
- `evaluatePokemonCurrency({pokemon, currency, listings, sales, salesExhausted, horizonDays, now})`:
  1. Shiny em Gold -> bloqueado.
  2. Pesa anúncios (não próprios, não retidos) e vendas por `scoreComparablePokemon`,
     tira outliers (mediana, 0.25x a 3.5x; só com >=4 itens).
  3. Sem comparáveis estritos: relaxa para mesma espécie+shiny+mega+P5, peso 0.3,
     marca `relaxed` (confiança baixa).
  4. `bestFree` = menor anúncio; `saleAvg` = média ponderada das vendas;
     `floorRef` = média dos 5 menores anúncios.
  5. `undercut`: Gemas = 1 se `bestFree>=10`; Gold = 1, ou
     `max(1, min(1000, floor(bestFree*0.005)))` se `bestFree >= 1000`.
  6. `quickPrice`: com vendas e anúncios, `competitive = max(minP, bestFree-undercut)`;
     se `competitive <= round(1.15*saleAvg)` usa ela, senão `round(saleAvg)`.
     Só vendas -> `saleAvg`; só anúncios -> `bestFree - undercut`.
  7. Modelo de preço máximo (só com >=3 vendas e não relaxado = `strong`):
     peso de venda = `weight * max(0.25, 0.5^(idade_dias/14))`; anúncio =
     `weight*0.5`. Ajusta cada comparável com `attributeFactor`.
     `rate = vendas_comparáveis / spanDays` (span = 30 se `salesExhausted` ou sem
     datas; senão `min(30, max(1, dias desde a venda mais antiga))`).
     `daysAt(p) = (anúncios_ajustados_mais_baratos_que_p + 1) / (rate * shareAt(p))`,
     onde `shareAt(p)` = fração (por peso) das vendas ajustadas `>= p`.
     `provenCap` = 2o maior preço ajustado de venda. Candidatos `p <= provenCap`
     com `countAt(p) >= 2` e `shareAt(p) >= 0.15`; escolhe o maior com
     `daysAt(p) <= max(horizonDays, 3/rate)`. `maxPrice = max(quickPrice, hit)`.
     `marketPrice = max(quick, min(mediana ponderada ajustada, maxPrice))`.
  8. `tiers` = quick / market / max / provenCap (preço, líquido, dias).
  9. `timing`: mediana ajustada das vendas dos últimos 7d / mediana geral
     (>=4 vendas, >=2 recentes): ratio >=1.15 `SELL`, <=0.85 `WAIT`, senão `NORMAL`, ou `UNKNOWN`.
  10. `unitPrice = maxPrice` se `strong`, senão `quickPrice`.
  11. `confidence`: `high` (não relaxado e >=5 vendas), `medium` (>=2 vendas ou >=3 anúncios), `low`.
  Também avisa se o Nv do usuário é >1.5x e >=200 acima dos comparáveis, ou nota +0.4 acima.

### 3.7 Comparação e veredito

- `compareSaleOptions({kind, name, qty, goldEval, gemEval, exchangeRate, onlyGems})`:
  - `goldEquivGems = goldNet / cpg`; `gemEquivGold = round(gemNet * cpg)`;
    `impliedCoinsPerGem = goldNet / gemNet`.
  - `onlyGems` (shiny) -> gem se houver avaliação, senão `none`.
  - Só uma moeda disponível -> ela.
  - Uma moeda `suspect` e a outra não -> a não suspeita.
  - Ambas e com câmbio: `diffPct = (gemEquivGold - goldNet)/goldNet*100`.
    `|diff| <= 3` -> `tie` (desempate por `confRank*10 + min(9, provenCount||comparableSales)`,
    high=3, medium=2, low=1); `gemEquivGold > goldNet` -> gem; senão gold com
    `advPct = (goldNet - gemEquivGold)/gemEquivGold*100`.
  - Sem câmbio: `tie` e aviso para escanear o Radar RMT.
- `analyzeItemSale(...)` e `analyzePokemonSale(...)`: orquestram as duas
  avaliações e chamam `compareSaleOptions`.
- `formatCoins(n)` (B/M/K, pt-BR) e `formatGems(n)`.

## 4. Casos de borda e filtros

- Ofertas próprias (`own`) e retidas (`held`) nunca entram no preço de referência.
- Iscas: micro-iscas no topo e "parede de dump" (< 50% da média 7d).
- Outliers de vendas de itens (1.85x/2.5x e < 15% da referência) e de Pokémon (0.25x-3.5x da mediana).
- Em Gemas, preço <= 4 não sofre undercut (cairia 25-50%); lote pequeno em Gemas
  pode ter taxa efetiva >= 22% por causa do `ceil` (aviso).
- Empate técnico: faixa de 3%.
- Shiny só em Gemas; P5 e Shiny/Mega são mercados separados; nível >=200 não se mistura com Nv baixo.
- Poucos pontos (<6) ou <3 vendas comparáveis: sem ajuste de atributos, preço conservador.
- Datas ambíguas dd/mm vs mm/dd tratadas em `parseHistDate`.

## 5. Dependência do DOM vs lógica pura

Lido da página (em `content.js`, aba RMT/Mercado, Time e "Meus Pokémon"):
cartões de Pokémon do time (nome, nível, selos P/IV/Q/N), linhas do inventário
(quantidade `<b>`, nome), livro de ofertas por moeda (`.cmi-linha`, `.cmi-nome b`, preço e
quantidade, flags própria/retida), texto de média 7d e volume, tabela de preços
(histórico de itens e de Pokémon, com data) e rotas do Radar RMT
(`rmtState.last.routes`) para o câmbio. Veja `content.js:2237-3040`.

Tudo em `sell.js` é lógica pura reaproveitável offline: basta fornecer arrays de
ofertas/vendas e um objeto `pokemon` (`species, level, potency, nota, shiny, mega,
legendary, hasZMove, hasAoe`). Único efeito colateral possível: `Date.now()` como
default de `now` e `toLocaleString('pt-BR')` nas mensagens.

## 6. Referências arquivo:linha

- Constantes: `sell.js:5-16`, `sell.js:535-539`
- `norm`/parsers numéricos: `sell.js:17-61`; `median`: `sell.js:63`
- `netGold`: `sell.js:71`; `gemFeeTotal`: `sell.js:81`; `netGems`: `sell.js:98`
- `pokemonEligibility`: `sell.js:113`
- `parseAvg7d`: `sell.js:126`; `parseItemHistoryRow`: `sell.js:140`;
  `parsePokemonAttrs`: `sell.js:170`; `parsePokemonHistoryRow`: `sell.js:192`
- `extractExchangeRate`: `sell.js:224`; `estimateRateFromItemList`: `sell.js:248`
- `summarizeProvenItemSales`: `sell.js:269`; `analyzeItemBook`: `sell.js:313`;
  `evaluateItemCurrency`: `sell.js:372`
- `scoreComparablePokemon`: `sell.js:483`; `parseHistDate`: `sell.js:542`;
  `fitAttributeSlopes`: `sell.js:568`; `attributeFactor`: `sell.js:624`;
  `filterOutliers`: `sell.js:636`
- `evaluatePokemonCurrency`: `sell.js:658`
- `compareSaleOptions`: `sell.js:926`; `analyzeItemSale`: `sell.js:1034`;
  `analyzePokemonSale`: `sell.js:1070`
- Exports: `sell.js:1127`
