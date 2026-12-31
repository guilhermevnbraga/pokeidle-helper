# hunt.js - Gerenciador de Hunt v3

## 1. Propósito

Módulo puro (`const PK_HUNT`) que escolhe a melhor hunt do Mapa para o Pokémon
ativo. Para cada hunt candidata simula 5 minutos de combate (dano, tempo de
abate, custo de poção/bola), estima XP/h, ouro/h, lucro líquido, pedras/h e
potencial de Shiny/Outland, pontua por foco (`balanced`, `xp`, `lucro`, `shiny`)
e decide `stay`/`switch`. Contém também os parsers puros de texto do DOM (card
do ativo, ficha, tabelas da Pokedex) e utilidades de detecção de estado.

Depende de `types.js` (`PK_TYPES`: `mult`, `amp`, `matchup`), obtido via global ou
`require('./types.js')`.

## 2. Constantes oficiais

| Nome | Valor | Significado |
|---|---|---|
| `ANALYSER_KPH` | 982.935 | Kills/h fixo do Hunt Analyser: 16 mobs / ((16*3.5 + 2.6)/3600); converte XP/h e ouro/h do Analyser em valor por kill |
| `NIVEL_ANCORA` | 150 | Nível âncora do XP |
| `XP_ANCORA` | 0.6 * 150^2 = 13500 | XP por kill na âncora |
| `OURO_KILL_NIVEL_1` | 36 | Ouro base por kill no nível 1 |
| `OURO_KILL_ANCORA_NIVEL` / `OURO_KILL_ANCORA` | 5000 / 6000 | Âncora da curva de ouro |
| `EXPOENTE_OURO_KILL` | ln(6000/36)/ln(5000) ~ 0.600667 | Expoente da curva de ouro |
| `NIVEL_TETO_OURO` | 25000 | Nível de saturação do ouro base |
| `TETO_OURO_KILL` | round(36*25000^0.600667) = 15776 | Ouro base máximo |
| `FRACAO_BONUS_LOOT` | 0.15 | Bônus de loot sobre o ouro base |
| `EXPOENTE_RENDA` | 0.30 | Crescimento do ouro acima de 25000 |
| `NIVEL_TETO_VENDA_POKEMON` | 100 | Teto de nível na venda NPC |
| `AVG_QUALITY` | 1.176923 | Qualidade média (em `ball.js` é calculada, ~1.17687501) |
| `WALK_SEC` | 2.9 | Tempo médio andando até o próximo selvagem |
| `WAVE_SEC` | 2.6 | Pausa entre ondas |
| `WAVE_SIZE` | 16 | Mobs por onda |
| `MOB_ATK_INTERVAL` | 1.4 | Segundos entre golpes do selvagem |
| `MOB_DMG_MULT` | 1.8 | Multiplicador de dano do selvagem |
| `MOB_HP_MULT` | 5 | Multiplicador de HP de combate do selvagem |
| `MOB_STAT_FACTOR` | 1.0 | Sem bônus de qualidade no selvagem |
| `MOB_AVG_IV` | 16 | IV médio do selvagem |
| `MOB_AVG_POWER` | 65 | Poder médio dos golpes do selvagem |
| `SIM_DURATION_SEC` | 300 | Duração simulada |
| `TIE_BAND` | 0.03 | Banda de empate técnico (3%) |
| `DEFAULT_BASE_STATS` | [70,75,75,75,75,70] | Stats-base quando a espécie é desconhecida |
| `POTION_CATALOG` | Small 60/50; Great 150/150; Ultra 400/400; Hyper 1000/800; Ultimate 3000/1500; Golden 50% HP (mín. 60)/2500 | Cura (fixa ou %) / preço |
| `BALL_PRICES` | poke 5, great 20, super 50, ultra 130 | Preço NPC |
| `OUTLAND_TIERS` | 40 degraus `[nível do treinador, multiplicador]` (ver abaixo) | Escada das Outlands |
| `FOCUS_LABELS` | balanced "Equilibrado", xp "XP", lucro "Lucro/Outland", shiny "Shiny/Caça" | Focos válidos |

