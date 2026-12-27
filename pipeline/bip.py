"""
Capa de demanda observada a partir de las transacciones bip! (tablas de viajes DTPM).

Lee los archivos diarios `AAAA-MM-DD.viajes.csv.gz`, toma cada etapa en Metro (subida y bajada
estimada) y genera AGREGADOS para el visor. Nunca escribe id de tarjeta ni registros individuales.

  web/data/bip/meta.json            días, públicos, totales y capítulos del recorrido guiado
  web/data/bip/demanda.json         entradas y salidas por estación × media hora × día × público
  web/data/bip/carga.json           carga por tramo entre estaciones (asignación por la red) × hora
  web/data/bip/flujos.json          líneas de deseo (pares de estaciones) × hora
  web/data/bip/zonas777.json        zonas 777 (GeoJSON simplificado) para las cuencas
  web/data/bip/cuencas/<ID>.json    zonas de origen de quienes entran a cada estación
  web/data/bip/accesibilidad.json   personas que usan cada equipo crítico y estaciones sin ruta completa

Uso:
    python -m pipeline.bip --viajes "C:/.../Viajes_2026-04/Tabla de Viajes" \
                           --zonas  "C:/.../Zona777_ADATRAP/Zonas777-04-04-2014/Shape/Zonas777_V07_04_2014.shp"

Requiere pandas y pyshp (requirements.txt). Tarda unos minutos por día laboral.
"""
from __future__ import annotations

import argparse
import datetime as dt
import glob
import heapq
import json
import math
import os
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
WEB = RAIZ / "web" / "data"
SAL = WEB / "bip"

DIAS = ("laboral", "sabado", "domingo")
PUBLICOS = ("todos", "mayor", "estudiante")
MAYOR = {551, 552, 564}                                 # Adulto Mayor (Metro e intermodal)
ESTUDIANTE = {501, 505, 509, 511, 519, 531, 539}        # Básica, Media y Superior
MIN_FLUJO = 10        # pares OD por hora con menos viajes promedio no se publican
MIN_ZONA = 3          # zonas de una cuenca con menos entradas promedio no se publican
ALIAS = {"CAL Y CANTO": "PUENTE CAL Y CANTO", "PDTE PEDRO AGUIRRE CERDA": "PRESIDENTE PEDRO AGUIRRE CERDA",
         "PLAZA MAIPU": "PLAZA DE MAIPU", "RONDIZONNI": "RONDIZZONI", "UNION LATINO AMERICANA": "UNION LATINOAMERICANA"}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s)).encode("ascii", "ignore").decode().upper()
    return re.sub(r"[^A-Z0-9 ]", "", s).strip()


def tokens(s: str) -> set:
    return set(norm(s).split()) - {"DE", "LA", "DEL", "LOS", "LAS", "EL"}


