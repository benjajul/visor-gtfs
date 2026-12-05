"""
Layout 3D de una estación a partir del grafo de pathways.

Los nodos genéricos del feed NO tienen coordenadas, por lo que la geometría se
reconstruye así:

  Z  → nivel (levels.txt). El orden vertical se valida con la semántica TOP/BOT
       de escaleras y ascensores, y la altura entre niveles se estima con la
       cantidad de peldaños (stair_count × 0,17 m).
  XY → "stress majorization" (SMACOF): se buscan posiciones cuyas distancias
       horizontales respeten las distancias del grafo (length de cada arco y
       recorrido horizontal estimado de escaleras), con anclas reales:
         • Andenes y zonas de embarque: fijos, orientados según el trazado de
           la línea (shapes.txt).
         • Accesos: ancla suave a su coordenada real (stops.txt).
         • Ascensores: TOP/INT/BOT colapsados en una sola columna vertical.
"""
from __future__ import annotations

import math
from collections import Counter

import numpy as np
from collections import defaultdict

PELDANO_ALTO = 0.17       # m por peldaño
PELDANO_HUELLA = 0.30     # m horizontales por peldaño
ALTURA_NIVEL_DEFECTO = 5.0
LARGO_ANDEN = 130.0       # m
SEPARACION_VIAS = 6.0     # m desde el eje a cada andén


class UnionFind:
    def __init__(self, items):
        self.p = {i: i for i in items}

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[rb] = ra


def proyector(lat0: float, lon0: float):
    kx = 111320.0 * math.cos(math.radians(lat0))
    ky = 110540.0

    def f(lat, lon):
        return ((lon - lon0) * kx, (lat - lat0) * ky)
    return f


def all_pairs(n: int, edges: list[tuple[int, int, float]]) -> np.ndarray:
    D = np.full((n, n), np.inf)
    np.fill_diagonal(D, 0.0)
    for a, b, w in edges:
        if a == b:
            continue
        if w < D[a, b]:
            D[a, b] = D[b, a] = w
    for k in range(n):
        D = np.minimum(D, D[:, k:k + 1] + D[k:k + 1, :])
    return D


def stress_layout(D: np.ndarray, init: np.ndarray, fixed: dict[int, np.ndarray],
                  soft: dict[int, tuple[np.ndarray, float]], iters: int = 500, proyectar=None) -> np.ndarray:
    """SMACOF con anclas fijas y blandas.

    proyectar(X) -> X: restricción geométrica que se aplica después de cada
    iteración (SMACOF proyectado); se usa para no cruzar las vías a nivel de andén.
    """
    n = D.shape[0]
    X = init.copy()
    finite = np.isfinite(D)
    dmax = D[finite].max() if finite.any() else 10.0
    Dm = np.where(finite, D, dmax * 1.3 + 20)
    np.fill_diagonal(Dm, 1.0)
    W = Dm ** -2.0
    np.fill_diagonal(W, 0.0)
    wsum = W.sum(1)
    soft_idx = np.array(list(soft.keys()), dtype=int)
    soft_pos = np.array([soft[i][0] for i in soft_idx]) if len(soft_idx) else np.zeros((0, 2))
    soft_a = np.array([soft[i][1] for i in soft_idx]) * (wsum[soft_idx] if len(soft_idx) else 1)
    fixed_idx = np.array(list(fixed.keys()), dtype=int)
    fixed_pos = np.array([fixed[i] for i in fixed_idx]) if len(fixed_idx) else np.zeros((0, 2))
    np.fill_diagonal(Dm, 0.0)

    for it in range(iters):
        diff = X[:, None, :] - X[None, :, :]
        dist = np.sqrt((diff ** 2).sum(-1)) + 1e-9
        coef = W * Dm / dist
        np.fill_diagonal(coef, 0.0)
        num = (W[:, :, None] * X[None, :, :]).sum(1) + (coef[:, :, None] * diff).sum(1)
        den = wsum.copy()
        if len(soft_idx):
            num[soft_idx] += soft_a[:, None] * soft_pos
            den[soft_idx] += soft_a
        Xn = num / den[:, None]
        if len(fixed_idx):
            Xn[fixed_idx] = fixed_pos
        if proyectar is not None:
            Xn = proyectar(Xn)
        step = np.abs(Xn - X).max()
        X = Xn
        if step < 1e-3 and it > 50:
            break
    return X


