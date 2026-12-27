"""Catálogo de datos, versiones, control de calidad del grafo y costo de entrar y salir.

Se ejecuta después de `pipeline.build`, `pipeline.servicio` y `pipeline.bip`:

    python -m pipeline.catalogo

Escribe en web/data/:
  versiones.json   versión del feed, del grafo, de la demanda y del código (con huellas sha256)
  qa_grafo.json    reglas topológicas sobre el grafo de cada estación (NET-01)
  costos.json      costo de entrar y salir por estación y aporte de cada tipo de elemento
  diccionario.json variables publicadas: unidad, fuente, evidencia y método
"""
from __future__ import annotations

import csv
import hashlib
import heapq
import json
import math
import pickle
import statistics as st
import time
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
GTFS = RAIZ / "GTFS_20261114_v2"
WEB = RAIZ / "web" / "data"
MODOS = {1: "pasillo", 2: "escalera", 3: "pasillo_movil", 4: "mecanica", 5: "ascensor", 6: "torniquete", 7: "puerta_salida"}
VEL = {1: (0.3, 2.5), 3: (0.3, 3.0), 6: (0.05, 3.0), 7: (0.05, 3.0)}   # m/s plausibles por modo (horizontal)


def huella(rutas) -> str:
    h = hashlib.sha256()
    for r in sorted(rutas):
        h.update(r.name.encode())
        h.update(r.read_bytes())
    return h.hexdigest()[:16]


# --------------------------------------------------------------------- versiones
def versiones(red: dict) -> dict:
    fi = {}
    if (GTFS / "feed_info.txt").exists():
        with open(GTFS / "feed_info.txt", encoding="utf-8-sig") as f:
            fi = next(csv.DictReader(f), {})
    bip = {}
    if (WEB / "bip" / "meta.json").exists():
        m = json.loads((WEB / "bip" / "meta.json").read_text(encoding="utf-8"))
        bip = {"fechas": m.get("fechas") or m.get("dias"), "fuente": "Tablas de viajes DTPM (agregadas)"}
    return {
        "generado": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "feed": {
            "id": "gtfs-" + (fi.get("feed_version") or red.get("feed", {}).get("version", "")),
            "version": fi.get("feed_version") or red.get("feed", {}).get("version"),
            "publicador": fi.get("feed_publisher_name"),
            "vigencia": [fi.get("feed_start_date") or red.get("feed", {}).get("inicio"), fi.get("feed_end_date") or red.get("feed", {}).get("fin")],
            "sha256": huella(GTFS.glob("*.txt")) if GTFS.exists() else None,
            "evidencia": "PUBLICADO",
        },
        "grafo": {"id": "grafo-" + huella((WEB / "estaciones").glob("*.json")), "estaciones": len(red["estaciones"]), "evidencia": "MODELADO"},
        "servicio": {"id": "servicio-" + huella([WEB / "od.json", *(WEB / "servicio").glob("*.json")]), "evidencia": "MODELADO"},
        "demanda": {"id": "bip-" + huella((WEB / "bip").glob("*.json")) if (WEB / "bip").exists() else None, **bip, "evidencia": "OBSERVADO"},
        "codigo": {"id": "codigo-" + huella([*(RAIZ / "pipeline").glob("*.py"), *(RAIZ / "web" / "js").glob("*.js")])},
    }


