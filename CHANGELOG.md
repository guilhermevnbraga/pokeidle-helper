# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versionamento semântico.

## [2.0.0] - 2026-12-31
Reformulação: a análise de mercado passa a ser **offline**, a partir do CSV exportado oficialmente pelo jogo. A extensão que lia o DOM e clicava fica congelada (ver abaixo).

### Adicionado
- `market/`: Market Analyzer em Node (sem dependências): `import`, `radar`, `alerts`, `status`.
- Parser do CSV da Tabela de preços (pt/en/es, BOM, `;`/`,`, aspas, decimais, 9 e 15 colunas); recusa o CSV de depósitos/saques.
- Radar RMT Ouro <-> Gema por taxa realizada, rankings, plano com saldo e arbitragem cruzada.
- Histórico local acumulado, sem duplicar exports sobrepostos.
- Alertas: momento bom/esperar (regras do `timing.js`), item fora do consenso, arbitragem, dados velhos.
- `docs/legacy/`: lógica de cálculo de todos os módulos da v1.0.0.
- Gerador de CSV de teste que replica o exportador do jogo; CI no GitHub Actions.

### Alterado
- README reescrito para a v2.0; `AGENTS.md` atualizado.

### Congelado (não recebe mais evolução)
- Extensão Chrome da v1.0.0 (`content.js`, `rmt.js`, `sell.js` etc.) e `deploy/`. Seguem na raiz só porque `deploy/docker-compose.yml` monta a raiz como extensão. Os modos automáticos ficam na área que os termos do jogo (seção 5) proíbem; não os use em contas ativas.

## [1.0.0] - 2026-12-31
Versão legada arquivada (tag `v1.0.0`, branch `legacy/v1`): extensão Chrome MV3 com painel, captura, reposição, gerenciador de hunt, Radar RMT, venda de pedras, analisador de Pokébola e watchdog 24/7.
