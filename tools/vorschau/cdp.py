"""Mini-CDP-Client ohne Zusatzpakete: Seite öffnen, JS ausführen, Bildschirmfoto (Handygröße)."""
import base64, json, os, socket, struct, sys, time, urllib.request

class WS:
    def __init__(self, url):
        host, rest = url[5:].split("/", 1)
        h, p = host.split(":")
        self.s = socket.create_connection((h, int(p)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.send(f"GET /{rest} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        buf = b""
        while b"\r\n\r\n" not in buf: buf += self.s.recv(1)
        self.id = 0
    def send(self, obj):
        data = json.dumps(obj).encode(); n = len(data); mask = os.urandom(4)
        hdr = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n) if n < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", n))
        self.s.send(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))
    def recv_exact(self, n):
        b = b""
        while len(b) < n: b += self.s.recv(n - len(b))
        return b
    def recv(self):
        msg = b""
        while True:
            h = self.recv_exact(2); n = h[1] & 127
            if n == 126: n = struct.unpack(">H", self.recv_exact(2))[0]
            elif n == 127: n = struct.unpack(">Q", self.recv_exact(8))[0]
            msg += self.recv_exact(n)
            if h[0] & 0x80: return json.loads(msg)
    def call(self, method, **params):
        self.id += 1; self.send({"id": self.id, "method": method, "params": params})
        while True:
            m = self.recv()
            if m.get("id") == self.id:
                if "error" in m: raise RuntimeError(m["error"])
                return m.get("result", {})

tab = json.load(urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:9333/json/new?about:blank", method="PUT")))
ws = WS(tab["webSocketDebuggerUrl"])
ws.call("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=2, mobile=True)
ws.call("Emulation.setUserAgentOverride", userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
ws.call("Runtime.enable")
ws.call("Network.setCacheDisabled", cacheDisabled=True)

def js(expr):
    r = ws.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
    if "exceptionDetails" in r: return "FEHLER: " + json.dumps(r["exceptionDetails"])[:300]
    return r["result"].get("value")

def shot(name, full=False):
    p = {"format": "png"}
    if full:
        h = js("document.documentElement.scrollHeight")
        p.update(captureBeyondViewport=True, clip={"x": 0, "y": 0, "width": 390, "height": h, "scale": 1})
    d = ws.call("Page.captureScreenshot", **p)
    open(name, "wb").write(base64.b64decode(d["data"]))

# Schritte aus der Datei: je Zeile "go URL", "wait s", "js CODE", "shot NAME [full]", "dark"/"light"
for line in open(sys.argv[1]):
    line = line.rstrip("\n")
    if not line or line.startswith("#"): continue
    cmd, _, arg = line.partition(" ")
    if cmd == "go": ws.call("Page.navigate", url=arg)
    elif cmd == "wait": time.sleep(float(arg))
    elif cmd == "js": print("js:", js(arg))
    elif cmd == "shot": a = arg.split(); shot(a[0], len(a) > 1)
    elif cmd in ("dark", "light"): ws.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": cmd}])
ws.call("Target.closeTarget", targetId=tab["id"]) if False else None