`OUTLAND_TIERS` (nível -> mult): 150:1, 500:1.1, 750:1.15, 1000:1.25, 1250:1.3,
1500:1.5, 1800:1.65, 2000:1.85, 2250:2, 2500:2.15, 3000:2.3, 3250:2.45,
3500:2.6, 4000:2.75, 5000:3, 6000:3.25, 7000:3.5, 8000:3.75, 10000:4, 11000:4.25,
12000:4.5, 14000:5, 15000:5.25, 17000:6, 19000:6.5, 21000:7, 24000:7.5, 28000:8,
32000:8.5, 36000:9, 38000:9.5, 40000:10, 41000:10.5, 43000:11, 45000:12, 48000:13,
52000:14, 58000:16, 60000:17, 65000:20. Cada item recebe `tier = 101+i`,
`numero = i+1`, `rotulo = "Outland N"`.

## 3. Funções públicas e fórmulas

### 3.1 Economia por kill
- `xpPerKillForLevel(level)`: `n<=150`: `floor(6n^2/10) + 8`; senão `round(13500*(n/150)^1.25)`.
- `goldPerKillForLevel(level, bonusLootPct=0)`:
  `base(n) = min(15776, max(1, round(36 * n^0.600667)))`;
  `raw = n<=25000 ? base(n) : 15776*(n/25000)^0.30`; `target = round(raw*1.15)`;
  `loot = round(max(0, target-base) * (1 + bonusLootPct/100))`; total `base + loot`.
- `expectedNpcSellValue(baseNpcPrice, captureLevel=1)`:
  `base * (1 + min(max(1,lvl),100)/50) * 1.176923`.
- `bestOutlandTierForLevel(trainerLevel)`: maior degrau com `nivel <= trainerLevel`
  (padrão: o primeiro, Outland 1).

### 3.2 simulateHunt({player, hunt, potion, ball, outlandMult, capturing, xpMult, bonusLootPct, typesApi})
Retorna `{kph, ttkSec, xpH, goldH, npcCaptureH, potionsH, potionCostH, ballCostH,
netGoldH, stonesH, outlandScore, shinyScore, isOutland, canShiny, potionRatio,
safetyMult, dangerous, maxEffOff, matchup}`.

**Jogador** (`normalizePlayer`): `level>=1`, `hpMax = max(24, hpMax || round((107*(lvl/100)*1.2)*12))`,
`estStat = max(10, round(hpMax/12))` como fallback de atk/def/spAtk/spDef,
`baseSpd` padrão 75, `ivSpd` 1..32 (padrão 16). Sem golpes conhecidos usa
`fallbackAttacks` (conjunto sintético power/cd: 30/14, 40/16, 60/21, 80/25,
100/30, 120/31, 150/33, 600/60 no 1o tipo; +75/24, 120/31, 600/60 no 2o tipo,
ou +600/60 se tipo único; categoria = a maior entre ataque e ataque especial).

**Selvagem**: `lv = hunt.level||nivel`; `stat(b) = max(1, round((b + 2*16)*(lv/100)*1.0))`;
`mHp = max(24, round(stat(baseHP)*12)) * 5`; atk/def/spAtk/spDef a partir dos
stats-base (`DEFAULT_BASE_STATS` se faltar/zerado).

**Dano de um golpe** (`calcHitDamage`):
`base = (((2*level/5 + 2) * power * (atk/max(1,def))) / 50) + 2`;
dano = `base * (STAB ? 1.5 : 1) * efetividade * 0.925` (0.925 = média de rand 0.85..1.00).
Efetividade = `PK_TYPES.amp(PK_TYPES.mult(tipoGolpe, tiposDefensor))` (tabela amp:
0->0, 0.25->0.167, 0.5->0.333, 1->1, 2->2.5, 4->5.5; <0.25 -> 0.1; >4 -> 5.5*m/4).

**Cooldowns do jogador**: `potSpd = min(7, baseSpd<=120 ? baseSpd/20 : 6 + (baseSpd-120)/40)`;
`cdMult = 1 - (potSpd*(ivSpd/32))/100`; `gcd = max(0.4, 0.9 - 0.01*ivSpd)`;
`basicCd = max(0.4, 2.0 - 0.01*ivSpd)`. Investida (ataque básico): físico, power
30, sempre STAB, 1o tipo (2o só se o 1o for imune). Cada golpe: `cd = max(1, cd*cdMult)`.

