"""
Descarga las calles de OpenStreetMap (con su sentido de tránsito) en un radio
de 330 m alrededor de cada estación y las guarda en web/data/calles/<ID>.json.
El visor 3D las usa para animar autos simulados en el sentido correcto.

Sin este paso el visor las consulta en vivo a Overpass al abrir cada estación.

Uso (desde la carpeta del proyecto):
    python herramientas/descargar_calles.py            # todas las estaciones
    python herramientas/descargar_calles.py SL LH-HE   # solo algunas
    python herramientas/descargar_calles.py --forzar   # volver a descargar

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
TIPOS = ("motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|"
         "tertiary|tertiary_link|unclassified|residential|living_street")


def sentido(t):
    o = str(t.get("oneway", "")).lower()
    if o in ("-1", "reverse"):
        return -1
    if o in ("yes", "true", "1"):
        return 1
    if o in ("no", "false", "reversible", "alternating"):
        return 0
    if t.get("junction") in ("roundabout", "circular"):
        return 1
    return 1 if t.get("highway", "").startswith("motorway") else 0


def consultar(lat, lon, radio):
    q = f'[out:json][timeout:60];way["highway"~"^({TIPOS})$"](around:{radio},{lat},{lon});out geom;'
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
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {})
        try:
            n = int(str(t.get("lanes", "0")).split(";")[0])
        except ValueError:
            n = 0
        out.append({"k": t.get("highway", "").replace("_link", ""), "o": sentido(t), "n": n,
                    "nom": t.get("name", ""),
                    "c": [[round(p["lat"], 6), round(p["lon"], 6)] for p in el["geometry"]]})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("estaciones", nargs="*")
    ap.add_argument("--radio", type=int, default=330)
    ap.add_argument("--forzar", action="store_true")
    a = ap.parse_args()
    red = json.loads((RAIZ / "web" / "data" / "red.json").read_text(encoding="utf-8"))
    dest = RAIZ / "web" / "data" / "calles"
    dest.mkdir(parents=True, exist_ok=True)
    ests = [e for e in red["estaciones"] if not a.estaciones or e["id"] in a.estaciones]
    for i, e in enumerate(ests, 1):
        f = dest / f"{e['id']}.json"
        if f.exists() and not a.forzar:
            print(f"[{i:3d}/{len(ests)}] {e['id']:10s} ya existe")
            continue
        # mismo centro que el círculo del visor 3D
        est = json.loads((RAIZ / "web" / "data" / "estaciones" / f"{e['id']}.json").read_text(encoding="utf-8"))
        pr = est.get("proyeccion") or {"lat0": e["geo"][0], "lon0": e["geo"][1]}
        try:
            c = simplificar(consultar(pr["lat0"], pr["lon0"], a.radio))
            f.write_text(json.dumps(c, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            n1 = sum(1 for x in c if x["o"])
            print(f"[{i:3d}/{len(ests)}] {e['id']:10s} {len(c):4d} calles ({n1} de un sentido)")
        except Exception as ex:  # noqa: BLE001
            print(f"[{i:3d}/{len(ests)}] {e['id']:10s} ERROR {ex}")
        time.sleep(1.5)   # cortesía con el servicio público


if __name__ == "__main__":
    main()
