"""
Capa de servicio: combina los pathways con los horarios del GTFS.

Calcula, a partir de los JSON de estación ya generados por build.py y de
stop_times / frequencies / trips / routes / stops:

  1. Espera media en cada andén por período (trenes que paran ahí).
  2. Tiempo "puerta a tren": acceso → andén (caminata) + espera, normal y sin escaleras.
  3. Transbordos simulados entre andenes de una misma estación → simulado/transfers.txt
     (NO OFICIAL: solo para cálculo de tiempos).
  4. Paraderos de bus a ≤ 150 m de cada acceso, con recorridos y frecuencias.
  5. Matriz origen-destino entre estaciones, normal y sin escaleras (accesibilidad
     de punta a punta), incluyendo esperas y transbordos.

Uso:  python -m pipeline.servicio            (después de python -m pipeline.build)
"""
from __future__ import annotations

import csv
import heapq
import json
import math
import statistics
import time
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
GTFS = RAIZ / "GTFS_20261114_v2"
WEB = RAIZ / "web" / "data"
SIM = RAIZ / "simulado"

ESCALERAS = {2, 4}
RADIO_BUS = 150.0          # m desde el acceso
VEL_CAMINATA = 1.2         # m/s en la calle
DESVIO = 1.3               # factor recorrido real / línea recta

# Períodos de referencia (servicio de lunes a jueves, LJ, para Metro; L para buses)
PERIODOS = {
    "punta_manana": ("Punta mañana", 7 * 3600, 9 * 3600),
    "valle": ("Valle", 10 * 3600, 17 * 3600),
    "punta_tarde": ("Punta tarde", 18 * 3600, 20 * 3600),
    "noche": ("Noche", 21 * 3600, 23 * 3600),
}
SERV_METRO = "LJ"
SERV_BUS = "L"


def seg(h: str) -> int:
    a, b, c = (int(x) for x in h.strip().split(":"))
    return a * 3600 + b * 60 + c


def leer(nombre):
    with open(GTFS / nombre, encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)


def periodo_de(t: int):
    for k, (_, a, b) in PERIODOS.items():
        if a <= t < b:
            return k
    return None


# --------------------------------------------------------------------- grafo de estación
def grafo_estacion(est: dict):
    """Listas de adyacencia (normal y sin escaleras) con tiempos en segundos."""
    adj = defaultdict(list)
    for a in est["arcos"]:
        t = a.get("tiempo")
        if t is None:
            t = (a.get("largo") or 8.0) / 1.2
        t = max(float(t), 1.0)
        adj[a["de"]].append((a["a"], t, a["modo"]))
        if a.get("bidir"):
            adj[a["a"]].append((a["de"], t, a["modo"]))
    return adj


def dijkstra(adj, fuentes, sin_escaleras=False):
    dist = {s: 0.0 for s in fuentes}
    pq = [(0.0, s) for s in fuentes]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, math.inf):
            continue
        for v, c, m in adj.get(u, ()):
            if sin_escaleras and m in ESCALERAS:
                continue
            nd = d + c
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                heapq.heappush(pq, (nd, v))
    return dist


def invertir(adj):
    r = defaultdict(list)
    for u, l in adj.items():
        for v, c, m in l:
            r[v].append((u, c, m))
    return r


