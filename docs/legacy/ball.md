# ball.js - Analisador Otimizado de Pokébola

## 1. Propósito

Módulo puro (`const PK_BALL`) que, para a hunt atual, calcula o **valor esperado
(EV) de cada captura** (NPC, Pokémon "Forte" N>=3,5, P5 e Shiny) e, a partir do
ritmo de abates/hora, recomenda a melhor Pokébola em três focos: `balanced`,
`money` (máx. lucro/h) e `rare` (máx. chance de raro/shiny). Também monta a
configuração de reposição de bolas e traz as fórmulas oficiais de XP/ouro por
abate usadas para estimar kills/h.

## 2. Constantes oficiais

| Nome | Valor | Significado |
|---|---|---|
| `QUALITY_BANDS` | 0.8-0.9 (0.05); 0.9-1.0 (0.05); 1.0-1.1 (0.3403846); 1.1-1.2 (0.20); 1.2-1.3 (0.10); 1.3-1.4 (0.10); 1.4-1.5 (0.10); 1.5-1.6 (0.05); 1.7-1.8 (0.0067308); 1.8-1.8 (0.0028846) | Bandas oficiais de qualidade na captura (min, max, probabilidade) |
| `AVG_QUALITY` | ~1.17687501 (calculado: soma prob*(min+max)/2) | Qualidade média |
| `POTENCY_TIERS` | P1 prob 0.745 mult 1.00; P2 0.200 / 1.05; P3 0.050 / 1.10; P4 0.005 / 1.25; P5 0.00005 / 2.00 | Probabilidade e multiplicador de Potência |
| `P5_PROB` | 0.00005 | 1 em 20.000 |
| `NIVEL_ANCORA` | 150 | Nível âncora da fórmula de XP |
| `XP_ANCORA` | 0.6 * 150^2 = 13500 | XP por abate no nível âncora |
| `OURO_KILL_NIVEL_1` | 36 | Ouro base por abate no nível 1 |
| `OURO_KILL_ANCORA_NIVEL` | 5000 | Nível da âncora de ouro |
| `OURO_KILL_ANCORA` | 6000 | Ouro por abate na âncora |
| `EXPOENTE_OURO_KILL` | ln(6000/36)/ln(5000) ~ 0.600667 | Expoente da curva de ouro |
| `NIVEL_TETO_OURO` | 25000 | Nível a partir do qual o ouro base satura |
| `TETO_OURO_KILL` | round(36 * 25000^expoente) = 15776 | Ouro base máximo por abate |
| `FRACAO_BONUS_LOOT` | 0.15 | Fração de bônus de loot sobre o ouro base |
| `EXPOENTE_RENDA` | 0.30 | Expoente do crescimento de ouro acima do teto |
| `NIVEL_TETO_VENDA_POKEMON` | 100 | Nível máximo considerado na venda NPC |
| `CAPTURE_CAP` | 0.10 | Teto de captura comum com boost |
| `RMT_MIN_LEVEL` | 50 | Nível mínimo para listar no RMT |
| `RMT_MIN_NOTA` | 3.5 | Nota mínima ("Forte") para listar no RMT |
| `RMT_PENSION_COINS` | 100000 | Custo/pensão descontado do valor RMT |
| `DEFAULT_BALL_PRICES` | poke 5, great 20, super 50, ultra 130 (chaves minúsculas) | Preço fallback quando a Pokedex omite |
| `DEFAULT_ALLOWED_BALLS` | Poke/Great/Super/Ultra Ball | Bolas válidas para reposição |
| `DEFAULT_RESTOCK_MIN` / `_BUY` | 10 / 100 | Mínimo e quantidade de reposição |
| `STAT_EXPO` | [0.95, 0.8, 0.8, 0.8, 0.8, 0.95] | Expoente da qualidade por stat |
| `REF_BASES` | [80,80,80,80,80,80] | Stats-base de referência quando faltam dados |

## 3. Funções públicas