# --------------------------------------------------------------------------- red de Metro
class RedMetro:
    """Estaciones ordenadas por línea, grafo (estación, línea) y rutas más cortas entre estaciones."""

    T_TRAMO = 120.0       # s por tramo entre estaciones (viaje + detención, valor medio)
    T_COMB = 300.0        # s de penalidad por combinación

    def __init__(self, red: dict):
        self.red = red
        self.E = {e["id"]: e for e in red["estaciones"]}
        self.ids = [e["id"] for e in red["estaciones"]]
        self.por_nombre = {norm(e["nombre"]): e["id"] for e in red["estaciones"]}
        self.orden = {l["id"]: self._ordenar(l) for l in red["lineas"]}
        # tramos dirigidos: (línea, i, j) entre estaciones consecutivas
        self.tramos = []
        self.idx_tramo = {}
        for l, o in self.orden.items():
            for a, b in zip(o, o[1:]):
                for x, y in ((a, b), (b, a)):
                    self.idx_tramo[(l, x, y)] = len(self.tramos)
                    self.tramos.append((l, x, y))

    def _ordenar(self, linea):
        kx = math.cos(math.radians(-33.45))
        c = linea["coords"]

        def proj(p):
            best, acc = (1e18, 0.0), 0.0
            for a, b in zip(c, c[1:]):
                dx, dy = (b[0] - a[0]) * kx, b[1] - a[1]
                L = math.hypot(dx, dy) or 1e-12
                px, py = (p[1] - a[0]) * kx, p[0] - a[1]
                t = max(0.0, min(1.0, (px * dx + py * dy) / L ** 2))
                d = math.hypot(px - t * dx, py - t * dy)
                if d < best[0]:
                    best = (d, acc + t * L)
                acc += L
            return best[1]
        es = [e for e in self.red["estaciones"] if linea["id"] in e["lineas"]]
        return [e["id"] for e in sorted(es, key=lambda e: proj(e["geo"]))]

    def estacion(self, nombre):
        k = norm(nombre)
        return self.por_nombre.get(ALIAS.get(k, k))

    def sentido(self, linea, terminal_nombre):
        """+1 si el andén va hacia el último terminal del orden, -1 hacia el primero."""
        o = self.orden[linea]
        t = tokens(terminal_nombre)
        fin, ini = tokens(self.E[o[-1]]["nombre"]), tokens(self.E[o[0]]["nombre"])
        if t <= fin or fin <= t:
            return 1
        if t <= ini or ini <= t:
            return -1
        return 0

    def rutas(self):
        """Para cada par (origen, destino): tramos usados y (estación, línea, sentido) de subida y bajada."""
        nodos = [(s, l) for l, o in self.orden.items() for s in o]
        vec = defaultdict(list)
        for l, o in self.orden.items():
            for a, b in zip(o, o[1:]):
                vec[(a, l)].append(((b, l), self.T_TRAMO))
                vec[(b, l)].append(((a, l), self.T_TRAMO))
        lineas_de = defaultdict(list)
        for s, l in nodos:
            lineas_de[s].append(l)
        for s, ls in lineas_de.items():
            for l1 in ls:
                for l2 in ls:
                    if l1 != l2:
                        vec[(s, l1)].append(((s, l2), self.T_COMB))
        res = {}
        for o in self.ids:
            dist, prev, h = {}, {}, []
            for l in lineas_de[o]:
                dist[(o, l)] = 0.0
                heapq.heappush(h, (0.0, (o, l)))
            while h:
                d, u = heapq.heappop(h)
                if d > dist.get(u, 1e18):
                    continue
                for v, w in vec[u]:
                    nd = d + w
                    if nd < dist.get(v, 1e18):
                        dist[v], prev[v] = nd, u
                        heapq.heappush(h, (nd, v))
            for dsta in self.ids:
                if dsta == o:
                    continue
                fin = min(((dist.get((dsta, l), 1e18), (dsta, l)) for l in lineas_de[dsta]))[1]
                camino = [fin]
                while camino[-1] in prev:
                    camino.append(prev[camino[-1]])
                camino.reverse()
                tramos, subidas, bajadas = [], [], []
                tramo_ant = None
                for u, v in zip(camino, camino[1:]):
                    if u[1] == v[1] and u[0] != v[0]:
                        t = self.idx_tramo[(u[1], u[0], v[0])]
                        tramos.append(t)
                        sen = 1 if self.orden[u[1]].index(v[0]) > self.orden[u[1]].index(u[0]) else -1
                        if tramo_ant is None or tramo_ant != (u[1], sen):
                            subidas.append((u[0], u[1], sen))
                            if tramo_ant is not None:
                                bajadas.append((u[0], tramo_ant[0], tramo_ant[1]))
                        tramo_ant = (u[1], sen)
                if tramo_ant:
                    bajadas.append((dsta, tramo_ant[0], tramo_ant[1]))
                res[(o, dsta)] = (tramos, subidas, bajadas)
        return res


# --------------------------------------------------------------------------- lectura de viajes
COLS = (["factor_expansion", "contrato", "zona_inicio_viaje"]
        + [f"tipo_transporte_{k}" for k in range(1, 5)]
        + [f"paradero_subida_{k}" for k in range(1, 5)]
        + [f"paradero_bajada_{k}" for k in range(1, 5)]
        + [f"tiempo_subida_{k}" for k in range(1, 5)]
        + [f"tiempo_bajada_{k}" for k in range(1, 5)])


def tipo_de_dia(fecha: dt.date) -> str:
    return "sabado" if fecha.weekday() == 5 else "domingo" if fecha.weekday() == 6 else "laboral"


