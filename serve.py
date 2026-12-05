"""
Servidor local del visor (no requiere instalar nada además de Python).

    python serve.py            → http://localhost:8000
    python serve.py --port 8080 --no-browser

Fuerza los tipos MIME correctos para .js/.mjs (en Windows el registro a veces
los declara como text/plain y el navegador rechaza los módulos ES).
"""
import argparse
import functools
import http.server
import mimetypes
import socketserver
import webbrowser
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"

for ext, typ in {".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
                 ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm"}.items():
    mimetypes.add_type(typ, ext)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    if not (WEB / "data" / "red.json").exists():
        print("⚠  No existe web/data/red.json. Ejecuta primero:  python -m pipeline.build")
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", a.port), functools.partial(Handler, directory=str(WEB))) as srv:
        url = f"http://localhost:{a.port}/"
        print(f"Visor Pathways 3D en {url}   (Ctrl+C para detener)")
        if not a.no_browser:
            webbrowser.open(url)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            print("\nDetenido.")


if __name__ == "__main__":
    main()
