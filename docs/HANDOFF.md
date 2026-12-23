# HANDOFF — estado e como retomar (curto de propósito)

Atualizado: 2026-12-22. Versão da extensão: `1.1.0`. Testes: 101 passando. Histórico em `docs/archive/` (só Grep).
Checklist: `docs/PROGRESS.md` (use as `- [ ]`, não leia inteiro).

## Regras de trabalho
Vivem no `AGENTS.md`. Termos relidos em 2026-12-15 (empresa nova FASI, 03/12/2026): automação segue permitida (§5); proibido VPN/VPS/datacenter, >4 contas/pessoa; a equipe pode exigir desafio Turnstile (o usuário responde, nunca o bot).

## Estado atual
- **Quebra de dez/2026:** o jogo passou a mandar CSP `worker-src 'self'`; o Worker blob do `content.js` morria, `sleep()` nunca voltava e `busy` travava (Verificar "Aguarde…", repor parado). Corrigido em 1.0.1 (fallback `setInterval`). Validado ao vivo no Chrome local: Verificar, analisador de bola e compra de 100 Ultra Ball.
- **CT 104** (`ssh proxmox` → `pct exec 104`): 1.1.0 no ar, 4 contas logadas. Verificar sem a senha web: `docker exec -e DISPLAY=:1` com `xdotool` + `xwd -root` (Ctrl+Shift+J abre o console da janela).
- **Voto (1.1.0):** só lembrete (faixa + `[VOTO]` no título); o voto é manual (Turnstile + termos do IdleHub). Validado ao vivo: checagem automática e botão `Votar`.
- **Timers no servidor:** flags em `deploy/autostart.sh` desligam o freio de aba oculta; cadeia Hunt→RMT→Bola caiu de >15 min para ~35 s. CPU 15–45%.
- `fps.js` também perde o despertador de aba oculta (Worker bloqueado); só afeta aba oculta.
- ULTRA (`ultraSupplyTick`) fica como está (decisão do usuário).

## Próximos passos
1. Acompanhar CPU/memória do CT por um dia (`docker stats`, `OOMKilled`).
2. Validar troca real de hunt, captura e pedras; em PC comum (sem as flags) a aba oculta segue freada: avaliar timer via service worker.
3. Documentar OOM/cron no README; teste de janela estreita (opcional).
4. `docs/META_STUDY.md` está sem commit (decidir).

## Pendente do usuário
- Fechar a aba local do jogo (o MCP perdeu o grupo e não conseguiu fechar): a conta é a mesma do servidor, só uma sessão joga por vez.
- Se pedir desafio anti-robô (Turnstile), responder à mão.

## Armadilhas
Todas em `docs/BROWSER_QUIRKS.md` (leia antes de usar o MCP), incluindo a CSP de Worker.
