"""
Construye los datos del visor a partir de un feed GTFS con pathways.

Uso:
    python -m pipeline.build --gtfs GTFS_20261114_v2 --out web/data

Salida:
    web/data/red.json              Índice de estaciones, accesos y líneas (mapa)
    web/data/estaciones/<ID>.json  Grafo 3D de cada estación
    web/data/calidad.csv           Reporte de calidad de datos (todas las estaciones)
"""
from __future__ import annotations

import argparse
import csv
import heapq
import json
import math
import re
import sys
import time
from collections import defaultdict, Counter
from pathlib import Path

import numpy as np

from .tipologia import decode_node, decode_pathway, PATHWAY_MODES, NODE_CATEGORIES
from . import layout as L

METRO_AGENCY = "M"
VELOCIDAD_CAMINATA = 1.4  # m/s, consistente con length/traversal_time del feed


# --------------------------------------------------------------------------- IO
def read_csv(path: Path) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        return [{k.strip(): (v.strip() if isinstance(v, str) else v) for k, v in r.items()}
                for r in csv.DictReader(f)]


def fnum(v, default=None):
    try:
        if v is None or v == "":
            return default
        return float(v)
    except ValueError:
        return default


def load_metro_shapes(gtfs: Path, routes: list[dict]):
    metro = {r["route_id"]: r for r in routes if r.get("agency_id") == METRO_AGENCY}
    shape_route = {}
    for t in read_csv(gtfs / "trips.txt"):
        if t["route_id"] in metro and t.get("shape_id"):
            shape_route[t["shape_id"]] = t["route_id"]
    pts = defaultdict(list)
    with open(gtfs / "shapes.txt", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            sid = r["shape_id"]
            if sid in shape_route:
                pts[sid].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
    shapes = {}
    for sid, p in pts.items():
        p.sort()
        shapes[sid] = {"route": shape_route[sid], "coords": [(lat, lon) for _, lat, lon in p]}
    return metro, shapes


def load_street_segments(gtfs: Path, routes: list[dict]) -> np.ndarray:
    """Segmentos (lat1, lon1, lat2, lon2) de los recorridos de bus del feed.

    Siguen el eje de las avenidas con mucho detalle; se usan para orientar los
    andenes de las estaciones que corren bajo o junto a una avenida.
    """
    buses = {r["route_id"] for r in routes if r.get("route_type") == "3"}
    bus_shapes = {t["shape_id"] for t in read_csv(gtfs / "trips.txt") if t["route_id"] in buses and t.get("shape_id")}
    pts = defaultdict(list)
    with open(gtfs / "shapes.txt", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            sid = r["shape_id"]
            if sid in bus_shapes:
                pts[sid].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
    segs = []
    for p in pts.values():
        p.sort()
        segs.extend((a[1], a[2], b[1], b[2]) for a, b in zip(p, p[1:]))
    if not segs:
        return np.zeros((0, 4))
    S = np.unique(np.round(np.array(segs), 6), axis=0)
    return S


# ----------------------------------------------------------------- grafo / rutas
def dijkstra(adj, sources, avoid_modes=frozenset()):
    dist = {s: 0.0 for s in sources}
    prev = {}
    pq = [(0.0, s) for s in sources]
    heapq.heapify(pq)
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, math.inf):
            continue
        for v, cost, mode, eid in adj.get(u, ()):
            if mode in avoid_modes:
                continue
            nd = d + cost
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                prev[v] = (u, eid)
                heapq.heappush(pq, (nd, v))
    return dist, prev


# ---------------------------------------------------------------- estación
def load_ejes_manuales(path: Path) -> dict:
    """pipeline/ejes_manuales.csv: estacion;linea;angulo (grados desde el oriente, antihorario)."""
    out = {}
    if path.exists():
        for r in csv.DictReader(open(path, encoding="utf-8-sig"), delimiter=";"):
            try:
                a = math.radians(float(r["angulo"]))
                out[(r["estacion"].strip(), r["linea"].strip())] = np.array([math.cos(a), math.sin(a)])
            except (KeyError, ValueError):
                pass
    return out


EJES_MANUALES = {}


def build_station(st, nodes, edges, levels, metro, shapes_local, proj, calles_local=None):
    sid = st["stop_id"]
    qa = []

    def issue(sev, msg, ref=None):
        qa.append({"severidad": sev, "mensaje": msg, "ref": ref})

    by_id = {n["stop_id"]: n for n in nodes}
    lvl_ids = sorted({n["level_id"] for n in nodes if n.get("level_id")})
    lv = {lid: levels.get(lid, {"level_id": lid, "level_index": "0", "level_name": lid}) for lid in lvl_ids}
    lidx = {lid: fnum(lv[lid]["level_index"], 0.0) for lid in lvl_ids}

    dec = {n["stop_id"]: decode_node(n["stop_id"], int(n["location_type"] or 0), n.get("stop_name", ""))
           for n in nodes}

    # ---- cotas de nivel: mínimos cuadrados sobre las conexiones verticales ----
    z_of, notas = L.cotas_de_niveles(lvl_ids, lidx, edges, by_id, dec, nodes)
    for sev, msg in notas:
        issue(sev, msg)
    elev_order = sorted(lvl_ids, key=lambda l: z_of[l])
    z_nodo = L.cotas_de_nodos(nodes, edges, z_of, dec, by_id)

    # ---- QA de semántica TOP/BOT y stair_count ----
    for e in edges:
        a, b = e["from_stop_id"], e["to_stop_id"]
        za, zb = z_of.get(by_id[a].get("level_id")), z_of.get(by_id[b].get("level_id"))
        ea, eb = dec[a].get("extremo"), dec[b].get("extremo")
        if za is None or zb is None:
            continue
        if ea == "superior" and eb == "inferior" and za < zb or ea == "inferior" and eb == "superior" and za > zb:
            issue("aviso", f"Extremos TOP/BOT invertidos respecto de los niveles en {e['pathway_id']}", e["pathway_id"])
        sc = fnum(e.get("stair_count"))
        # Guía: BOT → TOP positivo, TOP → BOT negativo
        if sc and ((ea == "inferior" and eb == "superior" and sc < 0) or (ea == "superior" and eb == "inferior" and sc > 0)):
            issue("aviso", f"stair_count={int(sc)} no respeta la convención BOT→TOP positivo en {e['pathway_id']}",
                  e["pathway_id"])
        # Escaleras con ambos extremos en el mismo nivel = descansos intermedios
        # (criterio de modelamiento: un descanso sin servicios no es un nivel).
        if not e.get("length") and not e.get("traversal_time"):
            issue("info", f"Arco {e['pathway_id']} sin length ni traversal_time", e["pathway_id"])

    # ---- reglas de la Guía de Modelamiento ----
    pmr = defaultdict(set)
    baterias = set()
    for e in edges:
        pid, m = e["pathway_id"], e["pathway_mode"]
        loc = pid.split(":", 1)[-1].strip()
        if m == "7" and e["is_bidirectional"] == "1":
            issue("error", f"Puerta de salida {pid} es bidireccional (exit gate debe ser unidireccional)", pid)
        if m == "6":
            tt = fnum(e.get("traversal_time"))
            if tt is not None and abs(tt - 4) > 0.5:
                issue("info", f"Torniquete {pid} con traversal_time={tt:g} s (la guía indica 4 s)", pid)
        if m in ("6", "7"):
            mm = re.match(r"(BATERIA|B[A-Z]{0,3})(?:[-_]?(PMR[ES]|PRM[ES]))?(?:_|$)", loc)
            if mm:
                if mm.group(2):
                    pmr[mm.group(1)].add(mm.group(2).replace("PRM", "PMR"))
                else:
                    baterias.add(mm.group(1))
        if m in ("2", "4", "5"):
            for nid in (e["from_stop_id"], e["to_stop_id"]):
                if not dec[nid].get("extremo") and by_id[nid]["location_type"] == "3":
                    issue("info", f"{pid}: el nodo {nid} no termina en _TOP/_BOT/_INT", pid)
    # Puertas PMR codificadas fuera de la batería (p. ej. ASC03-PMRE): se evalúan a nivel de estación
    otras_pmr = set()
    for e in edges:
        loc = e["pathway_id"].split(":", 1)[-1].strip()
        if e["pathway_mode"] in ("6", "7") and not re.match(r"(BATERIA|B[A-Z]{0,3})(?=[-_]|$)", loc):
            for tag, d in (("PMRE", "PMRE"), ("PRME", "PMRE"), ("PMRS", "PMRS"), ("PRMS", "PMRS")):
                if tag in loc:
                    otras_pmr.add(d)
    def _dirs(falta):
        return " ni ".join("entrada" if f == "PMRE" else "salida" for f in sorted(falta))
    if otras_pmr:
        issue("info", "Puertas PMR codificadas fuera de la batería (p. ej. ASCxx-PMRE); la guía las asocia a la batería.", None)
        falta = {"PMRE", "PMRS"} - otras_pmr - set().union(*pmr.values()) if pmr else {"PMRE", "PMRS"} - otras_pmr
        if falta:
            issue("aviso", f"La estación no tiene puerta PMR de {_dirs(falta)} (afecta la ruta accesible)", None)
    else:
        for b in sorted(baterias | set(pmr)):
            falta = {"PMRE", "PMRS"} - pmr.get(b, set())
            if falta:
                issue("aviso", f"Batería {b} sin puerta PMR de {_dirs(falta)} (afecta la ruta accesible)", None)

    # Nomenclatura básica
    for e in edges:
        if " " in e["pathway_id"]:
            issue("aviso", f"pathway_id con espacios: '{e['pathway_id']}'", e["pathway_id"])
    for lid in lvl_ids:
        if not re.fullmatch(r"[A-Z0-9-]+:L-?\d+(\.\d+)?\w*", lid) and not re.fullmatch(r"[A-Z0-9-]+:L-?\d+[-_A-Z0-9]*", lid):
            issue("info", f"level_id '{lid}' no sigue el formato <EST>:L<índice> de la guía", None)

    # ---- proyección y anclas ----
    platforms = [n for n in nodes if n["location_type"] == "0"]
    lat0 = fnum(st["stop_lat"]); lon0 = fnum(st["stop_lon"])
    andenes_out = []
    fixed_xy = {}
    lines_here = defaultdict(list)
    for p in platforms:
        d = dec[p["stop_id"]]
        lines_here[d.get("linea", "?")].append(p)
    for linea, plats in lines_here.items():
        pts = np.array([proj(fnum(p["stop_lat"]), fnum(p["stop_lon"])) for p in plats])
        c = pts.mean(0)
        axis = L.eje_de_linea(shapes_local.get(linea), tuple(c))
        fuente_eje = "trazado" if linea in shapes_local else "sin trazado"
        calle = L.eje_de_calle(calles_local, tuple(c), axis)
        if calle is not None:
            ang = np.degrees(np.arccos(min(1.0, abs(float(np.dot(axis, calle[0]))))))
            axis, fuente_eje = calle[0], "calle"
        if (sid, linea) in EJES_MANUALES:
            axis, fuente_eje = EJES_MANUALES[(sid, linea)], "manual"
        normal = np.array([-axis[1], axis[0]])
        plats = sorted(plats, key=lambda p: dec[p["stop_id"]].get("via", 0))
        sides = []
        if len(plats) == 2 and np.linalg.norm(pts[1] - pts[0]) > 2:
            s0 = np.sign(np.dot(pts[0] - c, normal)) or 1
            sides = [s0, -s0]
        else:
            sides = [1, -1, 2, -2][:len(plats)]
        for p, sd in zip(plats, sides):
            ctr = c + normal * L.SEPARACION_VIAS * sd
            fixed_xy[p["stop_id"]] = ctr
            andenes_out.append({
                "id": p["stop_id"], "nombre": p.get("stop_name", ""), "linea": linea,
                "via": dec[p["stop_id"]].get("via"), "nivel": p.get("level_id"),
                "centro": [round(float(ctr[0]), 2), round(float(ctr[1]), 2)],
                "eje": [round(float(axis[0]), 4), round(float(axis[1]), 4)], "eje_fuente": fuente_eje,
                "largo": L.LARGO_ANDEN, "z": z_of.get(p.get("level_id"), 0.0),
                "lado": float(sd),
            })
    plat_info = {a["id"]: a for a in andenes_out}

    # zonas de embarque sobre el andén
    ba_by_plat = defaultdict(list)
    for n in nodes:
        if n["location_type"] == "4":
            ba_by_plat[n.get("parent_station")].append(n)
    dirs = {"oriente": (1, 0), "poniente": (-1, 0), "norte": (0, 1), "sur": (0, -1)}
    for pid, bas in ba_by_plat.items():
        pinf = plat_info.get(pid)
        if not pinf:
            issue("error", f"Zona de embarque sin andén válido ({pid})")
            continue
        ax = np.array(pinf["eje"]); ctr = np.array(pinf["centro"])
        bas = sorted(bas, key=lambda n: dec[n["stop_id"]].get("numero", 0))
        span = L.LARGO_ANDEN * 0.36
        known = [dec[b["stop_id"]].get("posicion") for b in bas]
        for i, b in enumerate(bas):
            pos = known[i]
            if pos in dirs:
                t = span * (1 if np.dot(ax, dirs[pos]) > 0 else -1)
            elif pos == "centro":
                t = 0.0
            else:
                t = 0.0 if len(bas) == 1 else -span + 2 * span * i / (len(bas) - 1)
            fixed_xy[b["stop_id"]] = ctr + ax * t

    soft = {}
    for n in nodes:
        if n["location_type"] == "2" and n.get("stop_lat"):
            soft[n["stop_id"]] = np.array(proj(fnum(n["stop_lat"]), fnum(n["stop_lon"])))

    # ---- grafo de layout (ascensores colapsados) ----
    uf = L.UnionFind([n["stop_id"] for n in nodes])
    for e in edges:
        if e["pathway_mode"] == "5":
            uf.union(e["from_stop_id"], e["to_stop_id"])
    roots = sorted({uf.find(n["stop_id"]) for n in nodes})
    ri = {r: i for i, r in enumerate(roots)}
    idx = {n["stop_id"]: ri[uf.find(n["stop_id"])] for n in nodes}

    def dz(e):
        la, lb = by_id[e["from_stop_id"]].get("level_id"), by_id[e["to_stop_id"]].get("level_id")
        return abs(z_of.get(la, 0) - z_of.get(lb, 0))

    lay_edges = []
    for e in edges:
        m = e["pathway_mode"]
        if m == "5":
            continue
        if m == "2":
            sc = abs(fnum(e.get("stair_count"), 0) or 0)
            h = sc * L.PELDANO_HUELLA if sc else dz(e) * 1.6
        elif m == "4":
            h = max(dz(e) * 1.75, 6.0)
        else:
            ln = fnum(e.get("length"))
            tt = fnum(e.get("traversal_time"))
            h = ln if ln is not None else (tt * VELOCIDAD_CAMINATA if tt else 3.0)
        lay_edges.append((idx[e["from_stop_id"]], idx[e["to_stop_id"]], max(h, 1.5)))
    nL = len(roots)
    D = L.all_pairs(nL, lay_edges)

    fixed_i, soft_i = {}, {}
    for sid_, xy in fixed_xy.items():
        fixed_i[idx[sid_]] = np.asarray(xy, float)
    for sid_, xy in soft.items():
        if idx[sid_] not in fixed_i:
            soft_i[idx[sid_]] = (xy, 0.6)
    anchors = {**{k: v for k, v in fixed_i.items()}, **{k: v[0] for k, v in soft_i.items()}}
    rng = np.random.default_rng(42)
    init = np.zeros((nL, 2))
    ak = list(anchors.keys())
    for i in range(nL):
        if i in anchors:
            init[i] = anchors[i]
        elif ak:
            ds = np.array([D[i, k] if np.isfinite(D[i, k]) else 1e4 for k in ak])
            w = 1.0 / (ds + 1.0) ** 2
            init[i] = (w[:, None] * np.array([anchors[k] for k in ak])).sum(0) / w.sum()
        init[i] += rng.normal(0, 4, 2)
    # ---- restricción: a nivel de andén no se cruza la vía ----
    restricciones, lado_nodo = [], {}
    por_linea = defaultdict(list)
    for a in andenes_out:
        por_linea[a["linea"]].append(a)
    nivel_de_root = defaultdict(set)
    for n in nodes:
        nivel_de_root[idx[n["stop_id"]]].add(n.get("level_id"))
    for linea, ands in por_linea.items():
        lados = {np.sign(a["lado"]) for a in ands}
        niveles = {a["nivel"] for a in ands}
        if len(ands) < 2 or len(lados) < 2 or len(niveles) != 1:
            continue                                  # andenes a distinto nivel: no hay franja que cruzar
        nivel = next(iter(niveles))
        cen = np.mean([a["centro"] for a in ands], axis=0)
        r = L.LadoDeVia(cen, ands[0]["eje"])
        # raíces de layout de cada andén (andén + sus zonas de embarque)
        raices_lado = defaultdict(set)
        for a in ands:
            raices_lado[np.sign(a["lado"])].add(idx[a["id"]])
            for n in nodes:
                if n["location_type"] == "4" and n.get("parent_station") == a["id"]:
                    raices_lado[np.sign(a["lado"])].add(idx[n["stop_id"]])
        sel, lad = [], []
        for i in range(nL):
            if i in fixed_i or nivel not in nivel_de_root[i]:
                continue
            mejor = min(((min(D[i, j] for j in rs), sd) for sd, rs in raices_lado.items()), key=lambda t: t[0])
            if not np.isfinite(mejor[0]):
                continue
            sel.append(i); lad.append(mejor[1])
        r.asignar(sel, lad)
        restricciones.append((nivel, r))
        for i, sd in zip(sel, lad):
            lado_nodo[(nivel, i)] = sd
        for sd, rs in raices_lado.items():
            for j in rs:
                lado_nodo[(nivel, j)] = sd

    def proyectar(X):
        for _, r in restricciones:
            X = r(X)
        return X

    X = L.stress_layout(D, init, fixed_i, soft_i, proyectar=proyectar if restricciones else None) if nL > 1 else init

    # ---- conectividad / QA ----
    deg = Counter()
    for e in edges:
        deg[e["from_stop_id"]] += 1; deg[e["to_stop_id"]] += 1
    for n in nodes:
        if n["location_type"] in ("2", "3", "4") and deg[n["stop_id"]] == 0:
            issue("aviso", f"Nodo {n['stop_id']} sin pathways (aislado)", n["stop_id"])

    adj = defaultdict(list)
    for e in edges:
        a, b, m = e["from_stop_id"], e["to_stop_id"], e["pathway_mode"]
        tt = fnum(e.get("traversal_time"))
        if tt is None:
            ln = fnum(e.get("length"))
            tt = ln / VELOCIDAD_CAMINATA if ln else 5.0
        adj[a].append((b, tt, m, e["pathway_id"]))
        if e["is_bidirectional"] == "1":
            adj[b].append((a, tt, m, e["pathway_id"]))
    radj = defaultdict(list)
    for u, lst in adj.items():
        for v, c, m, eid in lst:
            radj[v].append((u, c, m, eid))

    entrances = [n["stop_id"] for n in nodes if n["location_type"] == "2"]
    targets = [n["stop_id"] for n in nodes if n["location_type"] == "4"] or [p["stop_id"] for p in platforms]
    STEP = frozenset({"2", "4"})
    din, _ = dijkstra(adj, entrances)
    dout, _ = dijkstra(radj, entrances)
    din_acc, _ = dijkstra(adj, entrances, STEP)
    dout_acc, _ = dijkstra(radj, entrances, STEP)
    for n in nodes:
        if n["location_type"] in ("3", "4") and deg[n["stop_id"]] and n["stop_id"] not in din:
            issue("aviso", f"Nodo {n['stop_id']} no alcanzable desde ningún acceso", n["stop_id"])
    acc_tgt = {}
    for t in targets:
        acc_tgt[t] = {
            "entrada": t in din, "salida": t in dout,
            "entrada_sin_escaleras": t in din_acc, "salida_sin_escaleras": t in dout_acc,
            "tiempo_min_entrada_s": round(din[t]) if t in din else None,
        }
        if t not in din:
            issue("error", f"{t} no es alcanzable desde ningún acceso", t)
        if t not in dout:
            issue("error", f"Desde {t} no se puede llegar a ningún acceso (salida)", t)
    if targets:
        full = all(v["entrada_sin_escaleras"] and v["salida_sin_escaleras"] for v in acc_tgt.values())
        some = any(v["entrada_sin_escaleras"] for v in acc_tgt.values())
        acc_estado = "completa" if full else ("parcial" if some else "sin ruta accesible")
    else:
        acc_estado = "sin datos"

    # ---- elementos críticos para la accesibilidad ----
    # Para cada andén: ¿se puede entrar y salir sin escaleras? Luego se retira
    # cada elemento de la ruta accesible (ascensor, plataforma, rampa, puerta,
    # pasillo) y se ve si el andén pierde la ruta: si la pierde, el elemento es
    # crítico (no tiene respaldo). Los ascensores en tramos (ASC02_T1, _T2…) se
    # tratan como un solo equipo.
    criticos, anden_acc = [], {}
    by_plat = defaultdict(list)
    for t in targets:
        by_plat[by_id[t].get("parent_station") if by_id[t].get("location_type") == "4" else t].append(t)
    pw_by_id = {e["pathway_id"]: e for e in edges}

    def equipo(pid):
        e = pw_by_id[pid]
        cod = pid.split(":", 1)[-1]
        if e["pathway_mode"] in ("5", "7") or cod.startswith(("ASC", "PLA")):
            m_ = re.match(r"((?:ASC|PLA)[A-Z]?\d+[A-Z]?(?:-[NSOP](?![A-Z]))?)", cod)
            if m_:
                return m_.group(1)
        return cod

    def alcanza(excluir=frozenset()):
        def dj(g):
            dist = {s: 0.0 for s in entrances}
            pq = [(0.0, s) for s in entrances]
            while pq:
                d, u = heapq.heappop(pq)
                if d > dist.get(u, math.inf):
                    continue
                for v, c, m, eid in g.get(u, ()):
                    if m in STEP or eid in excluir:
                        continue
                    if d + c < dist.get(v, math.inf):
                        dist[v] = d + c; heapq.heappush(pq, (d + c, v))
            return dist
        di, do = dj(adj), dj(radj)
        return {p: (any(t in di for t in ts), any(t in do for t in ts)) for p, ts in by_plat.items()}

    if entrances and by_plat:
        base = alcanza()
        _, prev_in = dijkstra(adj, entrances, STEP)
        _, prev_out = dijkstra(radj, entrances, STEP)
        usados = set()
        for prev in (prev_in, prev_out):
            for ts in by_plat.values():
                for t in ts:
                    u, guard = t, 0
                    while u in prev and guard < 500:
                        u, eid = prev[u]; usados.add(eid); guard += 1
        def tipo_equipo(eid):
            e = pw_by_id[eid]; cod = eid.split(":", 1)[-1]; m_ = e["pathway_mode"]
            if m_ == "5" or cod.startswith("ASC"):
                return "Ascensor"
            if cod.startswith("PLA"):
                return "Plataforma elevadora"
            if "PMR" in cod or "PRM" in cod:
                return "Puerta PMR"
            if cod.startswith("RAM"):
                return "Rampa"
            if m_ == "3":
                return "Cinta transportadora"
            return None                       # pasillos y torniquetes comunes: no son equipos que fallen
        grupos_eq = defaultdict(set)
        for eid in usados:
            if tipo_equipo(eid):
                grupos_eq[equipo(eid)].add(eid)
        for nombre_eq, eids in sorted(grupos_eq.items()):
            r = alcanza(frozenset(eids))
            afect = []
            for p, (ei, eo) in base.items():
                bi, bo = r[p]
                sentido = [s_ for s_, antes, ahora in (("entrada", ei, bi), ("salida", eo, bo)) if antes and not ahora]
                if sentido:
                    afect.append({"anden": p, "sentido": sentido})
            if afect:
                tipos = {tipo_equipo(e) for e in eids}
                tipo = "Ascensor" if "Ascensor" in tipos else sorted(t_ for t_ in tipos if t_)[0]
                criticos.append({"equipo": nombre_eq, "tipo": tipo, "arcos": sorted(eids), "afecta": afect,
                                 "andenes_afectados": len(afect), "total_andenes": len(base)})
        # ascensores con respaldo: equipos tipo ascensor usados que no son críticos
        for p, (ei, eo) in base.items():
            anden_acc[p] = {"entrada": ei, "salida": eo}
    criticos.sort(key=lambda c: (-c["andenes_afectados"], c["tipo"] != "Ascensor", c["equipo"]))

    # ---- salida ----
    nodos_out = []
    for n in nodes:
        i = idx[n["stop_id"]]
        d = dec[n["stop_id"]]
        lid = n.get("level_id")
        rec = {
            "id": n["stop_id"], "lt": int(n["location_type"] or 0), "cat": d["categoria"],
            "etiqueta": d.get("etiqueta"), "nombre": n.get("stop_name") or "",
            "nivel": lid, "x": round(float(X[i, 0]), 2), "y": round(float(X[i, 1]), 2),
            "z": z_nodo.get(n["stop_id"], z_of.get(lid, 0.0)), "wb": int(n.get("wheelchair_boarding") or 0),
            "attrs": {k: v for k, v in d.items() if k not in ("categoria", "etiqueta")},
        }
        if n.get("stop_lat"):
            rec["geo"] = [fnum(n["stop_lat"]), fnum(n["stop_lon"])]
        if n["location_type"] == "4":
            rec["anden"] = n.get("parent_station")
        nodos_out.append(rec)

    arcos_out = []

    def cruza_via(e):
        a_, b_ = e["from_stop_id"], e["to_stop_id"]
        la, lb = by_id[a_].get("level_id"), by_id[b_].get("level_id")
        if la != lb:
            return False
        sa, sb = lado_nodo.get((la, idx[a_])), lado_nodo.get((lb, idx[b_]))
        return bool(sa is not None and sb is not None and sa != sb)
    for e in edges:
        m = int(e["pathway_mode"])
        arcos_out.append({
            "id": e["pathway_id"], "de": e["from_stop_id"], "a": e["to_stop_id"], "modo": m,
            "bidir": e["is_bidirectional"] == "1", "largo": fnum(e.get("length")),
            "cruza_via": cruza_via(e),
            "tiempo": fnum(e.get("traversal_time")), "peldanos": fnum(e.get("stair_count")),
            "pendiente": fnum(e.get("max_slope")), "ancho": fnum(e.get("min_width")),
            "info": decode_pathway(e["pathway_id"], m),
        })

    cats = Counter(dec[n["stop_id"]]["categoria"] for n in nodes)
    elems = defaultdict(set)
    for n in nodes:
        d = dec[n["stop_id"]]
        if d["categoria"] in ("ascensor", "escalera", "mecanica", "plataforma", "rampa"):
            elems[d["categoria"]].add(d.get("elemento"))
    modos = Counter(int(e["pathway_mode"]) for e in edges)
    tiempos = [v["tiempo_min_entrada_s"] for v in acc_tgt.values() if v["tiempo_min_entrada_s"] is not None]
    zs = [z_of[l] for l in lvl_ids]
    metricas = {
        "nodos": len(nodes), "arcos": len(edges), "niveles": len(lvl_ids),
        "profundidad_m": round(min(zs), 1) if zs else 0, "altura_m": round(max(zs), 1) if zs else 0,
        "accesos": cats.get("acceso", 0), "andenes": len(platforms),
        "ascensores": len(elems["ascensor"]), "escaleras": len(elems["escalera"]),
        "mecanicas": len(elems["mecanica"]), "plataformas": len(elems["plataforma"]),
        "rampas": len(elems["rampa"]),
        "arcos_por_modo": {PATHWAY_MODES.get(k, str(k)): v for k, v in sorted(modos.items())},
        "tiempo_acceso_anden_s": {"min": min(tiempos), "max": max(tiempos)} if tiempos else None,
        "accesibilidad": acc_estado,
        "criticos": len(criticos),
        "ascensores_criticos": sum(1 for c in criticos if c["tipo"] == "Ascensor"),
        "problemas": {s: sum(1 for q in qa if q["severidad"] == s) for s in ("error", "aviso", "info")},
    }

    niveles_out = []
    for lid in elev_order:
        pts = [(r["x"], r["y"]) for r in nodos_out if r["nivel"] == lid]
        niveles_out.append({
            "id": lid, "nombre": lv[lid]["level_name"], "index": lidx[lid], "z": z_of[lid],
            "nodos": len(pts),
        })

    return {
        "id": sid, "nombre": st["stop_name"], "geo": [lat0, lon0],
        "lineas": sorted(lines_here.keys()),
        "niveles": niveles_out, "andenes": andenes_out,
        "nodos": nodos_out, "arcos": arcos_out,
        "accesibilidad": acc_tgt, "criticos": criticos, "andenes_accesibles": anden_acc,
        "metricas": metricas, "calidad": qa,
    }


# ---------------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--gtfs", default="GTFS_20261114_v2")
    ap.add_argument("--out", default="web/data")
    ap.add_argument("--solo", nargs="*", help="IDs de estación a procesar (por defecto todas)")
    ap.add_argument("--sin-servicio", action="store_true", help="no calcular la capa de servicio (pipeline.servicio)")
    args = ap.parse_args(argv)

    gtfs, out = Path(args.gtfs), Path(args.out)
    t0 = time.time()
    stops = read_csv(gtfs / "stops.txt")
    pathways = read_csv(gtfs / "pathways.txt")
    levels = {l["level_id"]: l for l in read_csv(gtfs / "levels.txt")}
    routes = read_csv(gtfs / "routes.txt")
    feed = read_csv(gtfs / "feed_info.txt")[0] if (gtfs / "feed_info.txt").exists() else {}
    metro, shapes = load_metro_shapes(gtfs, routes)
    calles = load_street_segments(gtfs, routes)
    EJES_MANUALES.update(load_ejes_manuales(Path(__file__).with_name("ejes_manuales.csv")))
    print(f"GTFS leído en {time.time()-t0:.1f}s · {len(stops)} stops · {len(pathways)} pathways")

    by_id = {s["stop_id"]: s for s in stops}
    stations = {s["stop_id"]: s for s in stops if s.get("location_type") == "1"}

    def station_of(s):
        p = s.get("parent_station")
        seen = 0
        while p and p not in stations and seen < 4:
            p = by_id.get(p, {}).get("parent_station"); seen += 1
        return p if p in stations else None

    members = defaultdict(list)
    for s in stops:
        if s.get("location_type") in ("0", "2", "3", "4"):
            st = station_of(s)
            if st:
                members[st].append(s)
    node_station = {s["stop_id"]: st for st, lst in members.items() for s in lst}
    pw_by = defaultdict(list)
    cross = 0
    for p in pathways:
        a, b = node_station.get(p["from_stop_id"]), node_station.get(p["to_stop_id"])
        if a and a == b:
            pw_by[a].append(p)
        else:
            cross += 1
    if cross:
        print(f"  ! {cross} pathways conectan nodos de estaciones distintas o sin estación (omitidos)")

    # líneas de metro (para mapa y orientación de andenes)
    lineas_geo = []
    by_route = defaultdict(list)
    for sid, sh in shapes.items():
        by_route[sh["route"]].append(sh["coords"])
    for rid, lst in sorted(by_route.items()):
        coords = max(lst, key=len)
        r = metro[rid]
        lineas_geo.append({"id": rid, "nombre": r["route_long_name"], "color": "#" + r["route_color"],
                           "texto": "#" + r.get("route_text_color", "FFFFFF"),
                           "coords": [[round(lon, 6), round(lat, 6)] for lat, lon in coords]})

    (out / "estaciones").mkdir(parents=True, exist_ok=True)
    indice, calidad_rows = [], []
    ids = args.solo or sorted(stations)
    for k, sid in enumerate(ids):
        st = stations[sid]
        nodes = members.get(sid, [])
        edges = pw_by.get(sid, [])
        if not nodes:
            continue
        lat0, lon0 = fnum(st["stop_lat"]), fnum(st["stop_lon"])
        proj = L.proyector(lat0, lon0)
        shapes_local = {}
        for rid, lst in by_route.items():
            coords = max(lst, key=len)
            arr = L.densificar(np.array([proj(a, b) for a, b in coords]))
            near = np.hypot(arr[:, 0], arr[:, 1]) < 600
            if near.sum() >= 2:
                shapes_local[rid] = arr
        caja = (np.abs(calles[:, 0] - lat0) < 0.004) & (np.abs(calles[:, 1] - lon0) < 0.005)
        cl = calles[caja]
        calles_local = np.column_stack([*np.array([proj(a, b) for a, b in cl[:, :2]]).reshape(-1, 2).T,
                                        *np.array([proj(a, b) for a, b in cl[:, 2:]]).reshape(-1, 2).T]) if len(cl) else None
        t1 = time.time()
        data = build_station(st, nodes, edges, levels, metro, shapes_local, proj, calles_local)
        data["proyeccion"] = {"lat0": lat0, "lon0": lon0, "metros_por_grado_lon": 111320.0 * math.cos(math.radians(lat0)),
                              "metros_por_grado_lat": 110540.0}
        with open(out / "estaciones" / f"{sid}.json", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        accesos = [{"id": n["id"], "nombre": n["nombre"], "geo": n["geo"]}
                   for n in data["nodos"] if n["lt"] == 2 and n.get("geo")]
        indice.append({"id": sid, "nombre": data["nombre"], "geo": data["geo"], "lineas": data["lineas"],
                       "metricas": {k2: v for k2, v in data["metricas"].items() if k2 != "arcos_por_modo"},
                       "accesos": accesos})
        for q in data["calidad"]:
            calidad_rows.append({"estacion": sid, "nombre": data["nombre"], **q})
        print(f"  [{k+1:3d}/{len(ids)}] {sid:10s} {data['nombre'][:28]:28s} "
              f"{len(nodes):4d} nodos {len(edges):4d} arcos  {time.time()-t1:4.1f}s  acc:{data['metricas']['accesibilidad']}")

    red = {
        "feed": {"version": feed.get("feed_version"), "inicio": feed.get("feed_start_date"),
                 "fin": feed.get("feed_end_date"), "publicador": feed.get("feed_publisher_name")},
        "generado": time.strftime("%Y-%m-%d %H:%M"),
        "categorias": NODE_CATEGORIES, "modos": PATHWAY_MODES,
        "lineas": lineas_geo, "estaciones": indice,
    }
    if args.solo and (out / "red.json").exists():
        old = json.loads((out / "red.json").read_text(encoding="utf-8"))
        keep = {e["id"]: e for e in old.get("estaciones", [])}
        keep.update({e["id"]: e for e in indice})
        red["estaciones"] = sorted(keep.values(), key=lambda e: e["id"])
    with open(out / "red.json", "w", encoding="utf-8") as f:
        json.dump(red, f, ensure_ascii=False, separators=(",", ":"))
    with open(out / "resumen_estaciones.csv", "w", encoding="utf-8-sig", newline="") as f:
        cols = ["id", "nombre", "lineas", "niveles", "profundidad_m", "altura_m", "nodos", "arcos", "accesos",
                "andenes", "ascensores", "escaleras", "mecanicas", "plataformas", "rampas", "accesibilidad",
                "equipos_criticos", "ascensores_criticos", "t_acceso_anden_min_s", "t_acceso_anden_max_s", "errores", "avisos"]
        w = csv.writer(f, delimiter=";")
        w.writerow(cols)
        for e in indice:
            m = e["metricas"]; t = m.get("tiempo_acceso_anden_s") or {}
            w.writerow([e["id"], e["nombre"], " ".join(e["lineas"]), m["niveles"], m["profundidad_m"], m["altura_m"],
                        m["nodos"], m["arcos"], m["accesos"], m["andenes"], m["ascensores"], m["escaleras"],
                        m["mecanicas"], m["plataformas"], m["rampas"], m["accesibilidad"],
                        m.get("criticos", 0), m.get("ascensores_criticos", 0), t.get("min"), t.get("max"),
                        m["problemas"]["error"], m["problemas"]["aviso"]])
    with open(out / "calidad.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["estacion", "nombre", "severidad", "mensaje", "ref"])
        w.writeheader(); w.writerows(calidad_rows)
    print(f"Listo en {time.time()-t0:.1f}s → {out}  ({len(indice)} estaciones, {len(calidad_rows)} observaciones de calidad)")
    # Capa de servicio (horarios, buses, transbordos simulados, matriz OD)
    if not args.solo and (gtfs / "stop_times.txt").exists() and not args.sin_servicio:
        print("Calculando capa de servicio…")
        from pipeline import servicio
        servicio.main(gtfs=gtfs.resolve(), web=out.resolve())
    # Catálogo: versiones, control del grafo, costo de entrar y salir y diccionario
    if not args.solo:
        print("Generando catálogo de datos (versiones, QA del grafo, costos)…")
        from pipeline import catalogo
        catalogo.main()


if __name__ == "__main__":
    sys.exit(main())