class LadoDeVia:
    """Mantiene los nodos del nivel de andén en su lado de la vía.

    A nivel de andén no se puede cruzar la vía: cada nodo de ese nivel se
    asigna al andén más cercano en el grafo y se proyecta al semiplano de ese
    andén (fuera de la franja de vías). Cruzar al otro andén solo es posible
    por otro nivel (pasarela o paso bajo nivel).
    """

    def __init__(self, centro, eje, margen: float = 5.5):
        self.c = np.asarray(centro, float)
        self.a = np.asarray(eje, float)
        self.n = np.array([-self.a[1], self.a[0]])
        self.margen = margen
        self.idx = np.zeros(0, int)
        self.lado = np.zeros(0)

    def asignar(self, idx, lados):
        self.idx = np.asarray(idx, int)
        self.lado = np.asarray(lados, float)

    def __call__(self, X):
        if not len(self.idx):
            return X
        P = X[self.idx] - self.c
        s = P @ self.n
        mal = self.lado * s < self.margen
        if mal.any():
            X = X.copy()
            ajuste = (self.lado[mal] * self.margen - s[mal])[:, None] * self.n[None, :]
            X[self.idx[mal]] = X[self.idx[mal]] + ajuste
        return X

    def lado_de(self, xy):
        return np.sign((np.asarray(xy) - self.c) @ self.n)


def eje_de_linea(shape_pts: np.ndarray | None, p: tuple[float, float]) -> np.ndarray:
    """Vector unitario (en metros locales) del trazado de la línea cerca del punto p.

    shape_pts ya debe venir proyectado al sistema local de la estación.
    """
    if shape_pts is None or len(shape_pts) < 2:
        return np.array([1.0, 0.0])
    d = np.hypot(shape_pts[:, 0] - p[0], shape_pts[:, 1] - p[1])
    i = int(d.argmin())
    # tangente usando puntos a ~±80 m del más cercano
    cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(shape_pts, axis=0).T))])
    a = np.searchsorted(cum, cum[i] - 80)
    b = min(np.searchsorted(cum, cum[i] + 80), len(shape_pts) - 1)
    v = shape_pts[b] - shape_pts[max(a, 0)]
    nv = np.linalg.norm(v)
    if nv < 1e-6:
        return np.array([1.0, 0.0])
    v = v / nv
    if v[0] < 0 or (abs(v[0]) < 1e-6 and v[1] < 0):
        v = -v  # el eje siempre apunta hacia el oriente
    return v


def densificar(arr: np.ndarray, paso: float = 10.0) -> np.ndarray:
    """Interpola una polilínea para que no tenga tramos de más de `paso` metros.

    Los trazados de Metro en shapes.txt son gruesos (≈ un vértice por estación),
    así que sin densificar la tangente cerca de un andén sale del vértice vecino.
    """
    if arr is None or len(arr) < 2:
        return arr
    out = [arr[0]]
    for a, b in zip(arr[:-1], arr[1:]):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / paso)))
        for k in range(1, n + 1):
            out.append(a + (b - a) * k / n)
    return np.array(out)


def eje_de_calle(segs: np.ndarray | None, c, eje_trazado, radio: float = 40.0,
                 tolerancia: float = 25.0, coherencia_min: float = 0.9):
    """Dirección de la calle bajo/junto al andén, tomada de los recorridos de bus.

    segs: (n, 4) segmentos x1, y1, x2, y2 en metros locales (shapes de buses del feed).
    Solo se usan los tramos a menos de `radio` m del centro del andén y que
    difieren menos de `tolerancia` grados del trazado de la línea, para no
    tomar una calle transversal. Devuelve (vector, coherencia, n) o None si
    no hay calle paralela clara (estaciones bajo manzanas, curvas, etc.).
    """
    if segs is None or len(segs) == 0:
        return None
    x1, y1, x2, y2 = segs.T
    dx, dy = x2 - x1, y2 - y1
    L2 = dx * dx + dy * dy
    px, py = c
    t = np.clip(((px - x1) * dx + (py - y1) * dy) / np.maximum(L2, 1e-9), 0, 1)
    d = np.hypot(x1 + t * dx - px, y1 + t * dy - py)
    m = (d < radio) & (L2 > 4)
    if not m.any():
        return None
    th = np.arctan2(dy[m], dx[m])
    w = np.sqrt(L2[m])
    a0 = np.arctan2(eje_trazado[1], eje_trazado[0])
    dif = np.degrees(np.abs(((th - a0) * 2 + np.pi) % (2 * np.pi) - np.pi)) / 2
    k = dif < tolerancia
    if k.sum() < 2:
        return None
    z = (w[k] * np.exp(2j * th[k])).sum()
    coh = abs(z) / w[k].sum()
    if coh < coherencia_min:
        return None
    a = np.angle(z) / 2
    v = np.array([np.cos(a), np.sin(a)])
    if v[0] < 0 or (abs(v[0]) < 1e-6 and v[1] < 0):
        v = -v
    return v, float(coh), int(k.sum())


