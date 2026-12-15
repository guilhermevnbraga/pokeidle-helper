# HANDOFF — estado e como retomar (curto de propósito)

Atualizado: 2026-12-15. Versão da extensão: `1.0.1`. Último commit de código: `fix: fall back to native timers when the game CSP blocks the blob worker` (`b5d24b3`, no `origin/main`). Testes: 97 passando. Histórico em `docs/archive/` (só Grep).
Checklist: `docs/PROGRESS.md` (use as `- [ ]`, não leia inteiro).

## Regras de trabalho
Vivem no `AGENTS.md`. Termos relidos em 2026-12-15 (empresa nova FASI, 03/12/2026): automação segue permitida (§5); proibido VPN/VPS/datacenter, >4 contas/pessoa; a equipe pode exigir desafio Turnstile (o usuário responde, nunca o bot).

## Estado atual
- **Quebra de dez/2026:** o jogo passou a mandar CSP `worker-src 'self'`; o Worker blob do `content.js` morria, `sleep()` nunca voltava e `busy` travava (Verificar "Aguarde…", repor parado). Corrigido em 1.0.1 (fallback `setInterval`). Validado ao vivo no Chrome local: Verificar, analisador de bola e compra de 100 Ultra Ball.
- **CT 104** (`ssh proxmox` → `pct exec 104`): `git pull` + `docker compose down/up` feitos, container com 1.0.1 e `MEM_LIMIT=5000m`. NÃO validado dentro do jogo (sem CDP; UI web exige senha).
- `fps.js` também perde o despertador de aba oculta (Worker bloqueado); só afeta aba oculta.
- ULTRA (`ultraSupplyTick`) fica como está (decisão do usuário).

## Próximos passos
1. Conferir no `https://192.168.0.104:3001/` que as 4 contas voltaram logadas e o XP sobe; `docker inspect pokeidle-chromium --format '{{.State.OOMKilled}}'`.
2. Validar troca real de hunt, captura, RMT e pedras com o fix; considerar alternativa ao Worker em aba oculta (keep-alive de áudio já existe).
3. Documentar OOM/cron no README; teste de janela estreita (opcional).
4. `docs/META_STUDY.md` está sem commit (decidir).

## Pendente do usuário
- Fechar a aba local do jogo (o MCP perdeu o grupo e não conseguiu fechar): a conta é a mesma do servidor, só uma sessão joga por vez.
- Se pedir desafio anti-robô (Turnstile), responder à mão.

## Armadilhas
Todas em `docs/BROWSER_QUIRKS.md` (leia antes de usar o MCP), incluindo a CSP de Worker.