# --------------------------------------------------------------------- QA del grafo
def qa_estacion(est: dict) -> list[dict]:
    out = []
    N = {n["id"]: n for n in est["nodos"]}
    eid = est["id"]

    def add(regla, sev, elem, detalle):
        qid = "Q-" + hashlib.sha1(f"{eid}|{regla}|{elem}".encode()).hexdigest()[:8]
        out.append({"id": qid, "estacion": eid, "regla": regla, "severidad": sev, "elemento": elem, "detalle": detalle, "estado": "nueva"})

    grado = defaultdict(int)
    for a in est["arcos"]:
        if a["de"] not in N or a["a"] not in N:
            add("arco_huerfano", "error", a["id"], "el arco apunta a un nodo inexistente")
            continue
        grado[a["de"]] += 1
        grado[a["a"]] += 1
        t, L = a.get("tiempo"), a.get("largo")
        if t is None:
            base = f"{L:.0f} m de largo" if L else "8 m supuestos"
            add("tiempo_faltante", "aviso", a["id"], f"sin traversal_time: se estima {max((L or 8) / 1.2, 1):.0f} s ({base} a 1,2 m/s)")
        elif t <= 0:
            add("tiempo_no_positivo", "error", a["id"], f"traversal_time = {t}")
        if L is not None and L <= 0:
            add("largo_cero", "aviso", a["id"], f"length = {L}")
        if t and L and a["modo"] in VEL:
            v = L / t
            lo, hi = VEL[a["modo"]]
            if not lo <= v <= hi:
                add("velocidad_implausible", "aviso", a["id"], f"{L:.0f} m en {t:.0f} s = {v:.2f} m/s ({MODOS[a['modo']]})")
    for n in est["nodos"]:
        if grado[n["id"]] == 0 and n.get("lt") != 0:   # los andenes (lt 0) se unen por parent_station, no por pathways
            add("nodo_aislado", "aviso", n["id"], "nodo sin arcos")
    # componentes débilmente conexos
    ady = defaultdict(set)
    for a in est["arcos"]:
        if a["de"] in N and a["a"] in N:
            ady[a["de"]].add(a["a"]); ady[a["a"]].add(a["de"])
    vistos, comps = set(), []
    for n in N:
        if n in vistos or grado[n] == 0:
            continue
        pila, comp = [n], []
        vistos.add(n)
        while pila:
            u = pila.pop(); comp.append(u)
            for v in ady[u]:
                if v not in vistos:
                    vistos.add(v); pila.append(v)
        comps.append(comp)
    if len(comps) > 1:
        comps.sort(key=len, reverse=True)
        for c in comps[1:]:
            add("componente_desconectado", "error", c[0], f"{len(c)} nodos sin conexión con el resto de la estación")
    # conectividad calle → andén, por separado para entrada y salida (perfil general)
    acc = est.get("accesibilidad") or {}
    for nid, r in acc.items():
        if r.get("entrada") is False:
            add("sin_entrada", "error", nid, "zona de embarque sin ruta desde la calle")
        if r.get("salida") is False:
            add("sin_salida", "error", nid, "zona de embarque sin ruta hacia la calle")
    return out


# --------------------------------------------------------------------- costo de entrar y salir
def _grafo(est, evitar):
    G = defaultdict(list)
    for a in est["arcos"]:
        if a["modo"] in evitar:
            continue
        t = a.get("tiempo")
        if t is None:                      # misma regla que servicio.grafo_estacion
            t = (a.get("largo") or 8.0) / 1.2
        t = max(float(t), 1.0)
        G[a["de"]].append((a["a"], t, a["modo"]))
        if a.get("bidir"):
            G[a["a"]].append((a["de"], t, a["modo"]))
    return G


def _dijkstra(G, o):
    dist, prev, pq = {o: 0}, {}, [(0, o)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u]:
            continue
        for v, t, m in G[u]:
            if d + t < dist.get(v, math.inf):
                dist[v] = d + t
                prev[v] = (u, m, t)
                heapq.heappush(pq, (d + t, v))
    return dist, prev


def costo_estacion(est):
    """Promedio, entre accesos, del mejor recorrido acceso → zona de embarque de cada andén, con aporte por modo."""
    accs = [n["id"] for n in est["nodos"] if n.get("lt") == 2]
    andenes = defaultdict(list)
    for n in est["nodos"]:
        if n.get("lt") == 4 and n.get("anden"):
            andenes[n["anden"]].append(n["id"])
    res = {}
    for clave, evitar in (("normal", set()), ("sin_escaleras", {2, 4})):
        G = _grafo(est, evitar)
        filas = []
        for a in accs:
            dist, prev = _dijkstra(G, a)
            for zs in andenes.values():
                z = min((z for z in zs if z in dist), key=lambda z: dist[z], default=None)
                if z is None:
                    continue
                c = defaultdict(float)
                u = z
                while u in prev:
                    p, m, t = prev[u]
                    c[MODOS.get(m, "otro")] += t
                    u = p
                filas.append((dist[z], c))
        if filas:
            res[clave] = {
                "entrada_s": round(st.mean(f[0] for f in filas), 1),
                "aporte_s": {k: round(st.mean(f[1].get(k, 0) for f in filas), 1) for k in MODOS.values() if any(f[1].get(k) for f in filas)},
            }
    return res