### Fórmulas de hunt
- `xpPerKillForLevel(level)`: `n = max(1, level)`.
  `n <= 150`: `floor(6*n^2/10) + 8`; senão `round(13500 * (n/150)^1.25)`.
- `goldKillBaseForLevel(level)`:
  `min(15776, max(1, round(36 * n^0.600667)))`.
- `goldPerKillForLevel(level, bonusLootPct=0)`:
  `raw = n<=25000 ? base(n) : 15776 * (n/25000)^0.30`;
  `target = round(raw * 1.15)`; `lootBase = max(0, target - base(n))`;
  `loot = round(lootBase * (1 + bonusLootPct/100))`; resultado `base + loot`.
- `expectedNpcSellValue(baseNpcPrice, captureLevel=1, avgQuality=AVG_QUALITY)`:
  `base * (1 + min(max(1,lvl),100)/50) * avgQuality`; 0 se base inválida.
- `netPokeGems(gross)`: comissão progressiva
  `fee = ceil(min(g,500)*0.13 + max(0,min(g,5000)-500)*0.10 + max(0,g-5000)*0.075)`;
  retorna `max(0, g - fee)`.

### Probabilidade de Pokémon forte
- `calcStrongNoteProb(baseStats, minNota=3.5)` -> probabilidade em [0,1] de um
  Pokémon não-shiny e não-P5 chegar a Nota >= minNota. Método:
  1. `somaStats(bases, ivSum, q, mult)`: distribui `ivSum` entre 6 stats
     (`med=floor(ivSum/6)`, o resto vai nos primeiros), soma
     `round((base + 2*iv) * q^STAT_EXPO[i] * mult)`.
  2. `refScore(soma) = clamp((ln(soma) - REF_LOG_MIN)/(REF_LOG_MAX - REF_LOG_MIN), 0, 1)`
     com min em (ivSum 6, q 0.8, mult 1) e max em (ivSum 192, q 1.8, mult 6) para
     bases de 80.
  3. `nota(ivSum,q,mult) = 10 * (refScore(soma) - sMin)/(sMax - sMin)` onde sMin/sMax
     usam as bases reais da espécie.
  4. Para cada potência P1..P4 e cada banda de qualidade (bandas largas são
     amostradas em 5 pontos médios, peso `prob/5`): se nem ivSum=192 chega a
     minNota, contribui 0; se ivSum=6 já chega, contribui `probPot*pesoQ`; senão
     busca binária do menor ivSum que atinge minNota e contribui
     `probPot*pesoQ*IV_TAIL_PROB[ivSum]`.
  5. `IV_TAIL_PROB[s]` = P(soma de 6 IVs uniformes em 1..32 >= s), por DP exata.
- Sem 6 stats-base válidos usa `REF_BASES`.

### Mercado RMT e parsers
- `extractRmtMarketData(rmtRoutes, speciesOverrides)` -> `{hasRmtData, hasCoinsPerGem,
  coinsPerGem, strongCoins, p5Coins, shinyCoins, sources}`. `coinsPerGem` = menor
  da lista de rotas. Rotas por id: `poke-sacrifice` (Forte), `poke-p5`, `poke-shiny`.
  Valor líquido por categoria = `max(fromCoins, fromGems)`:
  `fromCoins = rawBuyCoins|buyCoins - 100000` (se > 100000);
  `fromGems = netPokeGems(sellGems|askGems) * coinsPerGem - 100000` (se askGems >= 2
  e há câmbio). Shiny só usa Gemas; sem cotação cai para `rawBuyCoins - 100000`.
  Overrides por espécie (`{coins,gems}`) têm prioridade.
- `parsePercent("12,5%")` -> 0.125; `parseOneInN("1 em 20.000")` -> 1/20000;
  `parseIntStrict`; `parseCaptureLevel` (primeiro inteiro, limitado a 100);
  `parseMultiplier("x1,5")`.
