"""
Descarga los edificios y los árboles de OpenStreetMap en un radio de 300 m alrededor
de cada estación y los guarda en web/data/edificios/<ID>.json y web/data/arboles/<ID>.json
para el visor 3D (los árboles se usan en el paisaje «Realista»).

Sin este paso el visor igual muestra los edificios, consultándolos en vivo a
Overpass cada vez que se abre una estación. Con los archivos locales carga más
rápido, funciona sin conexión y no recarga el servicio público.

Uso (desde la carpeta del proyecto):
    python herramientas/descargar_edificios.py            # todas las estaciones
    python herramientas/descargar_edificios.py BA-BQ LVA  # solo algunas
    python herramientas/descargar_edificios.py --forzar   # volver a descargar
    python herramientas/descargar_edificios.py --sin-arboles  # solo edificios

Datos © colaboradores de OpenStreetMap (ODbL).
"""
import argparse
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
UA = {"User-Agent": "pathways3d-local/1.0 (visor GTFS pathways Metro de Santiago)"}


def _num(v):
    try:
        return float(str(v).replace(",", ".").replace("m", "").strip())
    except (TypeError, ValueError):
        return 0.0


def altura(t):
    h = _num(t.get("height"))
    if h > 0:
        return h
    n = _num(t.get("building:levels"))
    return n * 3.2 if n > 0 else (4.0 if t.get("building") == "roof" else 7.0)


def minimo(t):
    h = _num(t.get("min_height"))
    if h > 0:
        return h
    n = _num(t.get("building:min_level"))
    return n * 3.2 if n > 0 else 0.0


def consultar(lat, lon, radio, q=None):
    q = q or (f'[out:json][timeout:60];(way["building"](around:{radio},{lat},{lon});'
              f'relation["building"](around:{radio},{lat},{lon}););out geom;')
    data = urllib.parse.urlencode({"data": q}).encode()
    ultimo = None
    for url in OVERPASS:
        for intento in range(3):
            try:
                req = urllib.request.Request(url, data=data, headers=UA)
                with urllib.request.urlopen(req, timeout=90) as r:
                    return json.loads(r.read().decode("utf-8"))
            except Exception as e:  # noqa: BLE001
                ultimo = e
                time.sleep(4 * (intento + 1))
    raise RuntimeError(ultimo)


def simplificar(js):
    out = []
    for el in js.get("elements", []):
        t = el.get("tags", {})
        geoms = []
        if el["type"] == "way" and el.get("geometry"):
            geoms = [el["geometry"]]
        elif el["type"] == "relation":
            geoms = [m["geometry"] for m in el.get("members", []) if m.get("role") == "outer" and m.get("geometry")]
        for g in geoms:
            out.append({"h": round(altura(t), 1), "m": round(minimo(t), 1),
                        "c": [[round(p["lat"], 6), round(p["lon"], 6)] for p in g]})
    return out


def arboles(lat, lon, radio):
    """Árboles sueltos (natural=tree) e hileras (natural=tree_row, un árbol cada ~9 m): [lat, lon, altura]."""
    q = (f'[out:json][timeout:60];(node["natural"="tree"](around:{radio},{lat},{lon});'
         f'way["natural"="tree_row"](around:{radio},{lat},{lon}););out geom;')
    out = []
    for el in consultar(lat, lon, radio, q).get("elements", []):
        if el["type"] == "node":
            out.append([round(el["lat"], 6), round(el["lon"], 6), round(_num(el.get("tags", {}).get("height")), 1)])
        elif el["type"] == "way" and el.get("geometry"):
            g = el["geometry"]
            for a, b in zip(g, g[1:]):
                d = ((b["lat"] - a["lat"]) * 111000) ** 2 + ((b["lon"] - a["lon"]) * 93000) ** 2
                n = max(1, round(d ** 0.5 / 9))
                for k in range(n):
                    out.append([round(a["lat"] + (b["lat"] - a["lat"]) * k / n, 6),
                                round(a["lon"] + (b["lon"] - a["lon"]) * k / n, 6), 0])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("estaciones", nargs="*")
    ap.add_argument("--radio", type=int, default=300)
    ap.add_argument("--forzar", action="store_true")
    ap.add_argument("--sin-arboles", action="store_true")
    a = ap.parse_args()
    red = json.loads((RAIZ / "web" / "data" / "red.json").read_text(encoding="utf-8"))
    dest = RAIZ / "web" / "data" / "edificios"
    dest.mkdir(parents=True, exist_ok=True)
    dest_arb = RAIZ / "web" / "data" / "arboles"
    dest_arb.mkdir(parents=True, exist_ok=True)
    ests = [e for e in red["estaciones"] if not a.estaciones or e["id"] in a.estaciones]
    for i, e in enumerate(ests, 1):
        f = dest / f"{e['id']}.json"
        fa = dest_arb / f"{e['id']}.json"
        if not a.sin_arboles and (not fa.exists() or a.forzar):
            try:
                t = arboles(e["geo"][0], e["geo"][1], a.radio)
                fa.write_text(json.dumps(t, separators=(",", ":")), encoding="utf-8")
                print(f"[{i:3d}/{len(ests)}] {e['id']:10s} {len(t):4d} árboles")
            except Exception as ex:  # noqa: BLE001
                print(f"[{i:3d}/{len(ests)}] {e['id']:10s} ERROR árboles {ex}")
            time.sleep(1.5)
        if f.exists() and not a.forzar:
            print(f"[{i:3d}/{len(ests)}] {e['id']:10s} edificios ya existen")
            continue
        try:
            b = simplificar(consultar(e["geo"][0], e["geo"][1], a.radio))
            f.write_text(json.dumps(b, separators=(",", ":")), encoding="utf-8")
            print(f"[{i:3d}/{len(ests)}] {e['id']:10s} {len(b):4d} edificios")
        except Exception as ex:  # noqa: BLE001
            print(f"[{i:3d}/{len(ests)}] {e['id']:10s} ERROR {ex}")
        time.sleep(1.5)   # cortesía con el servicio público


if __name__ == "__main__":
    main()