def tiempos_estacion(est: dict):
    """Acceso→andén, andén→acceso y andén→andén (normal y sin escaleras)."""
    adj = grafo_estacion(est)
    radj = invertir(adj)
    accesos = [n for n in est["nodos"] if n["cat"] == "acceso"]
    # nodos de cada andén: el andén y sus zonas de embarque
    nodos_anden = defaultdict(set)
    for n in est["nodos"]:
        if n["cat"] == "anden":
            nodos_anden[n["id"]].add(n["id"])
        elif n["cat"] == "embarque" and n.get("anden"):
            nodos_anden[n["anden"]].add(n["id"])
    andenes = sorted(nodos_anden)

    def mejor(dist, ids):
        v = [dist[i] for i in ids if i in dist]
        return round(min(v)) if v else None

    acc_and, and_acc, transb = [], [], []
    for a in accesos:
        for se in (False, True):
            d_in = dijkstra(adj, [a["id"]], se)
            d_out = dijkstra(radj, [a["id"]], se)
            for p in andenes:
                acc_and.append((a["id"], p, se, mejor(d_in, nodos_anden[p])))
                and_acc.append((p, a["id"], se, mejor(d_out, nodos_anden[p])))
    for p in andenes:
        for se in (False, True):
            d = dijkstra(adj, list(nodos_anden[p]), se)
            for q in andenes:
                if q != p:
                    transb.append((p, q, se, mejor(d, nodos_anden[q])))

    def tabla(filas, k1, k2):
        out = defaultdict(dict)
        for x, y, se, t in filas:
            out[(x, y)]["sin_escaleras" if se else "normal"] = t
        return [{k1: x, k2: y, **v} for (x, y), v in out.items()]

    return {
        "accesos": [{"id": a["id"], "nombre": a.get("nombre"), "geo": a.get("geo")} for a in accesos],
        "andenes": andenes,
        "acceso_anden": tabla(acc_and, "acceso", "anden"),
        "anden_acceso": tabla(and_acc, "anden", "acceso"),
        "transbordos": tabla(transb, "de", "a"),
    }


# --------------------------------------------------------------------- horarios Metro
def cargar_metro(andenes_validos: set):
    routes = {r["route_id"]: r for r in leer("routes.txt")}
    metro_routes = {k for k, r in routes.items() if r["route_type"] == "1"}
    trips = {t["trip_id"]: t for t in leer("trips.txt") if t["route_id"] in metro_routes}
    # Día laboral de referencia: L1, L2, L4 y L5 tienen servicio LJ (lun-jue) y V;
    # L3, L4A y L6 usan L (lun-vie). Se toma LJ si la línea lo tiene, si no L.
    servicios = defaultdict(set)
    for t in trips.values():
        servicios[t["route_id"]].add(t["service_id"])
    laboral = {r: (SERV_METRO if SERV_METRO in sv else "L") for r, sv in servicios.items()}
    paradas = defaultdict(list)          # trip → [(seq, stop, arr, dep)]
    for r in leer("stop_times.txt"):
        if r["trip_id"] in trips:
            paradas[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], seg(r["arrival_time"]), seg(r["departure_time"])))
    salidas = defaultdict(list)          # andén → [t]  (todos los trenes, servicio laboral)
    sal_patron = defaultdict(list)       # (patrón, andén) → [t]
    corridas = defaultdict(list)         # (patrón, i) → [s]  tramo i→i+1 del patrón
    detenciones = defaultdict(list)      # (patrón, i) → [s]  tiempo detenido en la parada i
    patrones = {}                        # patrón → tupla de andenes
    linea_de = {}
    for tid, lst in paradas.items():
        t = trips[tid]
        lst.sort()
        for _, s, _, dep in lst:
            linea_de[s] = t["route_id"]
        if t["service_id"] != laboral[t["route_id"]]:
            continue
        seq = tuple(x[1] for x in lst)
        k = patrones.setdefault(seq, len(patrones)) if seq not in patrones else patrones[seq]
        for _, s, _, dep in lst:
            salidas[s].append(dep)
            sal_patron[(k, s)].append(dep)
        # tramo i = salida de i → salida de i+1 (incluye la detención en i+1);
        # la detención se descuenta en el andén de destino del viaje.
        for i, ((_, _, _, dp), (_, _, aq, dq)) in enumerate(zip(lst, lst[1:])):
            if dq > dp:
                corridas[(k, i)].append(dq - dp)
                detenciones[(k, i + 1)].append(max(dq - aq, 0))

    def espera_de(ts):
        ts = sorted(ts)
        res = {}
        for kk, (_, a, b) in PERIODOS.items():
            g = [y - x for x, y in zip(ts, ts[1:]) if a <= x < b and y > x]
            if g:
                res[kk] = {"intervalo_s": round(sum(g) / len(g)),
                           "espera_s": round(sum(x * x for x in g) / (2 * sum(g))),
                           "trenes": len(g) + 1}
        return res

    esperas = {p: espera_de(ts) for p, ts in salidas.items()}
    esperas_patron = {kp: espera_de(ts) for kp, ts in sal_patron.items()}
    seqs = {k: seq for seq, k in patrones.items()}
    red_patrones = {k: {"andenes": seqs[k],
                        "tramos": [round(statistics.median(corridas[(k, i)])) if corridas.get((k, i)) else None
                                   for i in range(len(seqs[k]) - 1)],
                        "detencion": [round(statistics.median(detenciones[(k, i)])) if detenciones.get((k, i)) else 0
                                      for i in range(len(seqs[k]))]}
                    for k in seqs}
    return esperas, esperas_patron, red_patrones, linea_de, {k: routes[k] for k in metro_routes}


