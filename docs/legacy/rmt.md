# rmt.js - Radar RMT (Ouro <-> Gema) e Trading

Lógica pura (`PK_RMT`, `rmt.js`, 1106 linhas). Lia o book ao vivo do Mercado da Comunidade pelo DOM e devolvia
rotas, rankings e instruções. A parte reaproveitada na v2.0 está em `market/radar.mjs`, `market/fees.mjs` e `market/items.mjs`.

## Constantes
| Nome | Valor | Significado |
|---|---|---|
| `LIQUID_ITEMS` (rmt.js:5) | 8 itens | Fragmentos de Bicicleta, Chave, Shiny, Z-Move, MEGA, MEGA Shiny, AoE TM Piece e Bronze Boss Token, cada um com `minSanityCoins`, `defaultLot` (Boss Token = 10), `undercut` (1) e `aliases` PT/EN |
| comissão | 15% | sobre o total do lote, arredondada para cima (`Math.ceil`), em Coins e em Gemas (itens) |
| preço mínimo | 2 | preço unitário abaixo disso é "troll" |

## Funções e fórmulas
- `matchLiquidItem(name)` (rmt.js:18): normaliza (sem acento, minúsculas) e procura nos `aliases`. Pedras/Stones ficam fora (só transferência P2P, sem demanda orgânica em Gemas).
- `netItemGems(unit, lot)` / `netItemCoins(unit, lot)` (rmt.js:65/75): `gross = unit*lot`; `fee = ceil(gross*0.15)`; `net = gross - fee`; `netPerUnit = net/lot`; `effPct = fee/gross*100`. Com lote 1 e preço baixo a taxa efetiva passa de 15% (por isso o Boss Token usa lote de 10).
- `pickBestFreeOffer(offers, minSanity)` (rmt.js:86): descarta ofertas `Retido` (anúncio preso por 2 min) e preços abaixo do mínimo; ordena por preço; devolve melhor preço, unidades no melhor preço, total livre e até 20 degraus. **Só existe com book ao vivo**: sem equivalente offline.
- `planBuyFromLevels(levels, budget, maxUnitPrice)` (rmt.js:138): percorre os degraus do book até `maxUnitPrice` (padrão: melhor preço +5%; o painel usava até +4%) comprando `min(qtd do degrau, floor(saldo/preço))`. Também depende do book.
- `evaluateItemRoute` (rmt.js:171), para cada item:
  - `buyCoins` = menor preço livre em Coins; `askGems` = menor preço livre em Gemas.
  - **Ouro -> Gema:** `sellGems = max(2, askGems - undercut)`; `netGemsUnit = netItemGems(sellGems, lot).netPerUnit`; `coinsPerGem = buyCoins / netGemsUnit` (menor é melhor); `coinsFor1000Gems = coinsPerGem*1000`.
  - **Gema -> Ouro:** compra em Gemas por `askGems`, anuncia em Coins a `sellCoins = max(2, buyCoins - 1)`; `netCoinsPerGem = netItemCoins(sellCoins,1).netPerUnit / askGems` (maior é melhor).
  - avisos: preço Coins abaixo de `minSanityCoins`, troll ignorado, book raso (<15 unidades livres e <5 no melhor preço), venda >20% acima da média 7d, taxa efetiva >=24% para 1 unidade em lote.
- `rankRoutes` (rmt.js:294): ordena por `coinsPerGem` crescente. `rankReverseRoutes` (rmt.js:302): por `netCoinsPerGem` decrescente.
- `buildActionPlan` (rmt.js:389), veredito com o saldo de Coins:
  1. melhor rota absoluta cabe no ouro -> `BUY_NOW`;
  2. cabe outra rota que fica no máximo 8% atrás do topo -> `BUY_NOW`; mais que isso -> `SAVE_OR_BUY` ("melhor juntar", mostra quanto falta);
  3. nenhuma rota cabe -> `SAVE_ONLY`.
  Meta próxima = rota mais barata cujo `coinsPerGem` esteja até 10% do topo.
- `buildGemToGoldActionPlan` (rmt.js:533): espelho para Gemas.
- `buildTradingPlan` (rmt.js:689): **arbitragem cruzada** para A != B: `roi% = (netCoinsPerGem_B / coinsPerGem_A - 1)*100` (A converte Ouro em Gema, B converte de volta); **flip na mesma moeda**: nível 1 do book muito abaixo do nível 2. Veredito `VALE TRADING`, `VALE FLIP`, `TRADING COM RISCO` ou `NÃO VALE TRADING AGORA`, comparando o preço de revenda com média 7d e volume 7d.
- `parseCompactNum` (rmt.js:28) e `parseAvg7d` (rmt.js:48): interpretavam textos da UI ("1,5M", "média 7d ... un"). Não são necessários no CSV (valores numéricos).

## O que dependia do DOM / o que é reaproveitável
- DOM (descartado na v2.0): books de Coins e Gemas, `.cmp-media` (média e volume 7d), saldos `#tr-gold` e `#tr-gemas`.
- Reaproveitado: comissão, lote, `coinsPerGem` nos dois sentidos, ranking, arbitragem cruzada e veredito por saldo (agora com **preços realizados** do CSV: mediana ponderada por quantidade na janela, em vez do menor preço do book).
- Não reaproveitável offline: filtro de `Retido`, degraus do book, undercut sobre o menor anúncio, flip na mesma moeda (precisa dos níveis 1 e 2 do book).