def cotas_de_nodos(nodes, edges, z_nivel: dict, dec: dict, by_id: dict) -> dict:
    """Cota de cada nodo, ubicando los descansos entre niveles.

    En el modelamiento, una escalera que llega a un descanso y sigue con otro
    tramo no crea un nivel nuevo: el descanso queda con el level_id de uno de
    los niveles, y uno de los tramos aparece con ambos extremos en el mismo
    nivel. Un "descanso" es un grupo de nodos unidos por pasillos que solo son
    extremos de escaleras, mecánicas o ascensores (sin accesos, andenes,
    torniquetes ni nodos genéricos). Se ubica a la cota de su nivel ± el
    desnivel del tramo (peldaños × 0,17 m), acotado entre los niveles que
    conecta. El resto de los nodos queda en la cota de su nivel.
    """
    ids = [n["stop_id"] for n in nodes]
    lvl = {n["stop_id"]: n.get("level_id") for n in nodes}
    z = {s: z_nivel.get(lvl[s], 0.0) for s in ids}
    vert = {"2", "4", "5"}
    horiz = defaultdict(set)
    vecinos_v = defaultdict(list)          # nodo -> [(otro, arco)]
    extremo_vertical = set()
    for e in edges:
        a, b = e["from_stop_id"], e["to_stop_id"]
        if a not in z or b not in z:
            continue
        if e["pathway_mode"] in vert:
            extremo_vertical.update((a, b))
            vecinos_v[a].append((b, e)); vecinos_v[b].append((a, e))
        elif lvl[a] == lvl[b]:
            horiz[a].add(b); horiz[b].add(a)
    # componentes por pasillos
    comp, grupos = {}, []
    for s in ids:
        if s in comp:
            continue
        pila, g = [s], []
        comp[s] = len(grupos)
        while pila:
            u = pila.pop(); g.append(u)
            for v in horiz[u]:
                if v not in comp:
                    comp[v] = len(grupos); pila.append(v)
        grupos.append(g)

    def es_descanso(g):
        return all(u in extremo_vertical and dec.get(u, {}).get("categoria") not in ("acceso", "anden", "embarque")
                   and by_id.get(u, {}).get("location_type") in ("3", None, "")
                   for u in g) and len(g) <= 6

    def desnivel(e, desde):
        try:
            sc = abs(float(e.get("stair_count") or "nan"))
        except ValueError:
            return None
        if sc != sc or sc == 0 or e["pathway_mode"] == "5":
            return None
        a, b = e["from_stop_id"], e["to_stop_id"]
        ea, eb = dec.get(a, {}).get("extremo"), dec.get(b, {}).get("extremo")
        sube = None                              # ¿b está más arriba que a?
        if ea == "superior" or eb == "inferior":
            sube = False
        elif ea == "inferior" or eb == "superior":
            sube = True
        else:
            try:
                sube = float(e["stair_count"]) > 0
            except ValueError:
                return None
        h = sc * PELDANO_ALTO * (1 if sube else -1)
        return h if desde == a else -h          # desnivel visto desde `desde` hacia el otro extremo

    fijo = {i for i, g in enumerate(grupos) if not es_descanso(g)}
    cambiado = True
    while cambiado:
        cambiado = False
        for i, g in enumerate(grupos):
            if i in fijo:
                continue
            for u in g:
                for v, e in vecinos_v[u]:
                    if comp[v] in fijo and lvl[v] == lvl[u]:
                        h = desnivel(e, v)
                        if h is None:
                            continue
                        zz = z[v] + h
                        otros = [z_nivel.get(lvl[w], 0.0) for x in g for w, _ in vecinos_v[x]] + [z[v]]
                        zz = min(max(zz, min(otros)), max(otros))
                        for x in g:
                            z[x] = round(zz, 2)
                        fijo.add(i); cambiado = True
                        break
                if i in fijo:
                    break
    return z


def _prefijo(level_id: str) -> str:
    return level_id.rsplit(":", 1)[0]


