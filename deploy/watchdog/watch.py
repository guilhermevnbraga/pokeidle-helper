#!/usr/bin/env python3
"""Vigia do PokeIdle (roda DENTRO do container do Chromium, via `docker exec`).

Só usa o protocolo DevTools do navegador (Page.reload, métricas, eventos de queda); não injeta script
na página nem clica no jogo. Faz: recarga preventiva escalonada por conta, recarga imediata de aba
morta (Aw Snap/renderer sumido/travado) e grava /watchdog/status.json para o monitor externo.
"""
import json, os, subprocess, sys, time, traceback
import cdp

DIR = os.environ.get("WD_DIR", "/watchdog")
STATE, STATUS = f"{DIR}/state.json", f"{DIR}/status.json"
RELOAD_EVERY = int(os.environ.get("WD_RELOAD_EVERY", 6 * 3600))
STAGGER = int(os.environ.get("WD_STAGGER", 5400))
MIN_GAP = int(os.environ.get("WD_MIN_GAP", 1200))        # intervalo mínimo entre recargas de contas diferentes
MEM_HIGH = float(os.environ.get("WD_MEM_HIGH", 0.85))    # fração do limite do cgroup que força recarga
PROFILES = ["Default", "Conta2", "Conta3", "Conta4"]
GAME = "https://pokeidle.io/app"
LABELS = {}                                              # targetId -> nome da conta


def log(*a):
    print(time.strftime("%F %T"), "[wd]", *a, flush=True)


def load_state():
    try:
        return json.load(open(STATE))
    except Exception:
        return {"last_reload": {}, "reloads": {}}


def save(path, obj):
    tmp = path + ".tmp"
    json.dump(obj, open(tmp, "w"), indent=1)
    os.replace(tmp, path)


def cgroup_mem():
    try:
        cur = int(open("/sys/fs/cgroup/memory.current").read())
        mx = open("/sys/fs/cgroup/memory.max").read().strip()
        return cur, (None if mx == "max" else int(mx))
    except Exception:
        return None, None