- `parsePokedexBallRows(rows)`: cada linha `[nome, eficiência, chance, derrotas, preço]`
  -> `{name, catchRate, catchChance, avgKills, priceGold, diamondOnly}`. Ignora
  `catchChance <= 0`; `avgKills` = coluna ou `ceil(1/chance)`; preço com
  "diamante|diamond|gem" => `diamondOnly` (não comprável, ex.: Beast Ball);
  preço ausente usa `DEFAULT_BALL_PRICES`.
- `buildBallRestockConfig(recommended, allowedBalls)` -> `{ball, ballMin:10, ballBuy:100}`
  ou `null` (recomendação nula, `id==='none'`, `diamondOnly`, `purchasable===false`
  ou nome fora da lista, comparação case-insensitive devolvendo o nome canônico).

### Ritmo e EV
- `estimateKillsPerHour({goldPerHour, xpPerHour, huntLevel, bonusLootPct})`:
  `goldPerKill = goldPerKillForLevel(lvl, bonus)`, `xpPerKill = xpPerKillForLevel(lvl)`.
  `kills/h = goldPerHour/goldPerKill` se houver ouro/h; senão `xpPerHour/xpPerKill`;
  senão padrão `16/(16*3.5 + 2.6) * 3600` (onda de 16 mobs, 3,5 s/abate + 2,6 s de onda).
  `goldPerKill efetivo = goldPerHour/kills` (quando há ouro/h). Retorna
  `{killsPerHour (>=1), goldPerKill, goldPerHour}`.
- `computeCaptureValue({baseNpcPrice, captureLevel, baseStats, shinyChance,
  shinyLureActive, rmtMarket, countSub50Rmt=true})`:
  - `npcSell = expectedNpcSellValue(base, captureLevel)`.
  - `pShiny = clamp(shinyChance * (lure ? 2 : 1), 0, 1)`; `pP5 = 0.00005*(1-pShiny)`;
    `pStrong = clamp(calcStrongNoteProb * (1-pShiny), 0, 1-pShiny-pP5)`;
    `pCommon = 1 - pShiny - pP5 - pStrong`.
  - Valores: `valCommon = npcSell`; `valStrong = max(npcSell, strongCoins)`
    (se `countSub50Rmt=false` e captureLevel < 50, strongCoins conta 0);
    `valP5 = max(npcSell, p5Coins)`; `valShiny = max(10*npcSell, shinyCoins)`.
  - `evTotal = pCommon*valCommon + pStrong*valStrong + pP5*valP5 + pShiny*valShiny`;
    `rareProbOnCatch = pStrong + pP5 + pShiny`.
- `analyzeHuntBalls({...})`: ver 3.1.
- `formatCoins`, `formatHours`, `formatPct`: formatação PT-BR (`B/M/K`, `m/h/d`, `%`).

### 3.1 analyzeHuntBalls passo a passo
1. `capLvl = captureLevel>0 ? captureLevel : min(100, max(1, huntLevel))`.
2. `pace = estimateKillsPerHour(...)`, `value = computeCaptureValue(...)`.
3. Para cada bola (`b.catchChance`, `b.catchRate`, `b.priceGold`, `b.diamondOnly`):
   - Garantida se `catchRate >= 255` ou chance >= 1 (chance efetiva 1).
   - Caso contrário `effChance = catchBoostActive ? min(0.10, chance*2) : chance`.
   - `evCapturePerKill = effChance * evTotal`
   - `ballProfitPerKill = evCapturePerKill - price`
   - `ballNetPerHour = ballProfitPerKill * killsPerHour`
   - `totalProfitPerHour = goldPerHour + ballNetPerHour`
   - `capturesPerHour = effChance*kills/h`; `raresPerHour = effChance*rareProbOnCatch*kills/h`;
     `shiniesPerHour = effChance*pShiny*kills/h`; `hoursPerRare/Shiny = 1/taxa`;
     `costPerCapture = price/effChance`; `roiPct = (EV - price)/price*100`;
     `selfSustaining = goldPerKill + EV >= price`; `ballCostShareOfKillGold = price/goldPerKill`.
   - Bolas só em diamante/sem preço: `purchasable=false`, métricas financeiras `null`.