def cotas_de_niveles(lvl_ids, lidx, edges, by_id, dec, nodes):
    """Estima la cota (m) de cada nivel.

    Criterio (especificación GTFS): el ORDEN vertical lo define level_index
    (mayor índice = más arriba; 0 = superficie). Las ALTURAS se estiman con los
    peldaños de las escaleras (|stair_count| × 0,17 m) mediante mínimos
    cuadrados:

        z[to] - z[from] = s · h     para cada conexión vertical

    s = signo(level_index[to] - level_index[from]). Solo si ambos niveles tienen
    el mismo índice (frecuente en estaciones de combinación con sub-prefijos,
    p. ej. PZA:L0 y PZ-PZA:L0) el sentido se decide por los sufijos TOP/BOT y
    el signo de stair_count. Las contradicciones se informan en el reporte de
    calidad. El nivel con más accesos queda en z = 0.
    """
    notas = []
    k = {l: i for i, l in enumerate(lvl_ids)}
    n = len(lvl_ids)
    rows, rhs, w = [], [], []

    def eq(i, j, d, peso):
        r = np.zeros(n); r[j] += 1; r[i] -= 1
        rows.append(r); rhs.append(d); w.append(peso)

    for e in edges:
        a, b = e["from_stop_id"], e["to_stop_id"]
        la, lb = by_id[a].get("level_id"), by_id[b].get("level_id")
        if not la or not lb or la == lb:
            continue
        m = e["pathway_mode"]
        try:
            sc = float(e["stair_count"]) if e.get("stair_count") not in (None, "") else None
        except ValueError:
            sc = None
        if lidx[la] != lidx[lb]:
            sgn = 1.0 if lidx[lb] > lidx[la] else -1.0
        else:
            votos = 0.0
            ea, eb = dec[a].get("extremo"), dec[b].get("extremo")
            if ea == "superior" and eb == "inferior":
                votos -= 1
            elif ea == "inferior" and eb == "superior":
                votos += 1
            if sc:
                votos += 1 if sc > 0 else -1
            sgn = 0.0 if votos == 0 else (1.0 if votos > 0 else -1.0)
        if m in ("2", "4", "5") or sc:
            if sc:
                h, peso = abs(sc) * PELDANO_ALTO, 1.0
            else:
                h, peso = ALTURA_NIVEL_DEFECTO * max(1, abs(lidx[lb] - lidx[la])), 0.25
            eq(k[la], k[lb], sgn * h, peso if sgn else 0.05)
        else:
            eq(k[la], k[lb], 0.0, 0.05)  # pasillo entre niveles: desnivel pequeño

    # previa débil: separación mínima por diferencia de índice (estabiliza niveles mal conectados)
    for i, x in enumerate(lvl_ids):
        for y in lvl_ids[i + 1:]:
            if lidx[x] != lidx[y]:
                eq(k[x], k[y], (lidx[y] - lidx[x]) * ALTURA_NIVEL_DEFECTO, 0.02)

    acc = Counter(by_id[s["stop_id"]].get("level_id") for s in nodes if s.get("location_type") == "2")
    acc.pop(None, None)
    calle = acc.most_common(1)[0][0] if acc else min(lvl_ids, key=lambda l: abs(lidx[l]))
    r = np.zeros(n); r[k[calle]] = 1
    rows.append(r); rhs.append(0.0); w.append(10.0)

    A = np.array(rows) * np.array(w)[:, None]
    bvec = np.array(rhs) * np.array(w)
    z = np.linalg.lstsq(A, bvec, rcond=None)[0] if n else np.zeros(0)

    # coherencia con la calle (guía de modelamiento: calle = 0, subterráneos < 0, elevados > 0;
    # una zona intermedia comparte el índice del piso superior y queda bajo él)
    zc = z[k[calle]]
    for l in lvl_ids:
        if l == calle:
            continue
        if lidx[l] < lidx[calle]:
            z[k[l]] = min(z[k[l]], zc - 1.5)
        elif lidx[l] == lidx[calle]:
            z[k[l]] = min(z[k[l]], zc)
        else:
            z[k[l]] = max(z[k[l]], zc + 1.5)

    # garantizar que el orden respete level_index dentro de cada prefijo
    pref = {}
    for l in lvl_ids:
        pref.setdefault(_prefijo(l), []).append(l)
    for ls in pref.values():
        ls = sorted(ls, key=lambda l: lidx[l])
        for x, y in zip(ls, ls[1:]):
            if lidx[y] > lidx[x] and z[k[y]] < z[k[x]] + 1.5:
                z[k[y]] = z[k[x]] + 1.5
    z -= z[k[calle]]

    if lidx[calle] != 0:
        notas.append(("info", f"El nivel de acceso ({calle}) tiene level_index={lidx[calle]:g}; "
                              f"la especificación GTFS sugiere 0 para la superficie."))
    if any(lidx[l] > lidx[calle] for l in lvl_ids):
        sup = [l for l in lvl_ids if lidx[l] > lidx[calle]]
        notas.append(("info", f"Niveles sobre la calle según level_index (estación elevada o numeración invertida): "
                              f"{', '.join(sup)}"))
    out = {l: round(float(z[k[l]]), 2) for l in lvl_ids}
    return out, notas