class Watch:
    def __init__(self):
        self.st = load_state()
        self.acc = {}       # label -> dict de estado
        self.sess = {}      # targetId -> sessionId
        self.fail = {}      # targetId -> falhas consecutivas
        self.last_any_reload = 0
        self.ws = None

    # ---------- conexão ----------
    def connect(self):
        v = cdp.http_json("/json/version")
        self.ws = cdp.WS(v["webSocketDebuggerUrl"])
        self.ws.call("Target.setDiscoverTargets", {"discover": True})
        self.sess.clear()
        log("conectado ao navegador", v.get("Browser"))

    def targets(self):
        ts = [t for t in self.ws.call("Target.getTargets")["targetInfos"] if t["type"] == "page" and "pokeidle.io" in t["url"] or t["type"] == "page" and t["url"].startswith("chrome-error")]
        wins = {}
        for t in ts:
            try:
                wins[t["targetId"]] = self.ws.call("Browser.getWindowForTarget", {"targetId": t["targetId"]})["windowId"]
            except Exception:
                wins[t["targetId"]] = 10**9
        ts.sort(key=lambda t: (wins[t["targetId"]], t["targetId"]))
        for i, t in enumerate(ts):
            LABELS[t["targetId"]] = PROFILES[i] if len(ts) == len(PROFILES) else f"conta{i + 1}"
        return ts

    def session(self, tid):
        if tid not in self.sess:
            r = self.ws.call("Target.attachToTarget", {"targetId": tid, "flatten": True})
            self.sess[tid] = r["sessionId"]
            self.ws.call("Performance.enable", {}, session=self.sess[tid])
        return self.sess[tid]

    def metrics(self, tid):
        m = self.ws.call("Performance.getMetrics", {}, session=self.session(tid), timeout=8)["metrics"]
        return {x["name"]: x["value"] for x in m}

    def nick(self, tid):
        """Lê #tr-nick pelo DOM (leitura, sem script): None se o elemento não existe (deslogada/carregando)."""
        sess = self.session(tid)
        doc = self.ws.call("DOM.getDocument", {"depth": 0}, session=sess, timeout=8)["root"]["nodeId"]
        n = self.ws.call("DOM.querySelector", {"nodeId": doc, "selector": "#tr-nick"}, session=sess, timeout=8)["nodeId"]
        if not n:
            return None
        html = self.ws.call("DOM.getOuterHTML", {"nodeId": n}, session=sess, timeout=8)["outerHTML"]
        return "".join(html.split("<")[0:1] + [p.split(">", 1)[1] for p in html.split("<")[1:] if ">" in p]).strip() or "?"

    # ---------- recarga ----------
    def reload(self, t, why):
        tid, label = t["targetId"], LABELS.get(t["targetId"], t["targetId"][:6])
        log(f"recarregando {label}: {why}")
        ok = False
        try:
            self.ws.call("Page.reload", {"ignoreCache": False}, session=self.session(tid), timeout=15)
            ok = True
        except Exception as e:
            log(f"Page.reload falhou em {label}: {e}; tentando navegar")
            self.sess.pop(tid, None)
            try:
                self.ws.call("Target.activateTarget", {"targetId": tid})
                s = self.session(tid)
                self.ws.call("Page.navigate", {"url": GAME}, session=s, timeout=15)
                ok = True
            except Exception as e2:
                log(f"Page.navigate falhou em {label}: {e2}; tentando F5 pelo X")
                ok = self.f5(label)
        now = time.time()
        self.st["last_reload"][label] = now
        self.st["reloads"][label] = self.st["reloads"].get(label, 0) + 1
        self.st.setdefault("log", []).append({"t": int(now), "conta": label, "why": why, "ok": ok})
        self.st["log"] = self.st["log"][-100:]
        self.last_any_reload = now
        self.fail[tid] = 0
        self.sess.pop(tid, None)
        save(STATE, self.st)
        return ok

    def f5(self, label):
        env = dict(os.environ, DISPLAY=":1", XAUTHORITY="/config/.XDG/Xauthority")
        try:
            wids = subprocess.run(["xdotool", "search", "--class", "chromium"], env=env, capture_output=True, text=True).stdout.split()
            idx = PROFILES.index(label) if label in PROFILES else 0
            wid = wids[idx] if idx < len(wids) else wids[0]
            subprocess.run(["xdotool", "key", "--window", wid, "F5"], env=env, check=True, timeout=10)
            return True
        except Exception as e:
            log("F5 falhou:", e)
            return False

    # ---------- ciclo ----------
    def step(self, now):
        ts = self.targets()
        if len(ts) != len(PROFILES):   # navegador ainda subindo (ou janela perdida): não rotula nem recarrega nada
            self.incomplete_since = getattr(self, "incomplete_since", None) or now
            save(STATUS, {"ts": int(now), "janelas": len(ts), "incompleto_desde": int(self.incomplete_since), "accounts": [],
                          "last_reload": {}, "reloads": self.st["reloads"], "log": self.st.get("log", [])[-10:]})
            return
        self.incomplete_since = None
        seen = set()
        cur, mx = cgroup_mem()
        mem_pressure = bool(cur and mx and cur / mx > MEM_HIGH)
        for i, t in enumerate(ts):
            tid, label = t["targetId"], LABELS[t["targetId"]]
            seen.add(label)
            a = self.acc.setdefault(label, {"label": label, "first_ok": None, "script": None, "script_t": None, "stuck_since": None})
            self.st["last_reload"].setdefault(label, now - RELOAD_EVERY + (i + 1) * STAGGER)
            a["url"] = t["url"]
            a["target"] = tid[:8]
            # 1) vivo? (round-trip com o renderer, sem rodar nada na página)
            alive, m = True, None
            try:
                m = self.metrics(tid)
                self.fail[tid] = 0
            except Exception as e:
                self.fail[tid] = self.fail.get(tid, 0) + 1
                alive = False
                self.sess.pop(tid, None)
            crashed = any(e.get("method") in ("Target.targetCrashed", "Inspector.targetCrashed") and (e["params"].get("targetId") == tid or e.get("sessionId") == self.sess.get(tid)) for e in self.ws.events)
            if crashed or (not alive and self.fail[tid] >= 2):
                a["state"] = "recuperando"
                a["down_since"] = a.get("down_since") or now
                self.reload(t, "aba morta (Aw Snap/renderer sem resposta)")
                continue
            if not alive:
                continue
            # 2) login: fora de /app = deslogada ou erro de rede
            if not t["url"].startswith(GAME):
                a["state"] = "fora_do_jogo"
                a["down_since"] = a.get("down_since") or now
                if t["url"].startswith("chrome-error") and now - a.get("retry", 0) > 120:
                    a["retry"] = now
                    self.reload(t, "página de erro de rede")
                continue
            # 3) progresso: ScriptDuration deve crescer (o jogo roda JS o tempo todo)
            sd = m.get("ScriptDuration", 0)
            if a["script"] is not None and sd <= a["script"] + 1e-6 and now - a["script_t"] > 600:
                a["stuck_since"] = a.get("stuck_since") or now
            elif a["script"] is None or sd > a["script"] + 1e-6:
                a["stuck_since"] = None
            if a["script"] is None or sd > a["script"] + 1e-6 or now - a["script_t"] > 600:
                a["script"], a["script_t"] = sd, now
            if a.get("stuck_since") and now - a["stuck_since"] > 900:
                a["state"] = "recuperando"
                a["stuck_since"] = None
                self.reload(t, "sem progresso há 15 min")
                continue
            try:
                nk = self.nick(tid)
            except Exception:
                nk = a.get("nick")
            a["nick"] = nk
            if nk in (None, "—", "?", ""):
                a["nologin_since"] = a.get("nologin_since") or now
            else:
                a["nologin_since"] = None
            if a.get("nologin_since") and now - a["nologin_since"] > 300 and now - self.st["last_reload"][label] > 300:
                a["state"] = "deslogada"
                a["down_since"] = a.get("down_since") or a["nologin_since"]
                continue
            a["state"] = "ok"
            a["down_since"] = None
            a["heap_mb"] = round(m.get("JSHeapUsedSize", 0) / 1e6)
            # 4) recarga preventiva escalonada (uma por vez) ou por pressão de memória
            due = now >= self.st["last_reload"][label] + RELOAD_EVERY
            oldest = min((x for x in ts), key=lambda x: self.st["last_reload"].get(LABELS[x["targetId"]], 0)) is t
            if (due or (mem_pressure and oldest)) and now - self.last_any_reload > MIN_GAP:
                self.reload(t, "preventiva (6 h)" if due else f"memória do container em {cur // 2**20} MB")
                mem_pressure = False
        self.ws.events.clear()
        save(STATUS, {"ts": int(now), "janelas": len(ts), "mem_mb": cur and cur // 2**20, "mem_max_mb": mx and mx // 2**20,
                      "accounts": [self.acc[l] for l in PROFILES if l in self.acc], "last_reload": {k: int(v) for k, v in self.st["last_reload"].items()},
                      "reloads": self.st["reloads"], "log": self.st.get("log", [])[-10:]})

    def run(self):
        while True:
            try:
                if not self.ws:
                    self.connect()
                self.step(time.time())
                self.ws.pump(15)
            except (IOError, OSError, RuntimeError) as e:
                log("erro de conexão:", e)
                if self.ws:
                    self.ws.close()
                self.ws = None
                time.sleep(10)
            except Exception:
                log(traceback.format_exc())
                time.sleep(10)


if __name__ == "__main__":
    Watch().run()