**Dano do selvagem**: usa o maior atk (físico/especial); efetividade
`mEf = 0.6*melhorEf + 0.4*médiaEf` (tipos do mob contra os do jogador);
`stabHit` (power 65, STAB, mEf), `covHit` (power 65, sem STAB, ef 1);
`mobHitDmg = max(stabHit, 0.75*stabHit + 0.25*covHit) * 1.8`.

**Loop discreto de 300 s**: a cada mob: `t += 2.9`; selvagem ataca pela primeira
vez em `t+0.7` e depois a cada 1.4 s. Em cada ação do jogador escolhe, entre os
golpes prontos, o de maior dano; senão Investida se pronta; senão avança o tempo
até o próximo disponível. Após ação aplica `nextAct = t + gcd`. Ao matar:
`kills++`; a cada 16 kills adiciona `t += 2.6`. Guarda `lastKillAt` e o dano até o
último kill completo (evita viés de truncamento).

**Métricas**:
- `elapsed = lastKillAt` (ou 300 se 0 kill); `kph = round(kills/elapsed*3600)`;
  `ttkSec = combatTime/kills` (999 se 0 kill); `dmgPerH = dano/elapsed*3600`;
  `dmgPerKill = dano/kills`.
- `xpPerKill = hunt.xp>0 ? hunt.xp/982.935 : xpPerKillForLevel(lv)*max(1,xpMult)`;
  `goldPerKill = hunt.gold>0 ? hunt.gold/982.935 : goldPerKillForLevel(lv, bonusLootPct)`
  (valores do Hunt Analyser já incluem VIP/Guild/eventos/loot boost).
- `xpH = round(xpPerKill*kph)`; `goldH = round(goldPerKill*kph)`.
- Poção: `potionsH = dmgPerH/heal` (1 casa); `potionCostH = round(potionsH*preço)`.
- Bola (só com `capturing`): `ballCostH = round(kph*preço da bola)`.
- Captura NPC: `catchChance` da linha de `hunt.balls` que casa com a bola usada
  (senão a 1a); `npcCaptureH = round(kph * catchChance * npcSell)` com
  `npcSell = expectedNpcSellValue(baseNpcPrice, captureLevel||lv)`.
- `netGoldH = goldH + npcCaptureH - potionCostH - ballCostH`.
- Pedras: `stoneProbSum` da Pokedex ou estimativa `max(1,nTipos) * (Outland ? 0.005 : 0.0028)`;
  `stonesH = kph * stoneProbSum`.
- Outland: `outlandScore = kph * max(1, outlandMult)` (só se Outland).
- Shiny: `canShiny = hunt.canShiny ?? !isOutland`; `shinyRate = hunt.shinyChance>0 ? isso : (canShiny ? 1/24000 : 0)`;
  `shinyScore = kph * (catchChance>0 ? catchChance : 0.015) * (shinyRate*24000)`.
- Segurança: `potionRatio = potionCostH / max(1, goldH + npcCaptureH)`;
  `safetyMult = 0` e `dangerous` se `kph<=0`; senão multiplica por
  `max(0.20, (kph/120)^0.75)` se `kph<120`; por `max(0.20, 1 - (potionRatio-0.85)*0.9)`
  se `potionRatio>0.85`; por `0.25` (e `dangerous`) se `mobHitDmg >= 0.45*hpMax`, ou
  `hpMax/mobHitDmg <= 2.5` com `ttk > 2.5`, ou `max(0, mobDps - heal/1.5)*ttk > 0.75*hpMax`
  (`mobDps = mobHitDmg/1.4`); também `dangerous` se `potionRatio>1.25` ou `kph<60`.

### 3.3 Pontuação por foco
`scoreSimulatedPool(items, focus)`: normaliza cada métrica pelo máximo do pool
(preferindo hunts não perigosas): `nXp = min(1.25, xpH/max)`; `nNet = netGoldH>=0 ? min(1.25, net/max) : max(-0.8, net/max)`;
`nKph = min(1.2, ...)`; `nStones = min(1.2, ...)`; `nOutland = Outland ? min(1.3, ...) : 0`;
`nShiny = canShiny ? min(1.2, ...) : 0`; `potEff = 1 - min(1, potionRatio)`.

