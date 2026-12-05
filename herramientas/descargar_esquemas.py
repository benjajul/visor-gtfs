"""
Descarga los "esquemas de estación" (PDF isométricos) publicados por Metro.

Cada estación de combinación tiene un esquema por línea, con el código de esa
línea (Los Héroes = LH-HE → LH.pdf y HE.pdf). El script toma los códigos desde
web/data/red.json, busca el enlace en la página de la estación y guarda el PDF
en planos/<CODIGO>.pdf.

Uso (desde la carpeta del proyecto):
    python herramientas/descargar_esquemas.py LH-HE AG PZ-PZA
    python herramientas/descargar_esquemas.py --todas
"""
import argparse
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BASE = "https://www.metro.cl/el-viaje/estaciones/"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) pathways3d-local/1.0"}


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()


def descargar(codigo: str, destino: Path, forzar: bool) -> str:
    out = destino / f"{codigo}.pdf"
    if out.exists() and not forzar:
        return f"{codigo}: ya existe"
    html = get(f"{BASE}?estacion={codigo}").decode("utf-8", "replace")
    m = re.search(r"""["']([^"']*isometricas/[^"']+\.pdf)["']""", html)
    if not m:
        return f"{codigo}: la página no tiene esquema publicado"
    url = urllib.request.urljoin(BASE, m.group(1))
    pdf = get(url)
    if not pdf.startswith(b"%PDF"):
        return f"{codigo}: la respuesta no es un PDF ({url})"
    out.write_bytes(pdf)
    return f"{codigo}: {url.rsplit('/', 1)[-1]}  ({len(pdf)/1e6:.1f} MB)"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("estaciones", nargs="*", help="IDs de estación del GTFS (p. ej. LH-HE) o códigos de línea (LH)")
    ap.add_argument("--todas", action="store_true", help="todas las estaciones de web/data/red.json")
    ap.add_argument("--forzar", action="store_true", help="volver a descargar aunque exista")
    ap.add_argument("--destino", default=str(RAIZ / "planos"))
    a = ap.parse_args()

    ids = a.estaciones
    if a.todas:
        red = json.loads((RAIZ / "web" / "data" / "red.json").read_text(encoding="utf-8"))
        ids = [e["id"] for e in red["estaciones"]]
    if not ids:
        ap.print_help()
        return 1
    codigos = []
    for i in ids:
        for c in i.split("-"):
            if c and c not in codigos:
                codigos.append(c)
    destino = Path(a.destino)
    destino.mkdir(parents=True, exist_ok=True)
    for c in codigos:
        try:
            print(descargar(c, destino, a.forzar))
        except Exception as e:  # noqa: BLE001
            print(f"{c}: error {e}")
        time.sleep(1.0)  # no saturar el sitio de Metro
    return 0


if __name__ == "__main__":
    sys.exit(main())
