"""
Tipología del sistema GTFS-Pathways de Metro de Santiago.

El feed codifica mucha semántica en los identificadores de nodos (stops.txt,
location_type 3) y de arcos (pathways.txt). Este módulo traduce esos códigos a
atributos legibles y estructurados que usa el visor.

Convenciones observadas en el feed (GTFS_20261114_v2):

  Nodos genéricos (location_type=3)
    ESCN_<grupo><n>_<TOP|BOT>   Escalera fija (pathway_mode 2)
    ESC<n>[-N|-S]_<TOP|BOT>     Escalera mecánica (pathway_mode 4)
    ASC<n>_<TOP|BOT|INT>        Ascensor (pathway_mode 5) — INT = parada intermedia
    ASCX<n>                     Ascensor especial / combinación
    PLA<n>_<TOP|BOT>            Plataforma elevadora / salvaescaleras
    RAM_<grupo><n>_<TOP|BOT>    Rampa
    ZNP[N|S|O|P]_<n>            Zona No Pagada (antes de torniquetes)
    ZP[N|S|O|P|C]_<n>           Zona Pagada (después de torniquetes)
    TOR_<n>                     Torniquete
    PMR_<n>                     Acceso para Personas con Movilidad Reducida
    SUB_*, H<n>, EXIT_<n>       Nodos auxiliares (subterráneo, hall, salida)

  <grupo> puede ser:
    A, B, C...  → asociado al acceso A, B, C...
    V1, V2      → asociado a la vía 1 / vía 2 (andén)
    N, S, O, P  → orientación Norte, Sur, Oriente, Poniente
    X           → pasillo de combinación

  Arcos (pathways.txt)
    PAS_*       Pasillo (mode 1)          ESCN*  Escalera (mode 2)
    ESC*        Escalera mecánica (4)      ASC*   Ascensor (5)
    BATERIA_*, B[U|S|N|O|P|C|L]*  Batería de torniquetes (6 entrada / 7 salida)
    *-PMRE / *-PMRS  Puerta PMR de entrada / salida
    PDS_*       Puerta de salida (mode 7)  TOR_*  Torniquete
    PLA*        Plataforma elevadora       RAM_*  Rampa
    PATHWAY_*   Arco genérico

  Andenes (location_type=0)   <EST>_L<línea>_V<vía>
  Zonas de embarque (4)       <EST>:L<línea>-V<vía>_BA_<n>
"""
from __future__ import annotations

import re

PATHWAY_MODES = {
    1: "Pasillo",
    2: "Escalera",
    3: "Pasillo móvil",
    4: "Escalera mecánica",
    5: "Ascensor",
    6: "Torniquete (entrada)",
    7: "Puerta de salida",
}

LOCATION_TYPES = {
    0: "Andén",
    1: "Estación",
    2: "Acceso",
    3: "Nodo genérico",
    4: "Zona de embarque",
}

ORIENTACION = {"N": "Norte", "S": "Sur", "O": "Oriente", "P": "Poniente", "C": "Centro", "E": "Este"}

# Categorías de nodo que usa el visor (estilo y leyenda)
NODE_CATEGORIES = {
    "acceso": "Acceso a calle",
    "anden": "Andén",
    "embarque": "Zona de embarque",
    "znp": "Zona no pagada",
    "zp": "Zona pagada",
    "escalera": "Escalera fija",
    "mecanica": "Escalera mecánica",
    "ascensor": "Ascensor",
    "plataforma": "Plataforma elevadora",
    "rampa": "Rampa",
    "torniquete": "Torniquete / control",
    "otro": "Nodo auxiliar",
}

_EXTREMO = {"TOP": "superior", "BOT": "inferior", "INT": "intermedio"}


def _local(stop_id: str) -> str:
    """Parte local del id (sin el prefijo de estación 'XX:')."""
    return stop_id.split(":", 1)[-1].strip()


def _grupo(g: str | None) -> dict:
    """Interpreta el calificador de grupo: A1, V2, N, X..."""
    out: dict = {}
    if not g:
        return out
    m = re.fullmatch(r"V(\d+)", g)
    if m:
        out["via"] = int(m.group(1))
        return out
    m = re.fullmatch(r"X([A-Z]?)(\d*)", g)
    if m:
        out["combinacion"] = True
        return out
    m = re.fullmatch(r"([A-H])(\d*)", g)
    if m:
        out["acceso"] = m.group(1)
        return out
    if g in ORIENTACION:
        out["orientacion"] = ORIENTACION[g]
    return out


def _quals(tokens: list[str]) -> dict:
    out: dict = {}
    for t in tokens:
        if t in _EXTREMO:
            out["extremo"] = _EXTREMO[t]
        elif t == "S" and "extremo" in out:
            out["variante"] = "S (sentido salida)"
        elif t in ORIENTACION:
            out["orientacion"] = ORIENTACION[t]
        else:
            out.update(_grupo(t))
    return out