4. Opção sintética "Nenhuma (só ouro)" com `totalProfitPerHour = goldPerHour`.
5. Foco **money**: maior `totalProfitPerHour` (desempate maior `catchChance`), inclui "Nenhuma".
6. Foco **rare**: maior `catchChance` entre bolas com `totalProfitPerHour >= 0`
   (se nenhuma, entre todas compráveis); desempate maior lucro/h.
7. Foco **balanced**:
   - A) Se existem bolas com `ballProfitPerKill >= 0`, escolhe a de maior chance
     (desempate maior lucro/h).
   - B) Senão, aceita bolas com `totalProfitPerHour > 0` e queda por hora
     `(-ballNetPerHour) <= 15% do goldPerHour`; escolhe a de maior chance.
   - C) Senão, a mais barata com lucro total > 0; se nenhuma, "Nenhuma".
   - `balancedReason` descreve o caso.
8. `recommended = byFocus[focus] || balanced`. Gera `warnings` (sem dados RMT,
   captura < Nv 50, espécie sem shiny, bola paga pelo ouro dos abates, bola com
   prejuízo total). `beastBall` = primeira opção `diamondOnly` (informativa).

## 4. Casos de borda e filtros

- Bolas de diamante (Beast Ball) nunca são recomendadas, só informadas.
- Bola garantida (`catchRate >= 255` ou 100%) não é afetada por boost; boost de
  captura dobra a chance mas limita em `CAPTURE_CAP` = 10%.
- Valores RMT nunca ficam abaixo do NPC (`max(npcSell, ...)`); Shiny vale no
  mínimo 10x NPC.
- Capturas abaixo do Nv 50 precisam upar para vender Forte no RMT (opção
  `countSub50Rmt`).
- Sem cotação de câmbio: preço em Gemas é ignorado nas categorias Forte/P5.
- Sem ouro/h e sem XP/h: ritmo padrão de 16 mobs por onda.
- `chance <= 0` na Pokedex descarta a bola; preço ausente usa preço padrão.
- `balancedReason` e avisos são strings em PT-BR prontas para exibir.

## 5. DOM vs lógica pura

Lido da página (em `content.js`, `renderBall` ~3097 e `parsePokedexSheetBody`
~3243-3290): hunt atual (`#hud-hunt`), ouro/h e XP/h do Hunt Analyser, nível da hunt e de
captura, preço NPC base, stats-base e chance de shiny da ficha da Pokedex
(`#ficha-corpo`), tabela de Captura da Pokedex (nome, eficiência, chance,
derrotas, preço), rotas do Radar RMT (`rmtState.last.routes`) e boosts ativos
(`detectActiveBoosts`: catch boost e shiny lure). Todo o resto é lógica pura,
testável em Node e reaproveitável offline passando esses dados.

## 6. Referências arquivo:linha

- Constantes: `ball.js:6-60`; `STAT_EXPO`/`REF_BASES`: `ball.js:102-103`
- `buildBallRestockConfig`: `ball.js:63`
- `IV_TAIL_PROB`: `ball.js:85`; `somaStats`: `ball.js:105`; `refScore`: `ball.js:119`
- `calcStrongNoteProb`: `ball.js:126`
- `xpPerKillForLevel`: `ball.js:164`; `goldKillBaseForLevel`: `ball.js:171`;
  `goldPerKillForLevel`: `ball.js:176`
- `expectedNpcSellValue`: `ball.js:189`; `netPokeGems`: `ball.js:197`
- Parsers: `ball.js:206-240`; `parsePokedexBallRows`: `ball.js:242`
- `extractRmtMarketData`: `ball.js:271`
- `estimateKillsPerHour`: `ball.js:328`; `computeCaptureValue`: `ball.js:352`
- `analyzeHuntBalls`: `ball.js:409` (foco balanced ~`ball.js:520-570`)
- Formatadores: `ball.js:611-640`
- Uso: `content.js:3083`, `content.js:3119`, `content.js:3279`