| Foco | Objetivo primário (`raw`) | Desempate (`tie`) |
|---|---|---|
| `xp` | `nXp` | `0.45*nNetPos + 0.25*max(nOutland,nShiny) + 0.15*nStones + 0.10*nKph + 0.05*potEff` |
| `lucro` | `0.58*nNet + 0.20*nOutland + 0.12*nStones + 0.10*nKph` | `0.50*nXp + 0.25*nOutland + 0.25*nShiny` |
| `shiny` | `canShiny ? 0.72*nShiny + 0.28*nKph : 0` | `0.45*nNetPos + 0.40*nXp + 0.15*nStones` |
| `balanced` (com Outland no pool) | `0.50*nXp + 0.23*nNetBal + 0.04*nKph + 0.06*nStones + 0.17*nOutland` | `0.35*nNetPos + 0.35*max(nOutland,nShiny) + 0.30*nXp` |
| `balanced` (sem Outland) | `0.70*nXp + 0.20*nNetBal + 0.04*nKph + 0.06*nStones` | idem |

`nNetBal = netGoldH>=0 ? sqrt(nNet) : nNet`. `score = max(0, raw*safetyMult)` e
`tieBreakScore = max(0, tie*safetyMult)` (4 casas). `ok = !dangerous && safetyMult >= 0.55 && (foco != 'shiny' || canShiny)`.
`kph <= 0` -> score 0, `ok=false`.

### 3.4 Ranking e decisão
- `rankScoredPool(scored, {currentSlug, tieBand=0.03})`: usa só as `ok` (se houver).
  `topPrimary = max(primaryScore)`; `threshold = topPrimary*(1 - tieBand)`;
  `tiedTop = primary >= threshold`. Ordenação: grupo empatado primeiro, e dentro dele
  por `tieBreakScore`, depois `primaryScore`, `netGoldH`, `matchup.ratio`, preferência
  pela hunt atual. Fora do grupo, por `primaryScore` primeiro e depois os demais.
- `pickBestHunt({hunts, player, focus, potion, ball, outlandMult, capturing, myTypes,
  curSlug, curName, inHunt, minRatio=0.5, huntGain=1.1, tieBand, matchupFn, typesApi})`
  -> `{action:'none'|'stay'|'switch', reason, best, current, ranked, tieBroken}`.
  - Sem `player`: modo legado `score = xp * min(1, ratio)`, `ok = off>0 && ratio >= minRatio`.
  - `best = ranked[0]`; `stay/already-best` se a hunt atual já é a melhor.
  - Se a atual é `ok`: com ambas no grupo empatado, só troca se
    `bestTie > curTie*1.1` (ou `bestTie > 0.1` quando `curTie = 0`); fora do
    empate, só troca se `best.score > current.score*1.1` (`huntGain`); senão
    `stay/gain-below-threshold`.
  - Caso contrário `switch` com `better-hunt` (havia atual) ou `enter-hunt`.
- `selectCandidatesForDetail({hunts, player, focus, ..., maxCandidates=24})`:
  simula todas, e escolhe quem detalhar no Analyser/Pokedex: (1) a hunt atual
  sempre; (2) top 8 do foco (máx. 2 por bucket `regiao:nível`); (3) top 6 XP, 4
  lucro, 4 shiny (2 por bucket); (4) completa com o restante ignorando limites.
  Máx. 4 Outlands (fora do passo 4). Retorna lista de slugs.

### 3.5 Utilidades e parsers
- `normalizeHuntName(raw)`: 1a linha, corta em "·"/"—", minúsculas ("Geodude · nível 1" -> "geodude").
- `isSameHunt({inHunt, curSlug, curName, targetSlug, targetName})`: só `true`
  se `inHunt`; compara slugs quando ambos existem, senão nomes normalizados.
- `parseIntStrict`, `parseFloatPt`; `parseActiveCard({text, types})` -> `{name, level, hpMax, types}`;
  `parseActiveSheet(statLines, fullText)` -> stats atuais, IV de SPD, stats-base e
  `hpMax` (de "HP DE COMBATE N" ou `max(24, round(hp*12))`).