def decode_node(stop_id: str, location_type: int, stop_name: str = "") -> dict:
    """Devuelve {categoria, etiqueta, elemento, ...atributos} para un nodo."""
    loc = _local(stop_id)
    info: dict = {"codigo": loc}

    if location_type == 2:
        info.update(categoria="acceso", etiqueta=f"Acceso {loc}", elemento=loc)
        return info

    if location_type == 0:
        m = re.search(r"_L(\w+?)_V(\d+)", stop_id)
        if m:
            info.update(linea=f"L{m.group(1)}", via=int(m.group(2)))
        info.update(categoria="anden", etiqueta=stop_name or f"Andén {loc}")
        return info

    if location_type == 4:
        m = re.search(r"L(\w+?)[-_]V(\d+)[-_]BA_(\d+)", loc)
        if m:
            info.update(linea=f"L{m.group(1)}", via=int(m.group(2)), numero=int(m.group(3)))
        lo = (stop_name or "").lower()
        for k, v in (("ponient", "poniente"), ("orient", "oriente"), ("centr", "centro"),
                     ("medio", "centro"), ("norte", "norte"), ("sur", "sur")):
            if k in lo:
                info["posicion"] = v
                break
        info.update(categoria="embarque", etiqueta=stop_name or f"Zona de embarque {loc}")
        return info

    # ---- nodos genéricos (location_type 3) ----
    tokens = re.split(r"[_]", loc)
    head = tokens[0]
    m = re.fullmatch(r"(ESCN|ESC|ASCX|ASC|PLA|RAM|PMR|TOR|ZNP|ZP|SUB|EXIT|H)([A-Z]*?)(\d*)(?:-([A-Z]))?", head)
    if not m:
        info.update(categoria="otro", etiqueta=loc)
        return info
    tipo, suf, num, guion = m.groups()
    rest = tokens[1:]
    q = _quals(([guion] if guion else []) + rest)

    if tipo in ("ZNP", "ZP"):
        if suf:
            for ch in suf:
                if ch in ORIENTACION:
                    q.setdefault("orientacion", ORIENTACION[ch])
        n = next((t for t in rest if t.isdigit()), num or "")
        cat = "znp" if tipo == "ZNP" else "zp"
        nombre = "Zona no pagada" if cat == "znp" else "Zona pagada"
        etq = f"{nombre} {int(n) if n else ''}".strip()
        if q.get("orientacion"):
            etq += f" ({q['orientacion']})"
        info.update(categoria=cat, etiqueta=etq, **q)
        return info

    elemento_num = num or next((t for t in rest if t.isdigit()), "")
    # n° en grupo tipo ESCN_A1 → elemento A1
    grp = next((t for t in rest if re.fullmatch(r"(?:[A-H]|V|X[A-Z]?)\d+", t)), "")
    mapping = {
        "ESCN": ("escalera", "Escalera"),
        "ESC": ("mecanica", "Escalera mecánica"),
        "ASC": ("ascensor", "Ascensor"),
        "ASCX": ("ascensor", "Ascensor combinación"),
        "PLA": ("plataforma", "Plataforma elevadora"),
        "RAM": ("rampa", "Rampa"),
        "PMR": ("torniquete", "Acceso PMR"),
        "TOR": ("torniquete", "Torniquete"),
        "SUB": ("otro", "Pasillo subterráneo"),
        "EXIT": ("otro", "Salida"),
        "H": ("otro", "Hall"),
    }
    cat, nombre = mapping[tipo]
    n_txt = str(int(elemento_num)) if elemento_num.isdigit() else ""
    if num and grp:
        ident = f"{n_txt} ({grp})"
    else:
        ident = grp or n_txt
    etq = f"{nombre} {ident}".strip()
    if q.get("extremo"):
        etq += f" · extremo {q['extremo']}"
    # clave del elemento físico: todo menos el extremo
    elem_key = re.sub(r"_(TOP|BOT|INT[\w\-]*)(_S)?$", "", loc)
    info.update(categoria=cat, etiqueta=etq, elemento=elem_key, **q)
    return info


def decode_pathway(pathway_id: str, mode: int) -> dict:
    loc = _local(pathway_id)
    info: dict = {"codigo": loc, "modo": PATHWAY_MODES.get(mode, f"modo {mode}")}
    head = re.split(r"[_\-]", loc)[0]
    if head == "PAS":
        sub = loc[4:]
        info["tipo"] = "Pasillo"
        m = re.match(r"(ESCN|ESC|ASC|PLA)", sub)
        if m:
            info["conecta"] = {"ESCN": "escalera", "ESC": "escalera mecánica",
                               "ASC": "ascensor", "PLA": "plataforma"}[m.group(1)]
        m = re.match(r"([A-H])\d", sub)
        if m:
            info["acceso"] = m.group(1)
    elif re.fullmatch(r"B[USNOPCL]{1,3}|BATERIA|TOR", head):
        info["tipo"] = "Batería de torniquetes" if head != "TOR" else "Torniquete"
        side = head[1:] if head.startswith("B") and head != "BATERIA" else ""
        if side and side != "U":
            info["orientacion"] = " ".join(ORIENTACION.get(c, c) for c in side if c in ORIENTACION)
        if "PMRE" in loc or "PRME" in loc:
            info["tipo"] = "Puerta PMR (entrada)"
        elif "PMRS" in loc or "PRMS" in loc:
            info["tipo"] = "Puerta PMR (salida)"
    elif head == "PDS":
        info["tipo"] = "Puerta de salida"
    elif head.startswith("PMR"):
        info["tipo"] = "Puerta PMR"
    elif head.startswith("ESCN"):
        info["tipo"] = "Escalera fija"
    elif head.startswith("ESC"):
        info["tipo"] = "Escalera mecánica"
    elif head.startswith("ASC"):
        info["tipo"] = "Ascensor"
    elif head.startswith("PLA"):
        info["tipo"] = "Plataforma elevadora"
    elif head.startswith("RAM"):
        info["tipo"] = "Rampa"
    else:
        info["tipo"] = PATHWAY_MODES.get(mode, "Arco")
    return info