def media_hora(s: pd.Series) -> np.ndarray:
    s = s.fillna("").astype(str)
    ok = s.str.len() >= 16
    h = pd.to_numeric(s.str.slice(11, 13), errors="coerce")
    m = pd.to_numeric(s.str.slice(14, 16), errors="coerce")
    r = (h * 2 + (m >= 30)).where(ok)
    return r.fillna(-1).astype(int).clip(-1, 47).to_numpy()


def leer_dia(ruta: str, red: RedMetro):
    """Etapas de Metro del día: estación de subida/bajada, media hora, público, modo previo, zona de origen."""
    idx = {n: i for i, n in enumerate(red.ids)}
    mapa = {}
    partes = []
    for ch in pd.read_csv(ruta, sep="|", usecols=COLS, na_values=["-"], dtype=str, chunksize=600_000):
        fx = pd.to_numeric(ch["factor_expansion"], errors="coerce").fillna(0).to_numpy()
        con = pd.to_numeric(ch["contrato"], errors="coerce").fillna(0).astype(int).to_numpy()
        pub = np.where(np.isin(con, list(MAYOR)), 1, np.where(np.isin(con, list(ESTUDIANTE)), 2, 0))
        zona = pd.to_numeric(ch["zona_inicio_viaje"], errors="coerce").fillna(-1).astype(int).to_numpy()
        for k in range(1, 5):
            modo = pd.to_numeric(ch[f"tipo_transporte_{k}"], errors="coerce").fillna(0).astype(int).to_numpy()
            m = modo == 2
            if not m.any():
                continue

            def est(col):
                v = ch[col][m]
                for nombre in v.dropna().unique():
                    if nombre not in mapa:
                        e = red.estacion(nombre)
                        mapa[nombre] = idx[e] if e else -1
                return v.map(mapa).fillna(-1).astype(int).to_numpy()
            prev = (pd.to_numeric(ch[f"tipo_transporte_{k-1}"], errors="coerce").fillna(0).astype(int).to_numpy()[m]
                    if k > 1 else np.zeros(m.sum(), int))
            acceso = np.where(prev == 0, 0, np.where(np.isin(prev, [1, 3]), 1, 2))   # 0 a pie · 1 bus · 2 otro
            partes.append(pd.DataFrame({
                "fx": fx[m], "pub": pub[m], "zona": zona[m], "acceso": acceso,
                "sub": est(f"paradero_subida_{k}"), "baj": est(f"paradero_bajada_{k}"),
                "hs": media_hora(ch[f"tiempo_subida_{k}"][m]), "hb": media_hora(ch[f"tiempo_bajada_{k}"][m]),
            }))
    return pd.concat(partes, ignore_index=True)


# --------------------------------------------------------------------------- zonas 777
def zonas_geojson(ruta_shp: str, dst: Path):
    import shapefile
    base = os.path.splitext(ruta_shp)[0]
    dbf = next((p for p in glob.glob(base[: -len(os.path.basename(base))] + "*") if p.lower().endswith(".dbf")), None)
    sf = shapefile.Reader(shp=open(base + ".shp", "rb"), shx=open(base + ".shx", "rb"), dbf=open(dbf, "rb"), encoding="latin-1")
    campos = [f[0] for f in sf.fields[1:]]
    feats = []
    for sr in sf.iterShapeRecords():
        rec = dict(zip(campos, sr.record))
        partes = list(sr.shape.parts) + [len(sr.shape.points)]
        anillos = []
        for a, b in zip(partes, partes[1:]):
            pts = sr.shape.points[a:b]
            # simplificación liviana: un punto cada ~25 m
            simp = [pts[0]]
            for p in pts[1:-1]:
                if abs(p[0] - simp[-1][0]) + abs(p[1] - simp[-1][1]) > 0.00025:
                    simp.append(p)
            simp.append(pts[-1])
            if len(simp) >= 4:
                anillos.append([[round(x, 5), round(y, 5)] for x, y in simp])
        if anillos:
            feats.append({"type": "Feature", "properties": {"z": int(rec["ZONA777"]), "c": rec["COMUNA"].strip().title()},
                          "geometry": {"type": "Polygon", "coordinates": anillos}})
    dst.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")), encoding="utf-8")
    return len(feats)


