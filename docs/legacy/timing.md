# timing.js - Quando agir: preço bom ou esperar?

Lógica pura (`PK_TIMING`, `timing.js`, 278 linhas). Portado em `market/timing.mjs`.

## Constantes
| Nome | Valor (legado) | v2.0 |
|---|---|---|
| `MAX_SAMPLES` | 500 por item | histórico em JSON, 90 dias |
| `MAX_AGE_MS` | 30 dias | `MAX_AGE_DAYS = 90` |
| `MIN_GAP_MS` | 15 min (snapshots mais próximos substituem o anterior) | não se aplica (os dados são negócios, não scans) |
| `HIST_MIN_N` / `HIST_MIN_SPAN_H` | 8 leituras / 12 h | 7 dias com leitura / 7 dias de cobertura |
| `NOW_PCT` / `WAIT_PCT` | +2% / -5% | iguais |
| `BLOCK_H` | 6 h (4 blocos do dia) | igual |

## Fórmulas
- Métrica: Ouro->Gema usa `coinsPerGem`; Gema->Ouro usa `netCoinsPerGem`.
- `good(v)` em log, "maior = melhor": `-ln(coinsPerGem)` para Ouro->Gema, `ln(netCoinsPerGem)` para Gema->Ouro. `pct(d) = (e^d - 1)*100`.
- `fairMetric` (timing.js:28): valor "justo" a partir da média 7d do jogo: `m * (coinsAvg7d/buyCoins) * (gemRef/gemsAvg7d)`. Offline, o equivalente é a taxa dos 7 dias anteriores à janela recente.
- `judge` (timing.js:187): `fairPct = pct(gc - fairGood)`; se o histórico é confiável, `histPct = pct(gc - mediana(histGoods))`, `percentile = % do histórico <= gc`, `medianUpsidePct = max(0, pct(mediana - gc))`. `score = média(fairPct, histPct)`.
  - veredito base: `NOW` se score >= +2%; `WAIT` se score <= -5%; senão `NEUTRAL`.
  - com histórico confiável: percentil >= 80 e score > -5% vira `NOW`; percentil <= 20 e score < +2% vira `WAIT`.
  - sem nenhuma referência: `UNKNOWN`.
- Melhor janela do dia (timing.js:66, `assessRoute`): agrupa o histórico em 4 blocos de 6 h, exige >= 3 amostras por bloco e >= 24 h de cobertura, compara o bloco atual com o melhor; só sugere se o ganho for >= 3%. Offline não existe "bloco atual", então a v2.0 sugere o melhor bloco contra a mediana dos blocos.
- `assessTrade` / `annotateTrading` (timing.js:219/251): aplicam o mesmo veredito às duas pernas de uma operação de trading.

## DOM x lógica pura
O legado gravava um snapshot por scan (`recordSnapshot`) em `localStorage`. A v2.0 não precisa disso: a série vem direto dos negócios do CSV e o histórico cresce a cada `import`.
