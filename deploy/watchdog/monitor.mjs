#!/usr/bin/env node
// Monitor externo do PokeIdle (CT101): lê o status do vigia no CT104 e avisa no chat da Solas.
// Alerta só em: vigia parado, conta fora do ar/deslogada por >10 min, memória >92% do limite.
// Anti-spam: mesmo problema só reavisa depois de 3 h; mensagem de "voltou" quando normaliza.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { solasJson } from "/home/dev/projects/solas/scripts/solas-http.mjs";

const STATE = process.env.MONITOR_STATE ?? "/home/dev/.solas/pokeidle-monitor/state.json";
const TEST = process.argv.includes("--test");
const DOWN_MIN = 10, REPEAT_H = 3;
const now = Date.now() / 1000;
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { sent: {} };

const problems = {};
try {
  const raw = process.env.MONITOR_STATUS_FILE ? readFileSync(process.env.MONITOR_STATUS_FILE, "utf8") : execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "proxmox",
    "pct exec 104 -- cat /opt/pokeidle/deploy/watchdog/status.json"], { encoding: "utf8", timeout: 60000 });
  const s = JSON.parse(raw);
  if (now - s.ts > 300) problems.vigia = `O vigia do PokeIdle parou de atualizar há ${Math.round((now - s.ts) / 60)} min (container ou serviço fora do ar).`;
  if (s.incompleto_desde && now - s.incompleto_desde > 600) problems.janelas = `Só ${s.janelas} de 4 janelas do PokeIdle abertas há ${Math.round((now - s.incompleto_desde) / 60)} min.`;
  for (const a of s.accounts) {
    if (a.state === "sem_janela") problems[a.label] = `Conta ${a.label} sem janela aberta.`;
    else if (a.state !== "ok" && a.down_since && now - a.down_since > DOWN_MIN * 60)
      problems[a.label] = `Conta ${a.label} (${a.nick ?? "?"}) está "${a.state}" há ${Math.round((now - a.down_since) / 60)} min.` + (a.state === "deslogada" ? " Precisa logar de novo à mão." : "");
  }
  if (s.mem_mb && s.mem_max_mb && s.mem_mb / s.mem_max_mb > 0.92) problems.mem = `Memória do container em ${s.mem_mb}/${s.mem_max_mb} MB.`;
} catch (e) {
  problems.acesso = `Não consegui ler o status do vigia no CT104: ${String(e.message).split("\n")[0].slice(0, 120)}`;
}

// Publica direto no chat (sem LLM): rotina desligada de um passo "message", disparada na hora (POST /v1/routines + /run).
async function say(text) {
  await solasJson("/v1/routines", { method: "POST", body: { id: "pokeidle-alert", name: "Alerta PokeIdle", time: "00:00", days: [],
    date: "2099-01-01", enabled: false, steps: [{ type: "message", text: text.slice(0, 500) }] } });
  await solasJson("/v1/routines/run", { method: "POST", body: { id: "pokeidle-alert" } });
  await new Promise((r) => setTimeout(r, 1500));
}

const keys = Object.keys(problems);
const fresh = keys.filter((k) => !st.sent[k] || now - st.sent[k] > REPEAT_H * 3600);
const recovered = Object.keys(st.sent).filter((k) => !problems[k]);
if (process.argv.includes("--dry")) { console.log(JSON.stringify({ problems, fresh, recovered })); process.exit(0); }
if (TEST) { fresh.length = 0; fresh.push("teste"); problems.teste = "TESTE do monitor (ignore)."; }
if (fresh.length) {
  await say(`⚠️ PokeIdle: ${fresh.map((k) => problems[k]).join(" ")} O vigia já tenta recarregar sozinho; se persistir, olhe o CT104.`);
  if (!TEST) for (const k of fresh) st.sent[k] = now;
}
if (recovered.length && !fresh.length && !TEST) {
  await say(`✅ PokeIdle: voltou ao normal (${recovered.join(", ")}).`);
}
if (!TEST) {
  for (const k of recovered) delete st.sent[k];
  writeFileSync(STATE, JSON.stringify(st));
}
console.log(new Date().toISOString(), keys.length ? "problemas: " + keys.join(",") : "ok");