def costos(red, ests) -> dict:
    ids = [e["id"] for e in red["estaciones"]]
    entradas = salidas = None
    ndias = 5
    cache = RAIZ / "bip_cache.pkl"
    if cache.exists():
        ent_, sal_, *_ = pickle.loads(cache.read_bytes())
        entradas = ent_["laboral"][0].sum(axis=1) / ndias
        salidas = sal_["laboral"][0].sum(axis=1) / ndias
    filas = []
    for k, i in enumerate(ids):
        c = costo_estacion(ests[i])
        if "normal" not in c:
            continue
        m = next(e for e in red["estaciones"] if e["id"] == i)["metricas"]
        f = {"id": i, "profundidad_m": m.get("profundidad_m"), **c}
        if entradas is not None:
            f["entradas_dia"] = round(float(entradas[k]))
            f["salidas_dia"] = round(float(salidas[k]))
        filas.append(f)
    ref = sorted(f["normal"]["entrada_s"] for f in filas)[max(0, len(filas) // 10 - 1)]   # percentil 10
    for f in filas:
        e = f["normal"]["entrada_s"]
        if "entradas_dia" in f:
            personas = f["entradas_dia"] + f["salidas_dia"]
            f["horas_persona_dia"] = round(personas * e / 3600)          # supone salida ≈ entrada
            f["exceso_horas_dia"] = round(personas * max(0, e - ref) / 3600)
        if "sin_escaleras" in f:
            f["penalizacion_sin_escaleras_s"] = round(f["sin_escaleras"]["entrada_s"] - e, 1)
    prof = [(f["profundidad_m"], f["normal"]["entrada_s"]) for f in filas if f.get("profundidad_m") is not None]
    corr = None
    if len(prof) > 3:
        xs, ys = zip(*prof)
        mx, my = st.mean(xs), st.mean(ys)
        num = sum((x - mx) * (y - my) for x, y in prof)
        den = math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys))
        corr = round(abs(num / den), 2) if den else None
    return {
        "metodo": "Promedio simple, entre los accesos de cada estación, del recorrido más rápido desde el acceso hasta la zona de embarque de cada andén "
                  "(traversal_time del GTFS). La salida se supone igual a la entrada. Horas-persona = (entradas + salidas en día laboral) × tiempo. "
                  "Exceso = tiempo sobre una estación de referencia corta (percentil 10 de la red).",
        "evidencia": "MODELADO (tiempos) · OBSERVADO (personas, bip! abril 2026, promedio de 5 días laborales)",
        "referencia_s": ref,
        "correlacion_profundidad": corr,
        "limitaciones": [
            "Los tiempos usan velocidades supuestas del feed; no son mediciones en terreno.",
            "Los accesos pesan igual; no se ponderan por el uso real de cada acceso.",
            "No incluye esperas ni combinaciones internas.",
            "En el feed la escalera mecánica cuesta casi lo mismo que la fija, por lo que el reparto entre ambas es poco confiable.",
        ],
        "estaciones": filas,
    }


DICCIONARIO = [
    {"variable": "traversal_time", "descripcion": "Tiempo para recorrer un arco del pathway", "unidad": "s", "fuente": "GTFS pathways.txt", "evidencia": "PUBLICADO", "metodo": "Declarado por el feed; velocidades supuestas"},
    {"variable": "cota", "descripcion": "Altura estimada de cada nodo", "unidad": "m", "fuente": "levels.txt + stair_count", "evidencia": "ESTIMADO", "metodo": "Mínimos cuadrados sobre peldaños y level_index"},
    {"variable": "accesibilidad", "descripcion": "Ruta sin escaleras calle ↔ andén", "unidad": "completa / parcial / sin ruta", "fuente": "Grafo de la estación", "evidencia": "MODELADO", "metodo": "Camino más corto excluyendo modos 2 y 4"},
    {"variable": "espera_media", "descripcion": "Espera media en el andén", "unidad": "s", "fuente": "stop_times.txt, frequencies.txt", "evidencia": "MODELADO", "metodo": "E[g²] / 2E[g] sobre los intervalos programados (supone llegada aleatoria)"},
    {"variable": "tiempo_puerta_a_puerta", "descripcion": "Acceso de origen → acceso de destino", "unidad": "s", "fuente": "GTFS + pathways", "evidencia": "MODELADO", "metodo": "Dijkstra con líneas comunes; componentes: acceso, espera, viaje, transbordo, salida"},
    {"variable": "entradas", "descripcion": "Validaciones de entrada por media hora", "unidad": "personas", "fuente": "Tablas de viajes DTPM, abril 2026", "evidencia": "OBSERVADO", "metodo": "Agregado; día laboral = promedio de 5 días"},
    {"variable": "carga_tramo", "descripcion": "Pasajeros por tramo entre estaciones", "unidad": "personas/h", "fuente": "bip! + asignación", "evidencia": "ESTIMADO", "metodo": "Ruta más corta en el grafo (estación, línea); 120 s por tramo, 300 s por combinación"},
    {"variable": "personas_expuestas", "descripcion": "Personas que usan andenes que dependen de un equipo crítico", "unidad": "personas/día", "fuente": "bip! + accesibilidad", "evidencia": "ESTIMADO", "metodo": "Primer embarque y último desembarque por andén"},
    {"variable": "transito_3d", "descripcion": "Autos y buses animados en el 3D", "unidad": "—", "fuente": "OSM + shapes de buses", "evidencia": "SIMULADO", "metodo": "Ilustrativo; no representa flujos reales"},
    {"variable": "costo_entrar_salir", "descripcion": "Tiempo acceso → andén y horas-persona diarias", "unidad": "s · horas-persona/día", "fuente": "Pathways + bip!", "evidencia": "MODELADO", "metodo": "Ver costos.json"},
]


