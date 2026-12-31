# HANDOFF — estado e como retomar (curto de propósito)

Atualizado: 2026-12-31. Versão: `2.0.0` (análise de mercado offline). Testes: 134 passando (`node scripts/check.mjs`). Histórico v1 em `docs/archive/` (só Grep).

## Regras de trabalho
Vivem no `AGENTS.md`. A v2 não toca no jogo: só lê o CSV exportado pelo botão oficial da Tabela de preços (1 export/hora, 5.000 linhas). A v1 (extensão que clica) está na tag `v1.0.0` e na branch `legacy/v1`; seus modos automáticos ficam na área proibida pela seção 5 dos termos (releitura de 2026-12-30).

## Estado atual
- `market/`: `import` (histórico em `~/.pokeidle-market/history.json`), `radar`, `alerts`, `status`. Lógica herdada do legado documentada em `docs/legacy/`.
- Formato do CSV tirado do código público do exportador (pokeidle.io v1.595.14), testado com fixtures geradas por `tests/fixtures/exporter.mjs` (pt/en/es). **Nunca validado com um CSV real.**
- Extensão v1 e `deploy/` seguem na raiz **congelados** (`deploy/docker-compose.yml` monta a raiz). Produção (CT104, watchdog) não foi alterada pela v2.

## Próximos passos
1. Pedir ao usuário um CSV real (Mercado → Tabela de preços → aba Itens ou Tudo → exportar) e ajustar parser/aliases de itens se divergir.
2. v2.1: avaliar Pokémon (15 colunas) com `docs/legacy/sell.md` (comparáveis, comissão progressiva).
3. Decidir o futuro da extensão e do `deploy/` na raiz (remover, mover para `legacy/` ajustando o compose).

## Pendente do usuário
- Enviar um CSV real exportado; decidir o destino das contas/serviço do CT104.
