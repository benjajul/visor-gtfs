"""
Genera el informe consolidado de la revisión GTFS-Pathways vs. esquemas de Metro.

    python revision/generar_informe.py

Lee los hallazgos registrados en revision/notas.py y escribe:
    revision/revision_esquemas.md   informe legible
    revision/hallazgos.csv          una fila por hallazgo (Excel, separador ;)
"""
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent

ns = {}
exec((AQUI / "notas.py").read_text(encoding="utf-8"), ns)
NOTAS_ORIGINALES = ns["NOTAS"]

# ---------------------------------------------------------------- criterio de clasificación
# El GTFS es la referencia: es más riguroso que los esquemas, que son orientativos.
#   diferencia  → inconsistencia interna del GTFS (contra la guía o contra sí mismo): corregir.
#   verificar   → el esquema muestra algo distinto al GTFS: confirmar antes de tocar el GTFS.
#   criterio    → diferencia que responde a un criterio de modelamiento (no es error).
#   ok          → coincide.
import re as _re
SOLO_ESQUEMA = {"Accesos", "Niveles", "Escaleras", "Mecánicas de andén", "Plataformas elevadoras",
                "Ascensor de calle", "Control de acceso", "Escaleras mecánicas", "Profundidad de andenes"}
DESCANSO = {"Niveles de escaleras", "Nivel faltante"}

def reclasificar(x):
    x = dict(x)
    t, d = x["tema"], x["detalle"]
    if x["estado"] == "ok":
        return x
    if t in DESCANSO or (t == "Ascensores de calle" and _re.search(r"ambos extremos|mismo nivel", d)):
        x["estado"], x["tema"] = "criterio", "Descansos intermedios"
    elif t == "Puerta PMR":
        x["estado"] = "verificar" if _re.search(r"sin PMRE/PMRS|no la modela|no modela ninguna|sin puertas PMR", d) else "diferencia"
        x["tema"] = "Puerta PMR en un solo sentido" if x["estado"] == "diferencia" else "Puerta PMR del esquema"
    elif t in SOLO_ESQUEMA or t == "Ascensores de calle":
        x["estado"] = "verificar"
    return x

NOTAS = [reclasificar(x) for x in NOTAS_ORIGINALES]

red = json.loads((RAIZ / "web" / "data" / "red.json").read_text(encoding="utf-8"))
nombre = {e["id"]: e["nombre"] for e in red["estaciones"]}
lineas_est = {e["id"]: e["lineas"] for e in red["estaciones"]}
ORDEN_LINEAS = ["L1", "L2", "L3", "L4", "L4A", "L5", "L6"]
ICONO = {"ok": "✅", "diferencia": "⚠️", "verificar": "🔎", "criterio": "ℹ️"}

