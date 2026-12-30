"""Cliente CDP mínimo (só stdlib): HTTP /json + WebSocket do navegador. Sem tocar no conteúdo da página."""
import base64, json, os, socket, struct, urllib.request

HOST, PORT = "127.0.0.1", 9222


def http_json(path, timeout=5):
    with urllib.request.urlopen(f"http://{HOST}:{PORT}{path}", timeout=timeout) as r:
        return json.load(r)


class WS:
    def __init__(self, url, timeout=10):
        assert url.startswith("ws://")
        hostport, _, path = url[5:].partition("/")
        host, _, port = hostport.partition(":")
        self.s = socket.create_connection((host, int(port or 80)), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /{path} HTTP/1.1\r\nHost: {hostport}\r\nUpgrade: websocket\r\n"
                        f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            c = self.s.recv(4096)
            if not c:
                raise IOError("handshake fechado")
            buf += c
        if b" 101 " not in buf.split(b"\r\n", 1)[0]:
            raise IOError("handshake recusado: " + buf[:80].decode(errors="replace"))
        self.rest = buf.split(b"\r\n\r\n", 1)[1]
        self.next_id = 0
        self.events = []

    def _read(self, n):
        while len(self.rest) < n:
            c = self.s.recv(65536)
            if not c:
                raise IOError("conexão fechada")
            self.rest += c
        out, self.rest = self.rest[:n], self.rest[n:]
        return out

    def _frame(self):
        msg = b""
        while True:
            b1, b2 = self._read(2)
            op, n = b1 & 0x0F, b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            data = self._read(n)
            if op == 8:
                raise IOError("ws fechado")
            if op == 9:
                self._send(10, data)
                continue
            msg += data
            if b1 & 0x80:
                return msg

    def _send(self, op, data):
        mask = os.urandom(4)
        n = len(data)
        hdr = bytes([0x80 | op]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n) if n < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", n))
        self.s.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def call(self, method, params=None, session=None, timeout=10):
        self.next_id += 1
        mid = self.next_id
        msg = {"id": mid, "method": method, "params": params or {}}
        if session:
            msg["sessionId"] = session
        self.s.settimeout(timeout)
        self._send(1, json.dumps(msg).encode())
        while True:
            m = json.loads(self._frame())
            if m.get("id") == mid:
                if "error" in m:
                    raise RuntimeError(f"{method}: {m['error'].get('message')}")
                return m.get("result", {})
            if "method" in m:
                self.events.append(m)

    def pump(self, timeout):
        """Lê eventos pendentes por até `timeout` s (sem enviar nada)."""
        self.s.settimeout(timeout)
        try:
            while True:
                m = json.loads(self._frame())
                if "method" in m:
                    self.events.append(m)
                self.s.settimeout(0.2)
        except (socket.timeout, TimeoutError):
            return

    def close(self):
        try:
            self.s.close()
        except OSError:
            pass