# --------------------------------------------------------------------- buses
def cargar_buses():
    routes = {r["route_id"]: r for r in leer("routes.txt") if r["route_type"] == "3"}
    trips = {t["trip_id"]: t for t in leer("trips.txt") if t["route_id"] in routes}
    # frecuencia por recorrido y sentido (servicio L)
    frec = defaultdict(lambda: defaultdict(list))
    for f in leer("frequencies.txt"):
        t = trips.get(f["trip_id"])
        if not t or t["service_id"] != SERV_BUS:
            continue
        a, b, h = seg(f["start_time"]), seg(f["end_time"]), int(f["headway_secs"])
        for k, (_, pa, pb) in PERIODOS.items():
            if a < pb and b > pa:
                frec[(t["route_id"], t["direction_id"])][k].append(h)
    intervalos = {k: {p: min(v) for p, v in d.items()} for k, d in frec.items()}
    # qué recorridos (y sentido) pasan por cada paradero
    por_paradero = defaultdict(set)
    vistos = set()
    for r in leer("stop_times.txt"):
        t = trips.get(r["trip_id"])
        if not t:
            continue
        clave = (r["stop_id"], t["route_id"], t["direction_id"])
        if clave not in vistos:
            vistos.add(clave)
            por_paradero[r["stop_id"]].add((t["route_id"], t["direction_id"], t["trip_headsign"]))
    paraderos = {s["stop_id"]: s for s in leer("stops.txt") if s["stop_id"] in por_paradero}
    return routes, intervalos, por_paradero, paraderos


def buses_cercanos(accesos, routes, intervalos, por_paradero, paraderos, idx):
    out = {}
    for a in accesos:
        if not a.get("geo"):
            continue
        la, lo = a["geo"]
        kx = 111320 * math.cos(math.radians(la))
        for sid in idx.cerca(la, lo):
            s = paraderos[sid]
            d = math.hypot((float(s["stop_lat"]) - la) * 110540, (float(s["stop_lon"]) - lo) * kx)
            if d > RADIO_BUS:
                continue
            prev = out.get(sid)
            if prev and prev["dist_m"] <= d:
                continue
            recs = []
            for rid, dirid, head in sorted(por_paradero[sid]):
                r = routes[rid]
                recs.append({"id": rid, "nombre": r.get("route_short_name") or rid, "destino": head,
                             "color": "#" + (r.get("route_color") or "888888"),
                             "intervalo_s": intervalos.get((rid, dirid), {})})
            out[sid] = {"id": sid, "nombre": s["stop_name"], "geo": [float(s["stop_lat"]), float(s["stop_lon"])],
                        "acceso": a["id"], "dist_m": round(d),
                        "caminata_s": round(d * DESVIO / VEL_CAMINATA),
                        "accesible": s.get("wheelchair_boarding") == "1", "recorridos": recs}
    return sorted(out.values(), key=lambda x: x["dist_m"])


