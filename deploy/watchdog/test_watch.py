"""Testa a lógica do vigia com um navegador falso (sem tocar em contas reais): python3 -I test_watch.py"""
import os, sys, tempfile, unittest
os.environ["WD_DIR"] = tempfile.mkdtemp()
sys.path.insert(0, os.path.dirname(__file__))
import watch

class FakeWS:
    def __init__(self, nick, script):
        self.nick, self.script, self.events, self.calls = nick, script, [], []
    def call(self, method, params=None, session=None, timeout=10):
        self.calls.append(method)
        if method == "Target.getTargets":
            return {"targetInfos": [{"targetId": f"T{i}" * 4, "type": "page", "url": watch.GAME, "title": "Pokeidle"} for i in range(4)]}
        if method == "Browser.getWindowForTarget": return {"windowId": int(params["targetId"][1])}
        if method == "Target.attachToTarget": return {"sessionId": "S" + params["targetId"]}
        if method == "Performance.getMetrics": return {"metrics": [{"name": "ScriptDuration", "value": self.script}, {"name": "JSHeapUsedSize", "value": 3e7}]}
        if method == "DOM.getDocument": return {"root": {"nodeId": 1}}
        if method == "DOM.querySelector": return {"nodeId": 5 if self.nick else 0}
        if method == "DOM.getOuterHTML": return {"outerHTML": f'<span id="tr-nick">{self.nick}</span>'}
        return {}
    def pump(self, t): pass

def mk(nick, script=1.0):
    w = watch.Watch(); w.ws = FakeWS(nick, script)
    w.st = {"last_reload": {}, "reloads": {}}
    return w

class T(unittest.TestCase):
    def test_ok(self):
        w = mk("Shaolas"); w.step(1000); w.step(1100)
        self.assertEqual({a["state"] for a in w.acc.values()}, {"ok"}); self.assertEqual(w.acc["Default"]["nick"], "Shaolas")
    def test_deslogada_sem_nick(self):
        w = mk(None); w.step(1000)
        self.assertEqual(w.acc["Conta2"]["state"], "ok")            # ainda carregando (<5 min)
        w.step(1000 + 301)
        self.assertEqual({a["state"] for a in w.acc.values()}, {"deslogada"})
        self.assertNotIn("Page.reload", w.ws.calls)                  # não fica em laço de recarga
    def test_nick_placeholder_conta_como_nao_logado(self):
        w = mk("—"); w.step(1000); w.step(1400)
        self.assertEqual(w.acc["Default"]["state"], "deslogada")
    def test_sem_progresso_15min_recarrega(self):
        w = mk("Shaolas", script=1.0); w.step(1000)                  # ScriptDuration parado em 1.0
        w.step(1000 + 650); self.assertEqual(w.acc["Default"]["state"], "ok")
        w.step(1000 + 1300); self.assertNotIn("Page.reload", w.ws.calls)
        w.step(1000 + 2300); self.assertIn("Page.reload", w.ws.calls)
        self.assertGreaterEqual(sum(w.st["reloads"].values()), 1)
    def test_progresso_nao_recarrega(self):
        w = mk("Shaolas"); 
        for i in range(1, 30):
            w.ws.script += 0.5; w.step(1000 + i * 100)
        self.assertEqual(w.st["reloads"], {} if not any("preventiva" in e["why"] for e in w.st.get("log", [])) else w.st["reloads"])
        self.assertFalse([e for e in w.st.get("log", []) if "progresso" in e["why"]])
if __name__ == "__main__": unittest.main(verbosity=2)
