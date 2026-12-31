# Documentação do helper legado (v1.0.0)

A v1.0.0 era uma extensão Chrome que lia o DOM do pokeidle.io e clicava nos botões. O código completo está preservado na tag
[`v1.0.0`](https://github.com/guilhermevnbraga/pokeidle-helper/releases/tag/v1.0.0) e na branch `legacy/v1`. Estes documentos descrevem a **lógica de
cálculo** de cada módulo para reaproveitamento. As referências `arquivo:linha` apontam para o código da v1.0.0 (ainda presente na raiz do repositório,
congelado, porque `deploy/docker-compose.yml` monta a raiz como extensão).

| Módulo | O que fazia | Reaproveitado na v2.0 |
|---|---|---|
| [`rmt.js`](rmt.md) | Radar RMT Ouro <-> Gema, trading, veredito por saldo | Sim: `market/radar.mjs`, `fees.mjs`, `items.mjs` (com taxa realizada do CSV) |
| [`timing.js`](timing.md) | Preço bom ou esperar, melhor janela do dia | Sim: `market/timing.mjs`, `alerts.mjs` |
| [`sell.js`](sell.md) | Vender em Coins ou em Gemas, comissões de Pokémon | Documentado; candidato à v2.1 (precisa de CSV com Pokémon) |
| [`stones.js`](stones.md) | Venda de pedras por book e média 7d | Só o filtro de outliers (em `cleanTrades`) |
| [`ball.js`](ball.md) | Pokébola ideal por valor esperado de captura | Documentado; não é análise de mercado |
| [`hunt.js`](hunt.md) | Simulação de combate/economia e troca de hunt | Documentado; depende de dados de jogo ao vivo |

Convenções do legado: comissão de 15% (arredondada para cima) em itens, em Coins e Gemas; Pokémon em Gemas têm comissão progressiva (13% até 500, 10% até 5000, 7,5% acima);
preço mínimo 2; anúncios `Retido` e preços troll ignorados.

O README completo da v1.0.0 (instalação da extensão, modos, deploy Proxmox/Docker) está em [`README-v1.md`](README-v1.md).