# ---------------------------------------------------------------- CSV
with open(AQUI / "hallazgos.csv", "w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f, delimiter=";")
    w.writerow(["estacion", "nombre", "linea_esquema", "esquema", "estado", "tema", "detalle"])
    for x in NOTAS:
        w.writerow([x["estacion"], nombre.get(x["estacion"], ""), x["linea"], x["esquema"], x["estado"], x["tema"], x["detalle"]])

# ---------------------------------------------------------------- resumen
por_linea = defaultdict(lambda: defaultdict(list))
for x in NOTAS:
    por_linea[x["linea"]][x["estacion"]].append(x)

def estado_est(items):
    s = {i["estado"] for i in items}
    return "diferencia" if "diferencia" in s else "verificar" if "verificar" in s else "ok"  # 'criterio' cuenta como ok

total_linea = Counter(l for e in red["estaciones"] for l in e["lineas"])

md = []
md.append("# Revisión GTFS-Pathways vs. esquemas de estación de Metro\n")
md.append(f"**Feed:** {red['feed'].get('version')} · **Fuente:** esquemas PDF de metro.cl (`planos/`) y *Guía de Modelamiento V1.0*  ")
md.append("**Método:** comparación visual estación por estación de niveles, accesos, ascensores, escaleras y control de acceso "
          "(baterías y puertas PMR) contra el grafo de pathways. Los esquemas no tienen escala; no se validan longitudes.\n")
md.append("**Criterio:** el GTFS es la referencia. Es más riguroso que los esquemas, que son material de orientación y no siempre "
          "representan la estación con exactitud. Por eso solo se marcan para corregir las inconsistencias **internas** del GTFS "
          "(contra la *Guía de modelamiento* o contra sí mismo). Lo que el esquema muestra distinto queda como punto a verificar.\n")
md.append("Leyenda: ✅ coincide · ⚠️ inconsistencia del GTFS (corregir) · 🔎 el esquema difiere (confirmar en terreno o en planos) · "
          "ℹ️ criterio de modelamiento (no es error)\n")

# ---------------------------------------------------------------- resumen ejecutivo
est_tema = defaultdict(set)
for x in NOTAS:
    if x["estado"] != "ok":
        est_tema[(x["estado"], x["tema"])].add(x["estacion"])
def ne(estado, *temas):
    return len(set().union(*[est_tema.get((estado, t), set()) for t in temas]))
todas = {x["estacion"] for x in NOTAS}
estado_red = Counter(estado_est([x for x in NOTAS if x["estacion"] == e]) for e in todas)
cnt = Counter(x["estado"] for x in NOTAS)
md.append("## Resumen ejecutivo\n")
md.append(f"Se revisaron **{len(todas)} estaciones** ({sum(total_linea.values())} hojas de línea): "
          f"**{cnt['diferencia']} inconsistencias del GTFS** a corregir, **{cnt['verificar']} discrepancias con el esquema** "
          f"a confirmar, {cnt['criterio']} casos que responden a criterios de modelamiento y {cnt['ok']} confirmaciones. "
          f"{estado_red['ok']} estaciones no tienen nada que corregir ni verificar, {estado_red['verificar']} solo tienen "
          f"puntos por confirmar y {estado_red['diferencia']} tienen al menos una inconsistencia.\n")
md.append("En todas las estaciones la estructura coincide con los esquemas: niveles, accesos de calle, ascensores y escaleras "
          "entre niveles. Lo que hay que corregir en el GTFS es de detalle:\n")
md.append(f"1. **Puertas PMR en un solo sentido (prioridad alta).** En {ne('diferencia','Puerta PMR en un solo sentido')} estaciones "
          "la batería tiene la puerta PMR de salida (`-PMRS`) pero no la de entrada (`-PMRE`), o al revés. Como una puerta física "
          "sirve en ambos sentidos, la ruta accesible queda cortada en uno de ellos.")
md.append(f"2. **TOP/BOT invertidos.** En {ne('diferencia','TOP/BOT')} estaciones, sobre todo en los viaductos de L5, hay escaleras "
          "o ascensores con `_TOP` en el nivel inferior.")
md.append(f"3. **Nomenclatura.** {ne('diferencia','Nomenclatura','Nomenclatura de niveles','Nomenclatura PMR','Modo de arco')} estaciones "
          "tienen IDs fuera de la guía: `PATHWAY_xx`, PRME/PRMS, separadores mezclados, prefijos cruzados (LC/LCI, PEG/PZE), "
          "`level_id` que no corresponde a su índice y elementos con un modo que no coincide con su código (por ejemplo `PDS_01` "
          "como escalera mecánica en Estadio Nacional). No cambian la ruta, pero impiden saber qué elemento es cada nodo o arco por su código.")
md.append(f"4. **Grafos repetidos.** Hay pares de estaciones de L5 con arcos idénticos (MT = LP; MA ≈ RA; SI ≈ PB). "
          "Hay que confirmar que las medidas sean las de cada estación.\n")
md.append(f"**Para confirmar ({cnt['verificar']} puntos en {len({e for (st, t), es in est_tema.items() if st == 'verificar' for e in es})} estaciones):**")
md.append(f"- {ne('verificar','Puerta PMR del esquema')} estaciones donde el esquema dibuja una puerta PMR y el GTFS no tiene ninguna "
          "en esa batería. Si la puerta existe, es la corrección más importante para la ruta accesible.")
md.append(f"- {ne('verificar','Accesos')} estaciones con accesos o salidas (malls, intermodales) que el esquema muestra y el GTFS no, o al revés.")
md.append(f"- Ascensores codificados como plataforma (`PLAxx`) en {ne('verificar','Plataformas elevadoras')} estaciones de L4 y L4A, "
          f"y mecánicas de andén en {ne('verificar','Mecánicas de andén')} estaciones de L4.\n")
md.append(f"**Criterio de modelamiento ({cnt['criterio']} casos):** las escaleras o ascensores con ambos extremos en el mismo nivel "
          "corresponden a **descansos intermedios**. Una escalera llega a un descanso y sigue con otro tramo, y como el descanso "
          "no tiene nada de valor, no se registra como nivel. No es un error. El visor ubica estos descansos a su altura real "
          "a partir de los peldaños.\n")
md.append("## Avance por línea\n")
md.append("| Línea | Estaciones en la línea | Revisadas | ✅ Sin pendientes | ⚠️ Con inconsistencias | 🔎 Solo por confirmar |")
md.append("|---|---|---|---|---|---|")
for l in ORDEN_LINEAS:
    ests = por_linea.get(l, {})
    c = Counter(estado_est(v) for v in ests.values())
    md.append(f"| {l} | {total_linea.get(l, 0)} | {len(ests)} | {c['ok']} | {c['diferencia']} | {c['verificar']} |")
md.append("\nLas estaciones de combinación se revisan con la hoja de cada línea. En la línea de su segunda hoja "
          "solo cuentan como revisadas cuando esa hoja se haya revisado.\n")

# ---------------------------------------------------------------- transversales
dif = [x for x in NOTAS if x["estado"] in ("diferencia", "verificar")]
por_tema = defaultdict(list)
for x in dif:
    por_tema[x["tema"]].append(x)

md.append("## Hallazgos que se repiten\n")
md.append("⚠️ = inconsistencia del GTFS · 🔎 = discrepancia con el esquema\n")
DESC = {
    "Puerta PMR en un solo sentido": "La batería tiene la puerta PMR en un solo sentido (casi siempre solo `-PMRS`). Una puerta física sirve en ambos sentidos y se modela como `<BATERIA>-PMRE_01` + `<BATERIA>-PMRS_01`.",
    "Puerta PMR del esquema": "El esquema dibuja una puerta PMR en la batería y el GTFS no tiene ninguna. Hay que confirmar si existe.",
    "Puerta PMR": "El esquema muestra puerta lateral PMR en la batería y el GTFS no la modela, o solo modela un sentido "
                  "(casi siempre falta `-PMRE`, la entrada). Una puerta física sirve en ambos sentidos y se modela como "
                  "`<BATERIA>-PMRE_01` + `<BATERIA>-PMRS_01`.",
    "TOP/BOT": "El nodo `_TOP` quedó en el nivel inferior. Con la convención de la guía (BOT→TOP positivo), "
               "los signos de `stair_count` quedan invertidos respecto de la subida real.",
    "Nomenclatura PMR": "Las puertas PMR existen, pero están codificadas por ascensor (`ASCxx-PMRE`) y no por batería.",
    "Ascensores de calle": "El esquema muestra ascensores en calle que el GTFS no conecta con la calle: los dos extremos "
                           "quedaron en el mismo nivel.",
    "Niveles": "La numeración de niveles del GTFS no coincide con la del esquema.",
    "Niveles de escaleras": "Escaleras de acceso con ambos extremos en el mismo nivel (calle o boletería), cuando deberían unir calle y boletería.",
    "Accesos": "Accesos o salidas que el esquema muestra y el GTFS no (malls, intermodales, un acceso B o C), o con nombre distinto.",
    "Nomenclatura": "IDs fuera del formato de la guía: puertas PMR escritas PRME/PRMS o con guion bajo, prefijos de estación cruzados (LC/LCI), andenes con otro código (DP en DE), espacios, falta de número o PATHWAY_xx.",
    "Mecánicas de andén": "El esquema muestra una escalera mecánica junto a la fija en cada andén; en el GTFS las mecánicas (ESC01-03) tienen ambos extremos en la mesanina y conectan con la zona no pagada, así que ninguna llega al andén.",
    "Nivel faltante": "El esquema tiene un nivel propio (rotonda, tramo intermedio) que el GTFS fusionó con otro, por lo que hay escaleras o ascensores con ambos extremos en el mismo nivel.",
    "Plataformas elevadoras": "Los ascensores del esquema están codificados PLAxx (plataforma elevadora) en el GTFS.",
    "Copia de otra estación": "El grafo de la estación es idéntico, arco por arco, al de otra estación.",
    "Modo de arco": "El modo del arco no corresponde a su código: una puerta de salida o una escalera fija modelada como mecánica, o una escalera modelada como pasillo.",
    "Escaleras": "Faltan escaleras del esquema o hay escaleras que se saltan un nivel.",
    "Nomenclatura de niveles": "level_id fuera del formato `<EST>:L<índice>` o con un prefijo distinto al de la estación.",
}
for tema, xs in sorted(por_tema.items(), key=lambda kv: ({"diferencia": 0, "verificar": 1}[kv[1][0]["estado"]], -len(kv[1]))):
    ests = sorted({x["estacion"] for x in xs})
    md.append(f"{ICONO[xs[0]['estado']]} **{tema}** — {len(ests)} estaci{'ón' if len(ests) == 1 else 'ones'}: {', '.join(ests)}  ")
    md.append(DESC.get(tema, "") + "\n")

# ---------------------------------------------------------------- detalle
md.append("## Detalle por estación\n")
for l in ORDEN_LINEAS:
    ests = por_linea.get(l)
    if not ests:
        continue
    md.append(f"### {l}\n")
    md.append("| Estación | Esquema | Estado | Tema | Detalle |")
    md.append("|---|---|---|---|---|")
    for est in sorted(ests, key=lambda e: nombre.get(e, e)):
        items = sorted(ests[est], key=lambda i: {"diferencia": 0, "verificar": 1, "criterio": 2, "ok": 3}[i["estado"]])
        for k, i in enumerate(items):
            nom = f"**{nombre.get(est, est)}** ({est})" if k == 0 else ""
            md.append(f"| {nom} | {i['esquema']} | {ICONO[i['estado']]} | {i['tema']} | {i['detalle']} |")
    md.append("")

pend = [l for l in ORDEN_LINEAS if len(por_linea.get(l, {})) < total_linea.get(l, 0)]
md.append("## Pendiente\n")
if pend:
    md.append("Líneas por revisar: " + ", ".join(f"{l} ({total_linea[l] - len(por_linea.get(l, {}))} estaciones)" for l in pend) + ".\n")
else:
    md.append("Toda la red está revisada. Lo pendiente son los puntos 🔎, que hay que confirmar en terreno o en planos de detalle.\n")
md.append("Los avisos automáticos de cada estación (TOP/BOT, puertas PMR, nomenclatura) están en `web/data/calidad.csv` "
          "y en la pestaña *Calidad* del visor.\n")

(AQUI / "revision_esquemas.md").write_text("\n".join(md), encoding="utf-8")
print(f"{len(NOTAS)} hallazgos · {len({x['estacion'] for x in NOTAS})} estaciones → revision_esquemas.md, hallazgos.csv")