# --------------------------------------------------------------------------- agregación
def main(viajes: str, zonas: str | None = None, usar_cache: bool = False):
    red_json = json.loads((WEB / "red.json").read_text(encoding="utf-8"))
    red = RedMetro(red_json)
    n = len(red.ids)
    archivos = sorted(glob.glob(os.path.join(viajes, "*.viajes.csv.gz")) + glob.glob(os.path.join(viajes, "*.viajes.csv")))
    if not archivos and not (usar_cache and (RAIZ / "bip_cache.pkl").exists()):
        raise SystemExit(f"No se encontraron archivos *.viajes.csv.gz en {viajes}")
    SAL.mkdir(parents=True, exist_ok=True)
    (SAL / "cuencas").mkdir(exist_ok=True)

    # acumuladores (suma sobre los días; luego se divide por el n° de días de cada tipo)
    ent = {d: np.zeros((3, n, 48)) for d in DIAS}
    sal = {d: np.zeros((3, n, 48)) for d in DIAS}
    od = {d: np.zeros((3, 24, n, n), dtype=np.float32) for d in DIAS}
    cuenca = defaultdict(lambda: defaultdict(lambda: np.zeros(3)))     # laboral: est → zona → [pie, bus, otro]
    acceso = {d: np.zeros((n, 3)) for d in DIAS}
    fechas = {d: [] for d in DIAS}

    cache = RAIZ / "bip_cache.pkl"      # intermedio local (agregado, sin registros individuales); no se publica
    if usar_cache and cache.exists():
        import pickle
        ent, sal, od, cu, acceso, fechas = pickle.loads(cache.read_bytes())
        for s_, zs in cu.items():
            for z, v in zs.items():
                cuenca[s_][z] = v
        print("  usando bip_cache.pkl", flush=True)
    else:
        for ruta in archivos:
            f = dt.date.fromisoformat(os.path.basename(ruta)[:10])
            dia = tipo_de_dia(f)
            print(f"  {f} ({dia}) …", flush=True)
            M = leer_dia(ruta, red)
            M = M[M["sub"] >= 0]
            fechas[dia].append(f.isoformat())
            for p in range(3):
                q = M if p == 0 else M[M.pub == p]
                ok = q[q.hs >= 0]
                np.add.at(ent[dia][p], (ok["sub"].to_numpy(), ok.hs.to_numpy()), ok.fx.to_numpy())
                ok = q[(q.baj >= 0) & (q.hb >= 0)]
                np.add.at(sal[dia][p], (ok["baj"].to_numpy(), ok.hb.to_numpy()), ok.fx.to_numpy())
                ok = q[(q.baj >= 0) & (q.hs >= 0) & (q["sub"] != q.baj)]
                np.add.at(od[dia][p], (ok.hs.to_numpy() // 2, ok["sub"].to_numpy(), ok.baj.to_numpy()), ok.fx.to_numpy())
            np.add.at(acceso[dia], (M["sub"].to_numpy(), M.acceso.to_numpy()), M.fx.to_numpy())
            if dia == "laboral":
                g = M[M.zona > 0].groupby(["sub", "zona", "acceso"]).fx.sum()
                for (s, z, a), v in g.items():
                    cuenca[s][z][a] += v
            print(f"    {len(M):,} etapas de Metro · {M.fx.sum():,.0f} expandidas", flush=True)

        import pickle
        cache.write_bytes(pickle.dumps((ent, sal, od, {k: dict(v) for k, v in cuenca.items()}, acceso, fechas)))

    ndias = {d: max(1, len(fechas[d])) for d in DIAS}
    for d in DIAS:
        ent[d] /= ndias[d]; sal[d] /= ndias[d]; od[d] /= ndias[d]; acceso[d] /= ndias[d]
    hay = [d for d in DIAS if fechas[d]]

    # ---- demanda
    demanda = {"ids": red.ids, "dias": {}}
    for d in hay:
        demanda["dias"][d] = {PUBLICOS[p]: {"ent": np.rint(ent[d][p]).astype(int).tolist(), "sal": np.rint(sal[d][p]).astype(int).tolist()} for p in range(3)}
    (SAL / "demanda.json").write_text(json.dumps(demanda, separators=(",", ":")), encoding="utf-8")

    # ---- asignación a la red: carga por tramo y subidas por (estación, línea, sentido)
    print("  asignando viajes a la red …", flush=True)
    rutas = red.rutas()
    idx = {s: i for i, s in enumerate(red.ids)}
    T = len(red.tramos)
    carga = {d: np.zeros((3, 24, T)) for d in hay}
    sube = {d: defaultdict(lambda: np.zeros(3)) for d in hay}     # (est, línea, sentido) → [todos, mayor, est] diario
    baja = {d: defaultdict(lambda: np.zeros(3)) for d in hay}
    for (o, de), (tramos, subidas, bajadas) in rutas.items():
        i, j = idx[o], idx[de]
        for d in hay:
            v = od[d][:, :, i, j]                 # (3, 24)
            if not v.any():
                continue
            if tramos:
                carga[d][:, :, tramos] += v[:, :, None]
            tot = v.sum(axis=1)
            # accesibilidad: solo cuenta quien entra desde la calle (primera subida) y quien sale a la
            # calle (última bajada); las combinaciones no pasan por los accesos
            if subidas:
                sube[d][subidas[0]] += tot
            if bajadas:
                baja[d][bajadas[-1]] += tot
    salida = {"tramos": [[l, a, b] for l, a, b in red.tramos], "orden": red.orden, "dias": {}}
    for d in hay:
        salida["dias"][d] = {PUBLICOS[p]: np.rint(carga[d][p]).astype(int).tolist() for p in range(3)}
    (SAL / "carga.json").write_text(json.dumps(salida, separators=(",", ":")), encoding="utf-8")

    # ---- líneas de deseo
    flujos = {"ids": red.ids, "minimo": MIN_FLUJO, "dias": {}}
    for d in hay:
        flujos["dias"][d] = {}
        for p in range(3):
            horas = []
            for h in range(24):
                m = od[d][p, h]
                ii, jj = np.nonzero(m >= MIN_FLUJO)
                orden = np.argsort(-m[ii, jj])[:150]
                horas.append([[int(ii[k]), int(jj[k]), int(round(float(m[ii[k], jj[k]])))] for k in orden])
            flujos["dias"][d][PUBLICOS[p]] = horas
    (SAL / "flujos.json").write_text(json.dumps(flujos, separators=(",", ":")), encoding="utf-8")

    # ---- cuencas
    for s, zs in cuenca.items():
        sid = red.ids[s]
        filas = {int(z): [round(float(x) / ndias["laboral"], 1) for x in v] for z, v in zs.items() if v.sum() / ndias["laboral"] >= MIN_ZONA}
        (SAL / "cuencas" / f"{sid}.json").write_text(json.dumps({"id": sid, "zonas": filas}, separators=(",", ":")), encoding="utf-8")
    if zonas:
        nz = zonas_geojson(zonas, SAL / "zonas777.json")
        print(f"  {nz} polígonos de zonas 777", flush=True)

    # ---- accesibilidad: personas que usan los andenes que dependen de cada equipo crítico
    equipos, sin_ruta = [], []
    for sid in red.ids:
        est = json.loads((WEB / "estaciones" / f"{sid}.json").read_text(encoding="utf-8"))
        andenes = {a["id"]: a for a in est["andenes"]}
        def uso(and_id, sentidos, d):
            a = andenes.get(and_id)
            if not a:
                return np.zeros(3)
            m = re.search(r"Direcci[oó]n (.+)$", a["nombre"])
            sen = red.sentido(a["linea"], m.group(1)) if m else 0
            # estación de la combinación cuyo código está en el ID del andén (HE_L2_V1 → estación LH-HE)
            tot = np.zeros(3)
            if "entrada" in sentidos:
                tot = tot + (sube[d].get((sid, a["linea"], sen), 0) if sen else sum(sube[d].get((sid, a["linea"], s), 0) for s in (1, -1)) / 2)
            if "salida" in sentidos:
                tot = tot + (baja[d].get((sid, a["linea"], sen), 0) if sen else sum(baja[d].get((sid, a["linea"], s), 0) for s in (1, -1)) / 2)
            return tot
        for c in est.get("criticos", []):
            per = {}
            for d in hay:
                t = np.zeros(3)
                for x in c["afecta"]:
                    t = t + uso(x["anden"], x["sentido"], d)
                per[d] = [int(round(v)) for v in t]
            equipos.append({"est": sid, "equipo": c["equipo"], "tipo": c["tipo"], "arco": c["arcos"][0],
                            "andenes": c["andenes_afectados"], "total_andenes": c["total_andenes"],
                            "afecta": c["afecta"], "personas": per})
        m = est["metricas"]
        if m["accesibilidad"] != "completa":
            i = idx[sid]
            sin_ruta.append({"est": sid, "accesibilidad": m["accesibilidad"],
                             "personas": {d: [int(round(ent[d][p][i].sum() + sal[d][p][i].sum())) for p in range(3)] for d in hay}})
    equipos.sort(key=lambda e: -e["personas"].get("laboral", [0])[0])
    # personas que entran o salen a la calle por estación (base para la proporción de cada equipo)
    calle = {}
    for d in hay:
        tot_e = defaultdict(lambda: np.zeros(3))
        for (s_, l_, sen_), v in sube[d].items():
            tot_e[s_] += v
        for (s_, l_, sen_), v in baja[d].items():
            tot_e[s_] += v
        calle[d] = {k: [int(round(x)) for x in v] for k, v in tot_e.items()}
    (SAL / "accesibilidad.json").write_text(json.dumps({"equipos": equipos, "sin_ruta": sin_ruta, "calle": calle}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # ---- metadatos y capítulos del recorrido guiado (cifras calculadas, no escritas a mano)
    def top(d, p, h0, h1, k=3, m="ent"):
        arr = (ent if m == "ent" else sal)[d][p][:, h0:h1].sum(axis=1)
        o = np.argsort(-arr)[:k]
        return [(red.E[red.ids[i]]["nombre"], int(arr[i])) for i in o]
    tot = {d: {PUBLICOS[p]: int(ent[d][p].sum()) for p in range(3)} for d in hay}
    curva = ent["laboral"][0].sum(axis=0) if "laboral" in hay else None
    punta = int(np.argmax(curva[:24])) if curva is not None else 15
    punta_t = int(24 + np.argmax(curva[24:])) if curva is not None else 37
    am = ent["laboral"][1].sum(axis=0) if "laboral" in hay else None
    am_pico = int(np.argmax(am)) if am is not None else 21
    es = ent["laboral"][2].sum(axis=0) if "laboral" in hay else None
    es_pico = int(np.argmax(es[24:]) + 24) if es is not None else 27
    hh = lambda i: f"{i // 2:02d}:{'30' if i % 2 else '00'}"
    mil = lambda n: f"{int(round(n)):,}".replace(",", ".")
    def lista(xs):
        xs = list(xs)
        return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " y " + xs[-1]
    valle = lambda arr: 100 * arr[20:34].sum() / max(1, arr.sum())
    cl = carga["laboral"][0].sum(axis=0) if "laboral" in hay else np.zeros(1)
    l_, a_, b_ = red.tramos[int(np.argmax(cl))]
    carga_top_txt = f"{red.E[a_]['nombre']} → {red.E[b_]['nombre']} en la {l_.replace('L', 'Línea ')}"

    meta = {
        "fuente": "Tablas de viajes DTPM (transacciones bip!), abril 2026",
        "fechas": fechas, "dias_disponibles": hay, "publicos": list(PUBLICOS), "totales": tot,
        "acceso": {d: {"pie": int(acceso[d][:, 0].sum()), "bus": int(acceso[d][:, 1].sum()), "otro": int(acceso[d][:, 2].sum())} for d in hay},
        "privacidad": f"Solo agregados: estación × media hora, pares con ≥ {MIN_FLUJO} viajes por hora, zonas con ≥ {MIN_ZONA} entradas.",
        "capitulos": [
            {"titulo": "¿Cuándo despierta la red?", "dia": "laboral", "publico": None, "capa": "demanda", "t": 12,
             "cifra": mil(ent['laboral'][0][:, 12].sum()), "unidad": "entradas entre 6:00 y 6:30",
             "texto": f"Las primeras estaciones en llenarse están en la periferia: {lista(n for n, _ in top('laboral', 0, 12, 13))}."},
            {"titulo": "¿Cuándo es la punta de la mañana?", "dia": "laboral", "publico": None, "capa": "demanda", "t": punta,
             "cifra": mil(curva[punta]), "unidad": f"entradas entre {hh(punta)} y {hh(punta + 1)}",
             "texto": f"Es el máximo de la mañana. Las estaciones con más entradas son {lista(f'{n} ({mil(v)})' for n, v in top('laboral', 0, punta, punta + 1))}."},
            {"titulo": "¿Hacia dónde va la gente?", "dia": "laboral", "publico": None, "capa": "flujos", "t": punta,
             "cifra": mil(od['laboral'][0, punta // 2].sum()), "unidad": f"viajes entre estaciones de {hh(punta // 2 * 2)} a {hh(punta // 2 * 2 + 2)}",
             "texto": "Las líneas de deseo unen los pares de estaciones con más viajes en esa hora. La curva de cada línea se dobla hacia la derecha del sentido del viaje, así se distingue la ida de la vuelta."},
            {"titulo": "¿Qué tramos se cargan más?", "dia": "laboral", "publico": None, "capa": "carga", "t": punta,
             "cifra": mil(cl.max()), "unidad": "personas al día en el tramo más cargado",
             "texto": f"El tramo más cargado es {carga_top_txt}. La carga se estima asignando cada viaje por la ruta con menos tramos y combinaciones, en cada sentido."},
            {"titulo": "¿Cómo viajan las personas mayores?", "dia": "laboral", "publico": "mayor", "capa": "demanda", "t": am_pico,
             "cifra": f"{round(valle(am))} %", "unidad": "de sus entradas ocurre entre 10:00 y 17:00",
             "texto": f"En el total de usuarios esa proporción es {round(valle(curva))} %. Las personas mayores hacen {mil(tot['laboral']['mayor'])} entradas en un día laboral; su máximo es a las {hh(am_pico)} y donde más entran es en {lista(n for n, _ in top('laboral', 1, 0, 48))}."},
            {"titulo": "¿Y los estudiantes?", "dia": "laboral", "publico": "estudiante", "capa": "demanda", "t": es_pico,
             "cifra": f"{round(100 * tot['laboral']['estudiante'] / max(1, tot['laboral']['todos']))} %", "unidad": "de las entradas de un día laboral",
             "texto": f"Son {mil(tot['laboral']['estudiante'])} entradas en el día. En la tarde su máximo es a las {hh(es_pico)}. Donde más entran: {lista(n for n, _ in top('laboral', 2, 0, 48))}."},
            {"titulo": "¿Cómo es la tarde de regreso?", "dia": "laboral", "publico": None, "capa": "demanda", "t": punta_t,
             "cifra": mil(curva[punta_t]), "unidad": f"entradas entre {hh(punta_t)} y {hh(punta_t + 1)}",
             "texto": f"El flujo se invierte: el centro y el oriente se vacían. Más entradas en {lista(n for n, _ in top('laboral', 0, punta_t, punta_t + 1))}."},
            {"titulo": "¿Qué cambia el fin de semana?", "dia": "sabado" if "sabado" in hay else "laboral", "publico": None, "capa": "demanda", "t": 26,
             "cifra": f"{round(100 * tot['sabado']['todos'] / max(1, tot['laboral']['todos']))} %" if "sabado" in hay else "", "unidad": "es la demanda del sábado respecto de un día laboral",
             "texto": (f"El sábado son {mil(tot['sabado']['todos'])} entradas y el domingo {mil(tot.get('domingo', {}).get('todos', 0))}. La demanda se reparte a lo largo del día, sin una punta marcada." if "sabado" in hay else "")},
            {"titulo": "¿De dónde viene la gente?", "dia": "laboral", "publico": None, "capa": "cuencas", "t": punta, "estacion": "PM",
             "cifra": f"{round(100 * acceso['laboral'][:, 1].sum() / max(1, acceso['laboral'].sum()))} %", "unidad": "de las entradas de un día laboral llega en bus",
             "texto": "La cuenca muestra las zonas 777 donde empiezan los viajes de quienes entran a una estación, a pie o en bus. Elige cualquier estación para ver la suya."},
        ],
    }
    (SAL / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Listo: {SAL}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--viajes", required=True, help="carpeta con AAAA-MM-DD.viajes.csv.gz")
    ap.add_argument("--zonas", help="shapefile de zonas 777 (.shp)")
    ap.add_argument("--cache", action="store_true", help="reutilizar bip_cache.pkl de una corrida anterior")
    a = ap.parse_args()
    main(a.viajes, a.zonas, a.cache)
    from pipeline import catalogo   # costos.json usa la demanda: se regenera con la nueva
    catalogo.main()
