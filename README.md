# PokeIdle Helper 2.0 — análise de mercado offline

Ferramenta de linha de comando para analisar o Mercado do [pokeidle.io](https://pokeidle.io/app) **fora do jogo**. Você exporta a Tabela de preços pelo botão oficial do jogo e a ferramenta lê o arquivo: câmbio Ouro ↔ Gema, rotas mais vantajosas, histórico e alertas de oportunidade.

## O que ela NÃO faz (de propósito)
- Não clica, não compra, não vende, não anuncia.
- Não injeta script na página, não lê o DOM e não acessa a rede do jogo.
- Não abre o jogo nem faz login. Só lê um arquivo `.csv` que **você** baixou.

A v1.0.0 (extensão que lia a página e clicava) está arquivada na tag [`v1.0.0`](https://github.com/guilhermevnbraga/pokeidle-helper/releases/tag/v1.0.0) e na branch `legacy/v1`. Os termos do jogo (seção 5) proíbem automação de cliques; esta versão existe para manter a análise de mercado sem tocar no jogo. Nenhuma ferramenta garante como o dono do jogo interpreta as regras, mas aqui o risco de conta é só o de baixar o CSV como qualquer jogador.

## Requisitos
Node.js 20 ou mais novo. Sem dependências, sem build.

## Como usar
1. No jogo: **Market → Tabela de preços**, escolha a aba (`Tudo` ou `Itens`) e clique em exportar CSV. O jogo permite **1 export por hora** e entrega até as **5.000 linhas mais recentes**.
2. Importe (pode importar vários exports; os que se sobrepõem não duplicam):
   ```
   node market/cli.mjs import ~/Downloads/pokeidle-tabela-de-precos-itens-2026-12-31.csv
   ```
3. Analise:
   ```
   node market/cli.mjs radar --gold 2000000000 --gems 5000   # câmbio e melhores rotas
   node market/cli.mjs alerts --verbose                      # oportunidades e avisos
   node market/cli.mjs alerts --only-new                     # só o que ainda não foi avisado hoje
   node market/cli.mjs status                                # o que há no histórico
   ```
   Sem histórico, use `--file arquivo.csv` para analisar um arquivo solto. `--json` dá saída para outros programas. `node market/cli.mjs --help` lista tudo.

O histórico fica em `~/.pokeidle-market/history.json` (mude com `--store`). Exemplo para testar: `market/examples/precos-exemplo-sintetico.csv` (dados **sintéticos**, não do jogo).

## O que o radar calcula
- **Taxa realizada**: mediana (ponderada por quantidade) do preço unitário dos negócios concluídos na janela (7 dias por padrão), por item e moeda.
- **Ouro → Gema**: `Coins/Gema = preço em Coins / (preço em Gemas já descontada a comissão de 15%)`. Menos é melhor.
- **Gema → Ouro**: Coins líquidos (após 15%) por Gema gasta. Mais é melhor.
- **Itens**: Fragmentos de Bicicleta, Chave, Shiny, Z-Move, MEGA, MEGA Shiny, AoE e Boss Token (lote de 10). `--all-items` inclui os demais.
- **Limpeza**: ignora leilão/conta de banidos, preço troll (< 2) e outliers (regra do `stones.js`).
- **Momento**: compara as últimas 48 h com os 7 dias anteriores e com a série diária (`NOW` ≥ +2%, `WAIT` ≤ −5%, só confiável com 7+ dias de leitura) e indica a melhor janela de 6 h do dia.
- **Arbitragem cruzada** entre itens e **divergência** de um item em relação ao consenso.

## Limites (leia)
- O CSV é um **registro de negócios concluídos**, não o book. A ferramenta mostra a taxa que o mercado praticou, não o menor anúncio de agora. Confirme o preço no jogo antes de agir.
- Datas do CSV são horário local do jogo, sem fuso. "Dados velhos" compara com o relógio desta máquina.
- Exports de 5.000 linhas cobrem poucos dias nos itens mais ativos: importe com frequência para o histórico confiável.
- Os nomes e colunas seguem o exportador público do jogo (v1.595.14). Se o jogo mudar o formato, o import avisa em vez de adivinhar. **Pendente:** validar com um CSV real exportado por você.

## Desenvolvimento
```
node scripts/check.mjs      # sintaxe, JSONs e todos os testes
```
Os testes geram CSVs com uma cópia fiel do exportador do jogo (pt/en/es) em `tests/fixtures/exporter.mjs`. Lógica dos módulos legados: [`docs/legacy/`](docs/legacy/README.md). Histórico de versões: [`CHANGELOG.md`](CHANGELOG.md).

## Código legado
A extensão Chrome (`content.js`, `rmt.js`, `sell.js`, `fps.js` e demais) e `deploy/` continuam na raiz **congelados**, porque `deploy/docker-compose.yml` monta a raiz como extensão. Não recebem evolução e seus modos automáticos ficam na área proibida pelos termos do jogo. Documentação em [`docs/legacy/README-v1.md`](docs/legacy/README-v1.md).