class Rejilla:
    def __init__(self, paraderos, celda=0.003):
        self.c = celda
        self.g = defaultdict(list)
        for sid, s in paraderos.items():
            self.g[(int(float(s["stop_lat"]) / celda), int(float(s["stop_lon"]) / celda))].append(sid)

    def cerca(self, la, lo):
        i, j = int(la / self.c), int(lo / self.c)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                yield from self.g.get((i + di, j + dj), ())


# --------------------------------------------------------------------- trazados de bus (tránsito simulado)
RADIO_TRAZADO = 300.0      # mismo círculo que el mapa y los edificios del visor 3D


def cargar_shapes_bus(routes):
    """Shape más usado por recorrido y sentido (servicio L), con sus puntos."""
    uso = defaultdict(lambda: defaultdict(int))
    cabecera = {}
    for t in leer("trips.txt"):
        if t["route_id"] in routes and t.get("shape_id"):
            clave = (t["route_id"], t["direction_id"])
            uso[clave][t["shape_id"]] += 2 if t["service_id"] == SERV_BUS else 1
            cabecera.setdefault((clave, t["shape_id"]), t.get("trip_headsign", ""))
    elegido = {k: max(v, key=v.get) for k, v in uso.items()}
    necesarios = set(elegido.values())
    pts = defaultdict(list)
    for r in leer("shapes.txt"):
        if r["shape_id"] in necesarios:
            pts[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
    shapes = []
    for (rid, d), sid in elegido.items():
        p = sorted(pts.get(sid, []))
        if len(p) < 2:
            continue
        la = [x[1] for x in p]; lo = [x[2] for x in p]
        shapes.append({"route": rid, "dir": d, "headsign": cabecera.get(((rid, d), sid), ""),
                       "pts": [(x[1], x[2]) for x in p],
                       "bbox": (min(la), max(la), min(lo), max(lo))})
    return shapes


def _recortar(xy, R):
    """Parte una polilínea (metros locales) en tramos dentro del círculo de radio R."""
    def dentro(p):
        return p[0] * p[0] + p[1] * p[1] <= R * R

    def cortes(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        A = dx * dx + dy * dy
        if A == 0:
            return []
        B = 2 * (a[0] * dx + a[1] * dy)
        C = a[0] * a[0] + a[1] * a[1] - R * R
        D = B * B - 4 * A * C
        if D < 0:
            return []
        r = math.sqrt(D)
        return sorted(t for t in ((-B - r) / (2 * A), (-B + r) / (2 * A)) if 0 < t < 1)

    tramos, cur = [], []
    for i in range(len(xy) - 1):
        a, b = xy[i], xy[i + 1]
        if dentro(a) and not cur:
            cur = [a]
        ts = cortes(a, b)
        for t in ts:
            q = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            if cur:
                cur.append(q); tramos.append(cur); cur = []
            else:
                cur = [q]
        if cur:
            cur.append(b)
    if cur:
        tramos.append(cur)
    return [t for t in tramos if len(t) >= 2]


def trazados_estacion(lat0, lon0, shapes, routes, intervalos):
    kx = 111320 * math.cos(math.radians(lat0)); ky = 110540.0
    dla, dlo = RADIO_TRAZADO / ky, RADIO_TRAZADO / kx
    out = []
    for s in shapes:
        a, b, c, d = s["bbox"]
        if a > lat0 + dla or b < lat0 - dla or c > lon0 + dlo or d < lon0 - dlo:
            continue
        xy = [((lo - lon0) * kx, (la - lat0) * ky) for la, lo in s["pts"]]
        for tramo in _recortar(xy, RADIO_TRAZADO):
            L = sum(math.dist(p, q) for p, q in zip(tramo, tramo[1:]))
            if L < 60:
                continue
            limpio = [tramo[0]]
            for p in tramo[1:-1]:
                if math.dist(p, limpio[-1]) >= 3:
                    limpio.append(p)
            limpio.append(tramo[-1])
            r = routes[s["route"]]
            out.append({"r": r.get("route_short_name") or s["route"], "d": s["headsign"],
                        "col": "#" + (r.get("route_color") or "888888"),
                        "h": intervalos.get((s["route"], s["dir"]), {}), "L": round(L),
                        "c": [[round(lat0 + y / ky, 6), round(lon0 + x / kx, 6)] for x, y in limpio]})
    return out


# --------------------------------------------------------------------- matriz OD
def matriz_od(estaciones, tiempos, esperas, esperas_patron, patrones, periodo, sin_escaleras):
    """Tiempo puerta a puerta (acceso→acceso) entre estaciones.

    Modelo de frecuencias con "líneas comunes": para viajar del andén p al
    andén q sin bajarse, sirven todos los patrones de detención (local, Ruta
    Roja, Ruta Verde, servicios cortos) que paran en ambos. La espera es la
    del andén con todos los trenes, escalada por la fracción de trenes que
    sirven ese par en el período; el tiempo a bordo es el del patrón más rápido.
    Nodos: ('P', andén) esperando, ('B', andén) recién bajado del tren.
    """
    clave = "sin_escaleras" if sin_escaleras else "normal"
    entrada = defaultdict(dict)
    salida = defaultdict(dict)
    adj = defaultdict(list)
    for eid, tt in tiempos.items():
        for r in tt["acceso_anden"]:
            t = r.get(clave)
            if t is not None:
                entrada[eid][r["anden"]] = min(t, entrada[eid].get(r["anden"], math.inf))
        for r in tt["anden_acceso"]:
            t = r.get(clave)
            if t is not None:
                salida[eid][r["anden"]] = min(t, salida[eid].get(r["anden"], math.inf))
        for r in tt["transbordos"]:
            t = r.get(clave)
            if t is not None:
                adj[("B", r["de"])].append((("P", r["a"]), t))
    # pares (p, q) servidos sin bajarse: trenes que los sirven y tiempo a bordo
    servicio_par = defaultdict(lambda: [0, math.inf])
    for k, pat in patrones.items():
        seq, tr = pat["andenes"], pat["tramos"]
        for i, p in enumerate(seq):
            n = esperas_patron.get((k, p), {}).get(periodo, {}).get("trenes", 0)
            if not n:
                continue
            acum = 0.0
            for j in range(i + 1, len(seq)):
                if tr[j - 1] is None:
                    break
                acum += tr[j - 1]
                sp = servicio_par[(p, seq[j])]
                sp[0] += n
                sp[1] = min(sp[1], acum - pat["detencion"][j])
    for (p, q), (n, t) in servicio_par.items():
        info = esperas.get(p, {}).get(periodo)
        if not info or t == math.inf:
            continue
        e = min(info["espera_s"] * info["trenes"] / n, 1800)
        adj[("P", p)].append((("B", q), e + t, e, t))
    ids = [e["id"] for e in estaciones]
    res = {}
    comp = {}
    # componentes por nodo: [acceso, espera inicial, viaje, transbordo (caminata + espera), salida, n_transbordos]
    for o in ids:
        dist = {}
        lab = {}
        pq = []
        for p, t in entrada.get(o, {}).items():
            dist[("P", p)] = t
            lab[("P", p)] = (t, 0, 0, 0, 0, 0)
            pq.append((t, ("P", p)))
        heapq.heapify(pq)
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, math.inf):
                continue
            for arco in adj.get(u, ()):
                v, c = arco[0], arco[1]
                if d + c < dist.get(v, math.inf):
                    dist[v] = d + c
                    a_, e_, vj, tr, sa, n = lab[u]
                    if len(arco) == 4:          # tramo en tren: espera + viaje
                        if n:                   # espera después de un transbordo
                            tr += arco[2]
                        else:
                            e_ += arco[2]
                        vj += arco[3]
                    else:                       # caminata de transbordo entre andenes
                        tr += c
                        n += 1
                    lab[v] = (a_, e_, vj, tr, sa, n)
                    heapq.heappush(pq, (d + c, v))
        fila = []
        fc = []
        for dd in ids:
            if dd == o:
                fila.append(0)
                fc.append([0, 0, 0, 0, 0, 0])
                continue
            best, bl = math.inf, None
            for p, ts in salida.get(dd, {}).items():
                v = dist.get(("B", p))
                if v is not None and v + ts < best:
                    best = v + ts
                    a_, e_, vj, tr, sa, n = lab[("B", p)]
                    bl = [round(a_), round(e_), round(vj), round(tr), round(ts), n]
            fila.append(None if best == math.inf else round(best))
            fc.append(bl)
        res[o] = fila
        comp[o] = fc
    return ids, res, comp


# --------------------------------------------------------------------- main
def main(gtfs: Path | None = None, web: Path | None = None):
    global GTFS, WEB
    if gtfs:
        GTFS = Path(gtfs)
    if web:
        WEB = Path(web)
    t0 = time.time()
    red = json.loads((WEB / "red.json").read_text(encoding="utf-8"))
    estaciones = red["estaciones"]
    tiempos = {}
    for e in estaciones:
        est = json.loads((WEB / "estaciones" / f"{e['id']}.json").read_text(encoding="utf-8"))
        tiempos[e["id"]] = tiempos_estacion(est)
    andenes = {p for tt in tiempos.values() for p in tt["andenes"]}
    print(f"  pathways: {len(tiempos)} estaciones, {len(andenes)} andenes")

    esperas, esperas_patron, patrones, linea_de, _ = cargar_metro(andenes)
    print(f"  metro: {len(esperas)} andenes con horario, {len(patrones)} patrones de detención")
    routes, intervalos, por_paradero, paraderos = cargar_buses()
    idx = Rejilla(paraderos)
    shapes_bus = cargar_shapes_bus(routes)
    print(f"  buses: {len(routes)} recorridos, {len(paraderos)} paraderos")

    # ---- por estación: puerta a tren, transbordos, buses ----
    (WEB / "servicio").mkdir(parents=True, exist_ok=True)
    resumen = {}
    for e in estaciones:
        tt = tiempos[e["id"]]
        puerta = []
        for r in tt["acceso_anden"]:
            fila = {"acceso": r["acceso"], "anden": r["anden"], "caminata": r.get("normal"),
                    "caminata_sin_escaleras": r.get("sin_escaleras"), "total": {}}
            for k in PERIODOS:
                esp = esperas.get(r["anden"], {}).get(k, {}).get("espera_s")
                if esp is None:
                    continue
                fila["total"][k] = {
                    "normal": None if r.get("normal") is None else r["normal"] + esp,
                    "sin_escaleras": None if r.get("sin_escaleras") is None else r["sin_escaleras"] + esp,
                    "espera": esp}
            puerta.append(fila)
        buses = buses_cercanos(tt["accesos"], routes, intervalos, por_paradero, paraderos, idx)
        pr = json.loads((WEB / "estaciones" / f"{e['id']}.json").read_text(encoding="utf-8")).get("proyeccion")
        trazados = trazados_estacion(pr["lat0"], pr["lon0"], shapes_bus, routes, intervalos) if pr else []
        n_rec = len({r["id"] for b in buses for r in b["recorridos"]})
        out = {
            "id": e["id"], "periodos": {k: v[0] for k, v in PERIODOS.items()},
            "andenes": {p: {"linea": linea_de.get(p), "esperas": esperas.get(p, {})} for p in tt["andenes"]},
            "puerta_tren": puerta, "transbordos": tt["transbordos"], "anden_acceso": tt["anden_acceso"],
            "buses": buses, "trazados_bus": trazados, "buses_resumen": {"paraderos": len(buses), "recorridos": n_rec},
        }
        (WEB / "servicio" / f"{e['id']}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        resumen[e["id"]] = {"paraderos": len(buses), "recorridos": n_rec}

    # ---- transfers simulados ----
    SIM.mkdir(exist_ok=True)
    filas = []
    for eid, tt in tiempos.items():
        for r in tt["transbordos"]:
            if linea_de.get(r["de"]) == linea_de.get(r["a"]):
                continue                    # solo combinaciones entre líneas distintas
            if r.get("normal") is not None:
                filas.append((r["de"], r["a"], r["normal"], r.get("sin_escaleras"), eid))
    with open(SIM / "transfers.txt", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["from_stop_id", "to_stop_id", "transfer_type", "min_transfer_time"])
        for de, a, t, _, _ in sorted(filas):
            w.writerow([de, a, 2, t])
    with open(SIM / "transbordos_detalle.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["estacion", "desde_anden", "hacia_anden", "linea_desde", "linea_hacia", "tiempo_s", "tiempo_sin_escaleras_s", "diferencia_s"])
        for de, a, t, ts, eid in sorted(filas, key=lambda x: (x[4], x[0], x[1])):
            w.writerow([eid, de, a, linea_de.get(de), linea_de.get(a), t, "" if ts is None else ts,
                        "" if ts is None else ts - t])
    (SIM / "LEEME.md").write_text(
        "# Datos SIMULADOS — no oficiales\n\n"
        "Generados por `python -m pipeline.servicio` a partir de los pathways del GTFS.\n"
        "Sirven **solo para cálculo de tiempos** dentro de este proyecto; no forman parte del feed oficial.\n\n"
        "- `transfers.txt`: formato GTFS (`transfer_type=2`), `min_transfer_time` = caminata andén→andén más corta "
        "según `traversal_time`, sin margen de seguridad ni espera.\n"
        "- `transbordos_detalle.csv`: el mismo tiempo, el tiempo sin escaleras (vacío si no hay ruta accesible) y la diferencia.\n",
        encoding="utf-8")
    print(f"  transfers simulados: {len(filas)} pares de andenes → simulado/")

    # ---- matriz OD ----
    od = {"periodos": {k: v[0] for k, v in PERIODOS.items() if k in ("punta_manana", "valle")}, "matrices": {}}
    odc = {"componentes": ["acceso", "espera", "viaje", "transbordo", "salida", "n_transbordos"],
           "unidad": "segundos (n_transbordos: cantidad)", "evidencia": "MODELADO", "matrices": {}}
    for per in ("punta_manana", "valle"):
        for se in (False, True):
            ids, m, c = matriz_od(estaciones, tiempos, esperas, esperas_patron, patrones, per, se)
            od["ids"] = ids
            odc["ids"] = ids
            clave = f"{per}|{'sin_escaleras' if se else 'normal'}"
            od["matrices"][clave] = [m[i] for i in ids]
            odc["matrices"][clave] = [c[i] for i in ids]
    (WEB / "od.json").write_text(json.dumps(od, separators=(",", ":")), encoding="utf-8")
    (WEB / "od_componentes.json").write_text(json.dumps(odc, separators=(",", ":")), encoding="utf-8")
    m_n = od["matrices"]["punta_manana|normal"]; m_a = od["matrices"]["punta_manana|sin_escaleras"]
    tot = sum(1 for i, f in enumerate(m_n) for j, v in enumerate(f) if i != j and v is not None)
    acc = sum(1 for i, f in enumerate(m_a) for j, v in enumerate(f) if i != j and v is not None)
    print(f"  OD: {tot} pares con viaje; {acc} ({acc / max(tot, 1):.0%}) también sin escaleras")

    red["servicio"] = {"periodos": {k: v[0] for k, v in PERIODOS.items()}, "buses": resumen}
    (WEB / "red.json").write_text(json.dumps(red, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Servicio listo en {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