- `parsePokedexAttacks(rows)` (Golpe, Tipo, Categoria Físico/Especial, Dano, Cooldown) e
  `parsePokedexStones(rows)` -> `{stoneProbSum, stoneCount}` (soma de chances de
  itens "stone/pedra", excluindo "fragment/shiny").
- `resolvePotion({activeChips, hpMax, preferredName})` -> `{name, heal, price}`:
  prioriza nome preferido; senão 1a poção ligada com estoque; senão qualquer
  ligada; senão por faixa de HP (>=6000 Golden, >=2500 Ultimate, >=900 Hyper,
  >=350 Ultra, >=140 Great, resto Small).
- `resolveBall({activeChips, cfgBall, capturing})`: sem captura -> `{price: 0, active:false}`;
  senão bola ligada com estoque, ou a configurada (preço de `BALL_PRICES`, padrão Great 20).
- `parseCenterCountdownSec`, `isCenterButtonReady`, `parseWaitToast` (kind
  `combat`/`cooldown` + segundos), `formatCompact` (B/M/k).
- `shouldAutoReeval({prev, cur, inCenter})`: reavalia se parado no Centro, se
  o ativo mudou (nome ou tipos), ou se o nível do treinador subiu de degrau de
  Outland ou cruzou passo (5 se <100, 15 se <500, 50 acima).

## 4. Casos de borda e filtros

- Hunts com `kph <= 0` ou perigosas são excluídas do máximo de normalização e
  de `ok`; se todas forem perigosas, o pool inteiro é usado.
- Empate técnico de 3% resolvido pelo critério secundário; histerese de 10%
  (`huntGain`) evita trocar de hunt por ganho marginal.
- Foco `shiny` zera hunts que não podem dar Shiny (Outland por padrão).
- Sem dados do jogador: stats estimados por HP; sem golpes: conjunto fallback.
- Sem Hunt Analyser (`xp/gold` nulos): usa fórmulas oficiais; com Analyser: usa
  o valor dividido por `ANALYSER_KPH` (porque o Analyser assume taxa fixa) e
  multiplica pelo `kph` simulado real.
- Hunts travadas/bloqueadas são ignoradas na leitura (DOM), não no módulo.
- Inclui a hunt atual sempre na lista de detalhe para comparação exata.

## 5. DOM vs lógica pura

Lido da página em `content.js` (~707-1300): `#hud-hunt`/`#eco-onde` (hunt atual),
linhas do mapa (`data-slug`, `.ml-nome`, `.ml-nv`, `.tipo`, classes `on`/`ativa`,
`travada`), `#ativo-card` e `.fi-stat` da ficha do ativo, `#ficha-corpo` da
Pokedex (golpes, bolas, pedras, stats-base, preço NPC, chance de shiny),
`#auto-potion-opts`/chips de bola, Hunt Analyser (xp/ouro por hora), botão de
Centro Pokémon (`#ir-centro`/`#eco-ir-centro`), toasts de espera e nível do
treinador (`#tr-nick`/HUD). Toda a decisão (simulação, pontuação, ranking,
histerese) é pura e roda em Node; só os parsers precisam de texto bruto do DOM.

## 6. Referências arquivo:linha

- Constantes: `hunt.js:9-72`
- `bestOutlandTierForLevel`: `hunt.js:74`; XP/ouro/NPC: `hunt.js:83-114`
- `normalizeHuntName`: `hunt.js:116`; `isSameHunt`: `hunt.js:127`
- Parsers: `hunt.js:136-242`; `resolvePotion`: `hunt.js:244`; `resolveBall`: `hunt.js:278`
- `calcHitDamage`: `hunt.js:292`; `fallbackAttacks`: `hunt.js:298`; `normalizePlayer`: `hunt.js:325`
- `simulateHunt`: `hunt.js:340-564`
- `scoreSimulatedPool`: `hunt.js:566`; `rankScoredPool`: `hunt.js:623`
- `selectCandidatesForDetail`: `hunt.js:660`; `pickBestHunt`: `hunt.js:736`
- `parseCenterCountdownSec`/`isCenterButtonReady`/`parseWaitToast`: `hunt.js:829-850`
- `formatCompact`: `hunt.js:852`; `shouldAutoReeval`: `hunt.js:866`
- Tabela de tipos: `types.js:25-45`; uso em `content.js:768-1290`
