# Vigia do PokeIdle (CT104)

Mantém as 4 contas sempre no ar **sem extensão, sem script na página e sem clicar no jogo**: só usa o protocolo DevTools do Chromium (`--remote-debugging-port=9222`, só dentro do container).

- `watch.py` + `cdp.py`: rodam dentro do container (`docker exec`, serviço `pokeidle-watchdog.service`). Recarga preventiva a cada 6 h por conta (escalonada em 1h30, uma por vez, mín. 20 min entre recargas), recarga imediata de aba morta (`Aw, Snap`, renderer sem resposta), recarga se o container passa de 85% da memória, e detecção de conta deslogada (`#tr-nick` ausente por >5 min). Grava `status.json`/`state.json` em `/watchdog` (volume `./watchdog`).
- `monitor.mjs`: roda no CT101 a cada 5 min (timer systemd), lê o status por `ssh proxmox` e avisa no chat da Solas se o vigia parar, uma conta ficar fora/deslogada >10 min ou faltarem janelas.
- Compose: volume `./watchdog:/watchdog`; `autostart.sh`: `--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1`; `.env`: `MEM_LIMIT=7000m` (CT com 8 GB).
- Instalar: copiar `pokeidle-watchdog.service` para `/etc/systemd/system/` no CT104 e `systemctl enable --now pokeidle-watchdog`.
- Ajustes por variável: `WD_RELOAD_EVERY`, `WD_STAGGER`, `WD_MIN_GAP`, `WD_MEM_HIGH`.

Aviso: o regulamento do jogo (§5) restringe automação; a recarga externa foi autorizada pelo dono das contas.