def sellar_version(sello: str):
    """Evita que el navegador mezcle archivos de versiones distintas (caché de GitHub Pages: 10 min).
    Agrega ?v=<sello> a la hoja de estilos y al punto de entrada, y un mapa de importación que
    redirige cada módulo de web/js a su URL sellada (las importaciones relativas se reescriben solas)."""
    import re
    idx = RAIZ / "web" / "index.html"
    s = idx.read_text(encoding="utf-8")
    s = re.sub(r'href="css/app\.css(\?v=[^"]*)?"', f'href="css/app.css?v={sello}"', s)
    s = re.sub(r'src="js/app\.js(\?v=[^"]*)?"', f'src="js/app.js?v={sello}"', s)
    mods = sorted(f.name for f in (RAIZ / "web" / "js").glob("*.js"))
    entradas = ',\n'.join(f'      "./js/{m}": "./js/{m}?v={sello}"' for m in mods if m != "app.js")
    bloque = ('  <script type="importmap">\n  {\n    "imports": {\n'
              '      "three": "./vendor/three/three.module.js",\n'
              '      "three/addons/": "./vendor/three/addons/",\n'
              '      "maplibre-gl": "./vendor/maplibre/maplibre-gl.mjs",\n'
              f'{entradas}\n    }}\n  }}\n  </script>')
    s = re.sub(r'  <script type="importmap">.*?</script>', lambda m: bloque, s, count=1, flags=re.S)
    idx.write_text(s, encoding="utf-8")


def main():
    red = json.loads((WEB / "red.json").read_text(encoding="utf-8"))
    ests = {e["id"]: json.loads((WEB / "estaciones" / f"{e['id']}.json").read_text(encoding="utf-8")) for e in red["estaciones"]}
    v = versiones(red)
    (WEB / "versiones.json").write_text(json.dumps(v, ensure_ascii=False, indent=1), encoding="utf-8")
    hall = [h for e in ests.values() for h in qa_estacion(e)]
    resumen = defaultdict(int)
    for h in hall:
        resumen[h["regla"]] += 1
    (WEB / "qa_grafo.json").write_text(json.dumps({"version_grafo": v["grafo"]["id"], "reglas": dict(resumen), "hallazgos": hall}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    c = costos(red, ests)
    c["versiones"] = {k: v[k]["id"] for k in ("feed", "grafo", "demanda")}
    (WEB / "costos.json").write_text(json.dumps(c, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (WEB / "diccionario.json").write_text(json.dumps(DICCIONARIO, ensure_ascii=False, indent=1), encoding="utf-8")
    sellar_version(v["codigo"]["id"].replace("codigo-", "")[:10])
    print(f"versiones: feed {v['feed']['id']} · {v['grafo']['id']}")
    print(f"QA del grafo: {len(hall)} hallazgos · {dict(resumen)}")
    print(f"costos: {len(c['estaciones'])} estaciones · referencia {c['referencia_s']} s · correlación con profundidad {c['correlacion_profundidad']}")


if __name__ == "__main__":
    main()
