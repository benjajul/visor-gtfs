# Revisión GTFS-Pathways vs. esquemas de estación de Metro

**Feed:** V171.20261114 · **Fuente:** esquemas PDF de metro.cl (`planos/`) y *Guía de Modelamiento V1.0*  
**Método:** comparación visual estación por estación de niveles, accesos, ascensores, escaleras y control de acceso (baterías y puertas PMR) contra el grafo de pathways. Los esquemas no tienen escala; no se validan longitudes.

**Criterio:** el GTFS es la referencia. Es más riguroso que los esquemas, que son material de orientación y no siempre representan la estación con exactitud. Por eso solo se marcan para corregir las inconsistencias **internas** del GTFS (contra la *Guía de modelamiento* o contra sí mismo). Lo que el esquema muestra distinto queda como punto a verificar.

Leyenda: ✅ coincide · ⚠️ inconsistencia del GTFS (corregir) · 🔎 el esquema difiere (confirmar en terreno o en planos) · ℹ️ criterio de modelamiento (no es error)

## Resumen ejecutivo

Se revisaron **126 estaciones** (143 hojas de línea): **103 inconsistencias del GTFS** a corregir, **85 discrepancias con el esquema** a confirmar, 21 casos que responden a criterios de modelamiento y 142 confirmaciones. 23 estaciones no tienen nada que corregir ni verificar, 22 solo tienen puntos por confirmar y 81 tienen al menos una inconsistencia.

En todas las estaciones la estructura coincide con los esquemas: niveles, accesos de calle, ascensores y escaleras entre niveles. Lo que hay que corregir en el GTFS es de detalle:

1. **Puertas PMR en un solo sentido (prioridad alta).** En 23 estaciones la batería tiene la puerta PMR de salida (`-PMRS`) pero no la de entrada (`-PMRE`), o al revés. Como una puerta física sirve en ambos sentidos, la ruta accesible queda cortada en uno de ellos.
2. **TOP/BOT invertidos.** En 13 estaciones, sobre todo en los viaductos de L5, hay escaleras o ascensores con `_TOP` en el nivel inferior.
3. **Nomenclatura.** 62 estaciones tienen IDs fuera de la guía: `PATHWAY_xx`, PRME/PRMS, separadores mezclados, prefijos cruzados (LC/LCI, PEG/PZE), `level_id` que no corresponde a su índice y elementos con un modo que no coincide con su código (por ejemplo `PDS_01` como escalera mecánica en Estadio Nacional). No cambian la ruta, pero impiden saber qué elemento es cada nodo o arco por su código.
4. **Grafos repetidos.** Hay pares de estaciones de L5 con arcos idénticos (MT = LP; MA ≈ RA; SI ≈ PB). Hay que confirmar que las medidas sean las de cada estación.

**Para confirmar (85 puntos en 67 estaciones):**
- 35 estaciones donde el esquema dibuja una puerta PMR y el GTFS no tiene ninguna en esa batería. Si la puerta existe, es la corrección más importante para la ruta accesible.
- 15 estaciones con accesos o salidas (malls, intermodales) que el esquema muestra y el GTFS no, o al revés.
- Ascensores codificados como plataforma (`PLAxx`) en 10 estaciones de L4 y L4A, y mecánicas de andén en 6 estaciones de L4.

**Criterio de modelamiento (21 casos):** las escaleras o ascensores con ambos extremos en el mismo nivel corresponden a **descansos intermedios**. Una escalera llega a un descanso y sigue con otro tramo, y como el descanso no tiene nada de valor, no se registra como nivel. No es un error. El visor ubica estos descansos a su altura real a partir de los peldaños.

## Avance por línea

| Línea | Estaciones en la línea | Revisadas | ✅ Sin pendientes | ⚠️ Con inconsistencias | 🔎 Solo por confirmar |
|---|---|---|---|---|---|
| L1 | 27 | 27 | 5 | 18 | 4 |
| L2 | 26 | 26 | 11 | 10 | 5 |
| L3 | 21 | 21 | 1 | 14 | 6 |
| L4 | 23 | 23 | 4 | 12 | 7 |
| L4A | 6 | 6 | 1 | 5 | 0 |
| L5 | 30 | 30 | 5 | 21 | 4 |
| L6 | 10 | 10 | 5 | 5 | 0 |

Las estaciones de combinación se revisan con la hoja de cada línea. En la línea de su segunda hoja solo cuentan como revisadas cuando esa hoja se haya revisado.

## Hallazgos que se repiten

⚠️ = inconsistencia del GTFS · 🔎 = discrepancia con el esquema

⚠️ **Nomenclatura** — 50 estaciones: AG, AV, BA-BQ, BIL, BIO, CAR, CCH, CER, CN, COL, DE, EI, ESP, HOS, IRA-IR, LC-LCI, LE-LEN, LF, LGR, LIB, LOR, LP, LQU, LS, LV, MA, MAT, MT, NUN-NUO, PB, PM, PPA, PR, PT, PU, PZC, RA, SA, SBO, SI, SJU, SP-SO, SRA, SRO, TO, TRI, VFR, VIV, VMA-VIM, VVA-VV  
IDs fuera del formato de la guía: puertas PMR escritas PRME/PRMS o con guion bajo, prefijos de estación cruzados (LC/LCI), andenes con otro código (DP en DE), espacios, falta de número o PATHWAY_xx.

⚠️ **Puerta PMR en un solo sentido** — 23 estaciones: AG, AL, AN-NA, BL, EL, EM, GL, LA, LC-LCI, LD, LM, NP, PJ, PM, PQ, PR, PV, RP, SB, SL, UC, US, VVA-VV  
La batería tiene la puerta PMR en un solo sentido (casi siempre solo `-PMRS`). Una puerta física sirve en ambos sentidos y se modela como `<BATERIA>-PMRE_01` + `<BATERIA>-PMRS_01`.

⚠️ **TOP/BOT** — 13 estaciones: AG, CV, ESN, HSR, MA, NU-NUB, PE, PEG-PZE, PR, PU, PZ-PZA, RA, SJ  
El nodo `_TOP` quedó en el nivel inferior. Con la convención de la guía (BOT→TOP positivo), los signos de `stair_count` quedan invertidos respecto de la subida real.

⚠️ **Nomenclatura de niveles** — 11 estaciones: BL, CV, FRA-FR, GL, HSR, LC-LCI, LE-LEN, LTO, NUN-NUO, PE, PEG-PZE  
level_id fuera del formato `<EST>:L<índice>` o con un prefijo distinto al de la estación.

⚠️ **Modo de arco** — 3 estaciones: ESN, MEY, PPA  
El modo del arco no corresponde a su código: una puerta de salida o una escalera fija modelada como mecánica, o una escalera modelada como pasillo.

⚠️ **Nomenclatura PMR** — 2 estaciones: CH-UCH, TB-TOB  
Las puertas PMR existen, pero están codificadas por ascensor (`ASCxx-PMRE`) y no por batería.

🔎 **Puerta PMR del esquema** — 35 estaciones: BE, BR, CAR, CB, CV, DS, ESP, FCV, FER, HM, LCR, LE-LEN, LIB, LP, LS, MA, MAT, MEY, MQ, MT, NU-NUB, NUN-NUO, PAL, PE, PEG-PZE, PI, PPA, PQU, PU, PZC, RA, RC, SA, SJ, VFR  
El esquema dibuja una puerta PMR en la batería y el GTFS no tiene ninguna. Hay que confirmar si existe.

🔎 **Accesos** — 15 estaciones: AV, BL, CH-UCH, CV, LC-LCI, LE-LEN, LF, LME, LO, MA, MM, PB, PEG-PZE, PT, TB-TOB  
Accesos o salidas que el esquema muestra y el GTFS no (malls, intermodales, un acceso B o C), o con nombre distinto.

🔎 **Plataformas elevadoras** — 10 estaciones: ECO, LC-LCI, LGR, LQU, PIN, RMA, SJE, SJU, SRA, TRI  
Los ascensores del esquema están codificados PLAxx (plataforma elevadora) en el GTFS.

🔎 **Mecánicas de andén** — 6 estaciones: BIL, COL, LME, LOR, PDG, SBO  
El esquema muestra una escalera mecánica junto a la fija en cada andén; en el GTFS las mecánicas (ESC01-03) tienen ambos extremos en la mesanina y conectan con la zona no pagada, así que ninguna llega al andén.

🔎 **Niveles** — 5 estaciones: AN-NA, LH-HE, PJ, PQ, RC  
La numeración de niveles del GTFS no coincide con la del esquema.

🔎 **Escaleras** — 3 estaciones: FER, HSR, LS  
Faltan escaleras del esquema o hay escaleras que se saltan un nivel.

🔎 **Control de acceso** — 2 estaciones: BA-BQ, LH-HE  


🔎 **Copia de otra estación** — 2 estaciones: MA, MT  
El grafo de la estación es idéntico, arco por arco, al de otra estación.

🔎 **Ascensor de calle** — 1 estación: CH-UCH  


🔎 **Escaleras mecánicas** — 1 estación: EL  


🔎 **Profundidad de andenes** — 1 estación: LH-HE  


🔎 **Ascensores de calle** — 1 estación: SJ  
El esquema muestra ascensores en calle que el GTFS no conecta con la calle: los dos extremos quedaron en el mismo nivel.

## Detalle por estación

### L1

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **Alcántara** (AL) | AL | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR en la batería; el GTFS solo modela la salida (BU-PMRS_01). Falta BU-PMRE_01. |
|  | AL | ✅ | General | Niveles, accesos A-B, 3 ascensores y escaleras (A, B, 4 a andén) coinciden. |
| **Baquedano** (BA-BQ) | BA | 🔎 | Control de acceso | El GTFS modela dos baterías (BU-L1, BU-L5) y codifica las puertas PMR como ASC03-PMRE/PMRS, fuera de la nomenclatura de la guía. La hoja L1 muestra una batería con 2 puertas PMR; la segunda se revisará con la hoja L5. |
|  | BA | ✅ | General | Hoja L1: Calle/Boletería -1/Andén -2 coincide con BA-BQ:L0/L-1/L-2; accesos A-C, ascensor de calle en A, 2 ascensores boletería→andén L1 y escaleras por andén coinciden en lo esencial. |
| **Ecuador** (EC) | EC | ✅ | General | Niveles, accesos A-C, 3 ascensores, escaleras (A-B unida, C, 4 a andén) y 2 puertas PMR coinciden. |
| **El Golf** (GO) | GO | ✅ | General | Niveles, accesos A-B, 3 ascensores, escaleras y puerta PMR (modelada como PMRE+PMRS) coinciden. |
| **Escuela Militar** (EM) | EM | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR en cada una de las 2 baterías; el GTFS solo modela salidas (BPN-PMRS, BPS-PMRS) y la batería BO no tiene PMR. |
|  | EM | ℹ️ | Descansos intermedios | El esquema muestra 2 ascensores en calle (junto a salida A y en Américo Vespucio/Apoquindo). El GTFS no tiene ascensor calle→boletería; los ascensores ASCX1/ASCX2 conectan nodos del mismo nivel SUBCENTRO. |
|  | EM | ✅ | General | Niveles, accesos A-D, 2 ascensores a andén y 8 escaleras a andén coinciden. Los 6 accesos del Subcentro (X*) no aparecen en el esquema de Metro. |
| **Estación Central** (EL) | EL | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR en la batería; el GTFS solo modela la salida (BU_PMRS_01). Falta la entrada PMRE. |
|  | EL | 🔎 | Escaleras mecánicas | El GTFS tiene 4 escaleras fijas + 2 mecánicas (ESC01, ESC02) boletería→andén; el esquema dibuja 4 tramos. |
|  | EL | ✅ | General | Accesos A-C y salida a Estación Alameda EFE (X), ascensor de calle, 4 escaleras a andén y pasarela PMR con ascensores en ambos andenes coinciden. El nivel -1,5 del GTFS corresponde a la pasarela dibujada sobre las vías. |
| **Hernando de Magallanes** (HM) | HM | 🔎 | Puerta PMR del esquema | El esquema muestra puertas PMR a ambos lados de la batería; el GTFS solo tiene BU_01 y PDS_01, sin PMRE/PMRS. |
|  | HM | ✅ | General | Acceso A, ascensor de calle, 2 ascensores a andén y una escalera por andén coinciden. |
| **La Moneda** (LM) | LM | ⚠️ | Puerta PMR en un solo sentido | Ambas baterías (oriente y poniente) muestran puerta PMR; el GTFS solo tiene BO-PMRS_01. Faltan BO-PMRE y las de BP. |
|  | LM | ✅ | General | Accesos A-E, ascensor de calle (D), 2 ascensores y 8 escaleras a andén coinciden. |
| **Las Rejas** (LR) | LR | ✅ | General | Accesos A-D, 2 ascensores de calle (B y D), 2 a andén, escaleras y puerta PMR coinciden. |
| **Los Dominicos** (LD) | LD | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR en cada batería (BO y BP); el GTFS solo tiene BO-PMRS_01. Faltan BO-PMRE y las puertas PMR de BP. |
|  | LD | ✅ | General | Calle/Intermedio -1/Boletería -2/Andén -3 coincide; accesos A-C, ascensor de calle (ASC03) a boletería, 2 ascensores y 6 escaleras a andén. |
| **Los Héroes** (LH-HE) | LH | ✅ | General | Hoja L1: Calle/Boletería -1/Andén -2 coincide con LH:L0/L-1/L-2; accesos A, B, D, E, ascensor de calle en D, batería con puerta PMR, 4 ascensores de combinación. |
| **Los Leones** (LE-LEN) | LE | ⚠️ | Nomenclatura de niveles | El nivel de boletería L1 tiene level_id "LE:-1" (falta la "L"; la guía usa <EST>:L-1). |
|  | LE | 🔎 | Accesos | En el esquema el acceso D es "Salida Av. Suecia"; en el GTFS LE-LEN:D se llama "General Adolfo Holley (D)", igual que E. |
|  | LE | 🔎 | Puerta PMR del esquema | La batería de la boletería L1 tiene puerta PMR en el esquema; el GTFS modela BU-L1_01 sin PMRE/PMRS. |
|  | LE | ✅ | General | Accesos A-E, 2 ascensores de calle (D y C) y ascensores de combinación en andén L1 coinciden. El esquema no dibuja ascensor boletería L1→andén L1: el acceso accesible pasa por L6, consistente con la accesibilidad "parcial". |
| **Manquehue** (MQ) | MQ | 🔎 | Puerta PMR del esquema | El esquema muestra puertas PMR en las baterías; el GTFS no modela ninguna PMRE/PMRS (BN, BO, BP, BS). |
|  | MQ | ✅ | General | Accesos A-F, 2 ascensores de calle (vereda norte y sur de Apoquindo), 2 ascensores y 6 escaleras a andén coinciden. |
| **Manuel Montt** (MM) | MM | 🔎 | Accesos | El esquema muestra escalera "Hacia salida C" desde la boletería; en el GTFS el acceso C se une a ZNP_05 solo con un pasillo (PAS_C1), sin escalera ESCN_C1. |
|  | MM | ✅ | General | Accesos A-D, ascensor de calle (D), 2 ascensores y 4 escaleras a andén y puerta PMR coinciden. |
| **Neptuno** (NP) | NP | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra 2 puertas PMR en la batería; el GTFS solo modela la salida (BU-PMRS_01). |
|  | NP | ℹ️ | Descansos intermedios | Las escaleras de acceso ESCN_A1/ESCN_B1 tienen ambos extremos en NP:L-1; el extremo superior debería estar en NP:L0 (calle), donde están los accesos. |
|  | NP | ✅ | General | Accesos A-B (edificio sobre Av. Dorsal, sin ascensor de calle), 2 ascensores y 4 escaleras a andén coinciden. |
| **Pajaritos** (PJ) | PJ | ⚠️ | Puerta PMR en un solo sentido | La batería principal muestra puerta PMR; el GTFS solo modela BO-PMRS_01 (falta la entrada). |
|  | PJ | 🔎 | Niveles | El esquema muestra Calle 1 / Boletería -1 / Andén -2; el GTFS usa PJ:L0_ST (0), PJ:L0_MZ "Nivel 0 – Boletería" (0) y PJ:L-1 Andenes (-1). |
|  | PJ | ✅ | General | Accesos A-C e Intermodal Pajaritos (X, Y), 2 ascensores y 4 escaleras a andén coinciden. |
| **Pedro de Valdivia** (PV) | PV | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra 2 puertas PMR en la batería; el GTFS solo modela la salida (BU-PMRS_01). |
|  | PV | ✅ | General | Accesos A-D, ascensor de acceso en Providencia/Marchant Pereira, 2 ascensores y 4 escaleras a andén coinciden. |
| **República** (RP) | RP | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR; el GTFS solo modela la salida (BU-PMRS_01). |
|  | RP | ✅ | General | Accesos A-C (B y C comparten escalera en el esquema), ascensor de calle, 2 ascensores y 4 escaleras a andén coinciden. |
| **Salvador** (SA) | SA | ⚠️ | Nomenclatura | El arco de torniquetes tiene pathway_id "SA: BU" (con espacio y sin número). El nivel -1 se llama "Servicios" en el GTFS y "Boletería" en el esquema. |
|  | SA | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR; el GTFS no la modela. La única salida desde zona pagada pasa por escaleras (PDS_01/02), por eso la estación sale con accesibilidad parcial. |
|  | SA | ℹ️ | Descansos intermedios | El esquema muestra 2 ascensores en calle (junto a B y junto a E). El GTFS tiene ASC03 L0→L-1 y ASC04 con ambos extremos en SA:L-1. |
|  | SA | ✅ | General | Accesos A-E, 2 ascensores y 4 escaleras a andén coinciden. |
| **San Alberto Hurtado** (AH) | AH | ✅ | General | Niveles, accesos A-B, 3 ascensores (1 calle, 2 andén), 2+4 escaleras y batería con 2 puertas PMR coinciden. |
| **San Pablo** (SP-SO) | SP | ⚠️ | Nomenclatura | El torniquete "BU-L1" no lleva número (la guía usa BU_01). |
|  | SP | ✅ | General | Hoja L1: accesos C-D, 2 ascensores boletería→andén L1, ascensores de combinación a L5, escaleras y 2 puertas PMR (BU-L1-PMRE/S) coinciden. El ascensor de calle se revisará con la hoja L5. |
| **Santa Lucía** (SL) | SL | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR; el GTFS solo modela la salida (BU-PMRS_01). |
|  | SL | ✅ | General | Accesos A-B, ascensor de calle (A), 2 ascensores y 4 escaleras a andén coinciden. |
| **Tobalaba** (TB-TOB) | TB | ⚠️ | Nomenclatura PMR | Las puertas PMR están codificadas como ASC03_PMRE/ASC06_PMRE en vez de asociarse a las baterías (BN, BO, BP, BS). Funcionalmente existen. |
|  | TB | ✅ | General | Accesos A-D (E-F pertenecen a MUT), 2 ascensores de calle (B y C), escaleras y alas de combinación con ascensores coinciden. El andén L1 no tiene ascensor propio: la ruta accesible pasa por el ala de combinación L4, tanto en el esquema como en el GTFS. |
| **Universidad Católica** (UC) | UC | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR; el GTFS solo modela la salida (BU-PMRS_01). |
|  | UC | ✅ | General | Accesos A-B, ascensor de calle (B), 2 ascensores y 4 escaleras a andén coinciden. |
| **Universidad de Chile** (CH-UCH) | CH | ⚠️ | Nomenclatura PMR | Las puertas PMR están codificadas como ASC01-PMRE/ASC02-PMRE en vez de asociarse a la batería (BNO, BNP, BSO, BSP, BS). Funcionalmente existen. |
|  | CH | 🔎 | Ascensor de calle | El esquema dibuja el ascensor de calle también en el nivel Intermedio -1; el GTFS lo modela directo L0→L-2 (ASC03) sin parada intermedia. |
|  | CH | ✅ | General | Calle/Intermedio -1/Boletería -2/Andén -3 coincide; accesos A-E y acceso aislado de ascensor (X) en Paseo Serrano; 2 ascensores a andén L1 y 2 de combinación a L3. |
| **Universidad de Santiago** (US) | US | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR; el GTFS solo modela la salida (BU-PMRS_01). |
|  | US | ✅ | General | Accesos A-C y salida Terminal Alameda (X), ascensor de calle (C), 2 ascensores y 4 escaleras a andén coinciden. |
| **Unión Latinoamericana** (LA) | LA | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra una puerta PMR; el GTFS solo modela la salida (BU-PMRS_01). Falta BU-PMRE_01. |
|  | LA | ✅ | General | Niveles, accesos A-C, 3 ascensores y escaleras (A-B unida, C, 4 a andén) coinciden. |

### L2

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **Cementerios** (CE) | CE | ℹ️ | Descansos intermedios | La escalera de acceso ESCN_A1 tiene ambos extremos en CE:L0; el extremo inferior debería estar en la boletería (L-1). |
|  | CE | ✅ | General | Acceso A, ascensor de calle, 2 ascensores y 2 escaleras a andén y puerta PMR coinciden. El nivel -1 se llama "Mesanina" en el GTFS y "Boletería" en el esquema. |
| **Cerro Blanco** (CB) | CB | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en ambas baterías; el GTFS modela BN y BS sin PMRE/PMRS. |
|  | CB | ✅ | General | Accesos A-B y acceso al ascensor en Av. Recoleta (X), ascensor de calle, 2 ascensores y 4 escaleras a andén coinciden. |
| **Ciudad del Niño** (CN) | CN | ⚠️ | Nomenclatura | level_id "CN_L-2" usa guion bajo en vez de dos puntos (CN:L-2); puerta PMR de salida codificada "BU-PRMS_01" (debería ser PMRS). |
|  | CN | ✅ | General | Accesos A-B, ascensor de calle (B), 2 ascensores y 4 escaleras a andén, y puerta PMR en la batería coinciden. |
| **Copa Lo Martinez** (CM) | CM | ✅ | General | Esquema de formato nuevo (distingue escalera fija y mecánica): acceso A con mecánicas y escalera fija, ascensor calle→servicios, 2 ascensores y 4 escaleras a andén, puertas bidireccionales con PMR. Todo coincide. |
| **Departamental** (DE) | DE | ⚠️ | Nomenclatura | Andenes codificados DP_L2_V1/V2 mientras la estación es DE; puertas PMR "BU_PRME_01/BU_PRMS_01" (deberían ser BU-PMRE_01/BU-PMRS_01). |
|  | DE | ✅ | General | Accesos A-B, ascensor de calle (B), 2 ascensores y 4 escaleras a andén y puerta PMR coinciden. |
| **Dorsal** (DO) | DO | ✅ | General | Acceso A, ascensor de calle, 2 ascensores y 2 escaleras a andén y puerta PMR coinciden. |
| **Einstein** (EI) | EI | ⚠️ | Nomenclatura | level_id "EI_L-2" usa guion bajo en vez de dos puntos (EI:L-2). |
|  | EI | ✅ | General | Acceso A, ascensor de calle, 2 ascensores y 2 escaleras a andén y puerta PMR coinciden. |
| **El Bosque** (EB) | EB | ✅ | General | Esquema de formato nuevo: acceso A con mecánicas y escalera fija, ascensor calle→servicios, 2 ascensores y 4 escaleras a andén, puertas bidireccionales con PMR. Todo coincide. |
| **El Llano** (LL) | LL | ✅ | General | Accesos A-C, ascensor de calle (B), 2 ascensores y 4 escaleras a andén y puerta PMR coinciden. |
| **El Parrón** (EP) | EP | ℹ️ | Descansos intermedios | Los accesos A y B se modelan en dos tramos (ESCN_A1/B1 y ESC02/03 con ambos extremos en EP:L0, luego ESCN_A2/B2 a L-1). El esquema muestra un solo tramo; si hay descanso intermedio, debería ser un nivel propio. |
|  | EP | ✅ | General | Accesos A-B, ascensor de calle (B), 2 ascensores y 2 escaleras a andén y puerta PMR coinciden. |
| **Franklin** (FRA-FR) | FR | ⚠️ | Nomenclatura de niveles | El nivel de calle usa el prefijo "FR-FRA:L0" mientras la estación es FRA-FR. |
|  | FR | ✅ | General | Hoja L2: accesos A-B y salida Intermodal Franklin (X), 2 ascensores de calle, boletería con ascensores y combinación a L6 coinciden. |
| **Hospital El Pino** (PI) | PI | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en los dos grupos de puertas bidireccionales; el GTFS solo modela PMR en BS (BN sin PMRE/PMRS). |
|  | PI | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide; accesos A-B, ascensor calle→servicios, servicios→intermedio, 2 a andén y 4 escaleras fijas a andén. |
| **La Cisterna** (LC-LCI) | LC | ⚠️ | Nomenclatura | Prefijos cruzados: en Metro LC = La Cisterna L2 y LCI = L4A. El GTFS usa LCI:L-1/L-2/L-3 para los niveles de L2 y LC:L-1/L-2 para L4A, mientras los andenes se llaman LC_L2 y LCI_L4A (sí coinciden con Metro). |
|  | LC | 🔎 | Accesos | El esquema rotula un "Acceso Intermodal La Cisterna / Centro Comercial" en los niveles -1 y -2; el GTFS no lo tiene como acceso propio. |
|  | LC | ✅ | General | Hoja L2: accesos A-G, ascensores de calle y plataformas, Intermedio -1/Boletería -2/Andén -3 y combinación a L4A coinciden. |
| **Lo Ovalle** (LO) | LO | 🔎 | Accesos | El esquema rotula "Salida Intermodal Lo Ovalle / Persa" y "Salida Taxis colectivos / Galería comercial" como salidas propias; el GTFS solo tiene A y B. |
|  | LO | ✅ | General | Accesos A-B, ascensor de calle, 4 escaleras a andén y puertas PMR (2 pares en BS; BN sin PMR, igual que el esquema) coinciden. |
| **Lo Vial** (LV) | LV | ⚠️ | Nomenclatura | Puertas PMR codificadas "BU_PRME_01/BU_PRMS_01" (deberían ser BU-PMRE_01/BU-PMRS_01). |
|  | LV | ✅ | General | Accesos A-B, ascensor de calle (A), 2 ascensores y 4 escaleras a andén y puerta PMR coinciden. |
| **Los Héroes** (LH-HE) | HE | 🔎 | Niveles | Hoja L2: Boletería -1 y Andén -2; el GTFS usa HE:L0 "Mesanina L2" (0) y HE:L-1 "Andenes L2" (-1). |
|  | HE | 🔎 | Profundidad de andenes | Ambas hojas indican "Andén -2"; el GTFS ubica el andén L2 sobre el andén L1. Confirmar con planos. |
|  | HE | 🔎 | Control de acceso | El hall de salida C (L2) muestra puerta PMR en su muro; el GTFS no modela control de acceso propio allí. |
| **Observatorio** (OB) | OB | ✅ | General | Esquema de formato nuevo: acceso A con mecánicas y escalera fija, ascensor calle→servicios, 2 ascensores y 4 escaleras fijas a andén, puertas bidireccionales con PMR. Todo coincide. |
| **Parque O'Higgins** (PQ) | PQ | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra 2 puertas PMR; el GTFS solo modela la entrada (BU-PMRE_01). Sin PMRS, la salida desde zona pagada pasa por escaleras: por eso sale "accesibilidad parcial". |
|  | PQ | 🔎 | Niveles | El GTFS usa índices positivos (Boletería 1, Andén 2), así que el visor la muestra elevada. El esquema numera Calle 1 / Boletería 2 / Andén 3 sin dibujar viaducto, y la estación está en la trinchera de la Autopista Central (bajo la calle). Probablemente los índices deberían ser -1 y -2. |
|  | PQ | ✅ | General | Accesos A-B, ascensor de calle, 2 ascensores y escaleras a andén coinciden. |
| **Patronato** (PT) | PT | ⚠️ | Nomenclatura | Puertas PMR codificadas "BU-PRME_01/BU-PRMS_01" (deberían ser PMRE/PMRS). |
|  | PT | 🔎 | Accesos | El esquema muestra una escalera "Hacia salida Mall" desde la boletería; el GTFS solo tiene A y B. |
|  | PT | ✅ | General | Accesos A-B, ascensor de calle (A), 2 ascensores y 2 escaleras a andén y puerta PMR coinciden. |
| **Puente Cal y Canto** (CA-PCA) | CA | ✅ | General | Hoja L2: accesos A-F, ascensor de calle en D (Paseo Puente), boletería, ascensores de andén y combinación a L3 coinciden. Las puertas PMR están en BNO y BO, igual que en el esquema. |
| **Rondizzoni** (RO) | RO | ✅ | General | Esquema: Boletería 1 (a nivel de calle) / Andén -1, igual que el GTFS (RO:L0 "Mesanina Nivel Calle", RO:L-1). Acceso A, 2 ascensores a andén, escaleras y puerta PMR coinciden. |
| **San Miguel** (SM) | SM | ✅ | General | Accesos A-D, ascensor de calle, 2 ascensores y 4 escaleras a andén y puerta PMR coinciden. |
| **Santa Ana** (AN-NA) | AN | 🔎 | Niveles | Hoja L2: Boletería -1 y Andén -2; el GTFS usa AN:L0 "Boleteria Linea 2" (0) y AN:L-1 "Anden Linea 2" (-1). Por eso ESCN_A1 y ESCN_C1 quedan con ambos extremos en índice 0. |
|  | AN | ✅ | General | Accesos A-D, ascensor de calle en B (Catedral/SENADIS), baterías con puertas PMR, ascensores de andén y escaleras de combinación a L5 coinciden. |
| **Toesca** (TO) | TO | ⚠️ | Nomenclatura | Puertas PMR codificadas con "PRME/PRMS" (BN-PRMS_01/02, BS-PRME_01/02, BS-PRMS_01/02); deberían ser PMRE/PMRS. |
|  | TO | ✅ | General | Esquema: dos boleterías a nivel de calle (1) y Andén -1, igual que el GTFS. Accesos A-B, 2 baterías con 2 puertas PMR cada una, 2 ascensores y 4 escaleras a andén coinciden. |
| **Vespucio Norte** (AV) | AV | ⚠️ | Nomenclatura | Puerta PMR codificada "BP-PRME_01" (debería ser BP-PMRE_01). |
|  | AV | 🔎 | Accesos | El esquema rotula una "Salida Intermodal Vespucio Norte" junto al acceso A; el GTFS no la tiene como acceso propio. |
|  | AV | ✅ | General | Calle/Intermedio -1/Boletería -2/Andén -3 coincide ("Descanso" en el GTFS); accesos A-B, 2 ascensores de calle, 2 a andén, 8 escaleras a andén y puertas PMR coinciden. |
| **Zapadores** (ZA) | ZA | ✅ | General | Accesos A-B (escalera común), ascensor de calle (A), 2 ascensores y 2 escaleras a andén y puerta PMR coinciden. |

### L3

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **Cardenal Caro** (CAR) | CAR | ⚠️ | Nomenclatura | Los ascensores servicios→intermedio→andén están codificados PATHWAY_02/03/05 en vez de ASCxx. |
|  | CAR | 🔎 | Puerta PMR del esquema | El esquema muestra puerta de entrada y salida PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | CAR | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide; acceso A, ascensor de calle y 4 escaleras a andén coinciden. |
| **Chile España** (ESP) | ESP | ⚠️ | Nomenclatura | Ascensores codificados PATHWAY_00/PATHWAY_01 en vez de ASCxx. |
|  | ESP | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | ESP | ✅ | General | Calle/Intermedio -1/Servicios -2/Intermedio -3/Andén -4 coincide; acceso A, ascensor de calle, ascensores a intermedio y andén y escaleras coinciden. |
| **Conchalí** (CCH) | CCH | ⚠️ | Nomenclatura | La puerta PMR está codificada como BATERIA_PMRS_01 y PDS_PMRE_01 (la entrada usa el prefijo de puerta de salida). Ascensores codificados PATHWAY_00/01. |
|  | CCH | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide; acceso A, ascensor de calle, ascensores a intermedio y andén y escaleras coinciden. |
| **Fernando Castillo Velasco** (FCV) | FCV | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS solo modela TOR_01 y PDS_01, sin PMRE/PMRS. |
|  | FCV | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide ("Mesanina" en el GTFS); acceso A, ascensor de calle, ascensores y 4 escaleras a andén coinciden. |
| **Ferrocarril** (FER) | FER | 🔎 | Escaleras | El esquema (formato nuevo) muestra 3 escaleras fijas servicios→andén (2 hacia Plaza Quilicura y 1 hacia Fdo. Castillo Velasco); el GTFS tiene 2 (ESCN02_V1, ESCN03_V2). |
|  | FER | 🔎 | Puerta PMR del esquema | El esquema muestra puertas bidireccionales con puerta PMR; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | FER | ✅ | General | Calle/Servicios -1/Andén -2 coincide; acceso A con mecánica y escalera fija, ascensor calle→servicios y 2 ascensores a andén coinciden. |
| **Hospitales** (HOS) | HOS | ⚠️ | Nomenclatura | Las 8 escaleras mecánicas calle→intermedio→servicios están codificadas PATHWAY_00…07 en vez de ESCxx. |
|  | HOS | ✅ | General | Calle/Intermedio -1/Servicios -2/Intermedio -3/Andén -4 coincide; acceso A, ascensor de calle, ascensores a intermedio y andén, 2 escaleras fijas a andén y puerta PMR coinciden. |
| **Irarrázaval** (IRA-IR) | IRA | ⚠️ | Nomenclatura | IDs fuera de formato: ascensores "ASC_03og", "ASC05og", "ASC02_T1/T2"; escaleras codificadas PATHWAY_00/01; puertas PMR "PMRE_01…03" sin batería; dos arcos con el mismo pathway_id "BU". |
|  | IRA | ✅ | General | Hoja L3: Calle/Intermedio -1/Andén L5 y Servicios L3 -2/Intermedio L3-L5 -3/Intermedio L3 -4/Andén L3 -5 coincide; accesos A-D y ascensores aislados (E) coinciden. |
| **Lo Cruzat** (LCR) | LCR | 🔎 | Puerta PMR del esquema | El esquema (formato nuevo) muestra puerta PMR en las puertas bidireccionales; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | LCR | ✅ | General | Calle/Servicios -1/Andén -2 coincide; acceso A con mecánica y escalera fija, ascensor calle→servicios, 2 ascensores y 2 escaleras fijas a andén. |
| **Los Libertadores** (LIB) | LIB | ⚠️ | Nomenclatura | Ascensores servicios→intermedio→andén codificados PATHWAY_00…03. |
|  | LIB | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en las dos baterías; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | LIB | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide; acceso A y salidas a Intermodal Los Libertadores (B), 2 ascensores de calle y escaleras coinciden. |
| **Matta** (MAT) | MAT | ⚠️ | Nomenclatura | Ascensores servicios→intermedio→andén codificados PATHWAY_00…02. |
|  | MAT | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | MAT | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide; acceso A, ascensor de calle, 3 ascensores y escaleras a andén coinciden. |
| **Monseñor Eyzaguirre** (MEY) | MEY | ⚠️ | Modo de arco | Las 3 escaleras de acceso calle→intermedio→servicios (ESC01_A1, ESC02_A1, ESCN01_A1, con nodos TOP/MID/BOT) están modeladas como pasillos (pathway_mode 1: PAS_103…111), no como escaleras (2) ni mecánicas (4). Una ruta "sin escaleras" las usa como si fueran planas. |
|  | MEY | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | MEY | ✅ | General | Calle/Intermedio -1/Servicios -2/Intermedio -3/Andén -4 coincide; acceso A, ascensor calle→servicios, ascensores a intermedio y andén coinciden. |
| **Parque Almagro** (PAL) | PAL | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | PAL | ✅ | General | Servicios -1/Intermedio -2/Andén -3 coincide; acceso A, ascensor de calle, ascensores y escaleras coinciden. |
| **Plaza Chacabuco** (PZC) | PZC | ⚠️ | Nomenclatura | Ascensores codificados PATHWAY_xx y una escalera como PATHWAY_03. |
|  | PZC | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | PZC | ✅ | General | Calle/Intermedio -1/Servicios -2/Intermedio -3/Andén -4 coincide; acceso A (Santa Laura), ascensor de calle, ascensores y escaleras a andén coinciden. |
| **Plaza Egaña** (PEG-PZE) | PZE | ⚠️ | TOP/BOT | 18 escaleras/ascensores con TOP y BOT invertidos respecto del level_index. |
|  | PZE | 🔎 | Accesos | El esquema muestra accesos A, B y C (Av. Irarrázaval) y una salida al mall; el GTFS solo modela A y B. |
|  | PZE | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería de servicios; el GTFS solo modela TOR_01-03 y PDS, sin PMRE/PMRS. |
|  | PZE | ✅ | General | Servicios -1/Intermedio -2/Andén L4 -3/Intermedio -4/Andén L3 -5 coincide en lo grueso. |
| **Plaza Quilicura** (PQU) | PQU | 🔎 | Puerta PMR del esquema | El esquema (formato nuevo) muestra puerta PMR en las puertas bidireccionales; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | PQU | ✅ | General | Accesos A y B con mecánicas y escaleras fijas, 2 ascensores de calle y 2 ascensores a andén coinciden. |
| **Plaza de Armas** (PZ-PZA) | PZA | ⚠️ | TOP/BOT | 20 elementos con _TOP en el nivel inferior (ESCN_A1, A2, B1, C1, D1, ESCN_11–14, ESC03/04/07/08/11/12/13, PZ:ASC01–03, PZA:ASC04). |
|  | PZA | ✅ | Niveles | Los 8 niveles del esquema coinciden con el GTFS (solo cambian nombres: "Mesanina L3"↔"Conexión L3", "Boletería L5"↔"Intermedio L5"). |
| **Puente Cal y Canto** (CA-PCA) | PCA | ✅ | General | Hoja L3: Servicios -1/Andén L2 -2/Conexión -3/Intermedio L3 -4/Andén L3 -5 coincide con el GTFS (con otros nombres: "Combinación línea 3" y "Cambio de andén L3"). Accesos A-F, ascensores de conexión y del andén L3 coinciden. |
| **Universidad de Chile** (CH-UCH) | UCH | 🔎 | Accesos | El esquema rotula una "Salida Galería Comercial" desde el Intermedio -1; el GTFS no la tiene como acceso. |
|  | UCH | ✅ | General | Hoja L3: Calle/Intermedio -1/Servicios -2/Andén L1 -3/Intermedio L3-L1 -4/Andén L3 -5 coincide con los 6 niveles del GTFS; accesos A-E y ascensores de combinación coinciden. |
| **Villa Frei** (VFR) | VFR | ⚠️ | Nomenclatura | Ascensores codificados PATHWAY_xx. |
|  | VFR | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | VFR | ✅ | General | Calle/Servicios -1/Intermedio -2/Andén -3 coincide; acceso A (Av. Irarrázaval), ascensor de calle, 3 ascensores y escaleras a andén coinciden. |
| **Vivaceta** (VIV) | VIV | ⚠️ | Nomenclatura | Niveles nombrados solo "Nivel 0/-1/-2/-3" (sin Servicios/Intermedio/Andén); ascensores con IDs ASC02_01_INT/DOWN fuera de la convención _TOP/_BOT. |
|  | VIV | ✅ | General | Puertas PMR (BU-PMRE / BO-PMRS), ascensores y escaleras coinciden con el esquema. |
| **Ñuñoa** (NUN-NUO) | NUN | ⚠️ | Nomenclatura de niveles | Todos los niveles usan el prefijo NUN aunque incluyen el andén L6 (código NUO). |
|  | NUN | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | NUN | ✅ | General | Servicios -1/Intermedio -2/Andén L6 -3/Intermedio -4/Andén L3 -5 coincide; acceso A, ascensores y escaleras de combinación coinciden. |

### L4

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **Cristóbal Colón** (COL) | COL | ⚠️ | Nomenclatura | Escalera a andén codificada "ESC_N01" (debería ser ESCN_01); puertas PMR con separador mixto (BU-PMRE_01 / BU_PMRS_01). |
|  | COL | 🔎 | Mecánicas de andén | El esquema muestra mecánica + fija en cada andén; en el GTFS solo llegan al andén ESCN_01/02 y los ascensores, y las mecánicas quedan con ambos extremos en la mesanina, conectadas a la zona no pagada. |
|  | COL | ✅ | General | Calle/Boletería -1/Andén -2 coincide; accesos A y B, ascensor de calle en B y 2 ascensores a andén coinciden. |
| **Elisa Correa** (ECO) | ECO | 🔎 | Plataformas elevadoras | Los 3 ascensores del esquema (calle y 2 a andén) están codificados PLA01-03. |
|  | ECO | ✅ | General | Estación elevada: Calle/Boletería +1/Andén +2 coincide; accesos A y B (centro comercial), 4 escaleras a andén y puertas PMR coinciden. |
| **Francisco Bilbao** (BIL) | BIL | ⚠️ | Nomenclatura | "ESC_N01" en vez de ESCN_01; PMR con separador mixto (BU-PMRE_01 / BU_PMRS_01). |
|  | BIL | 🔎 | Mecánicas de andén | El esquema muestra mecánica + fija en cada andén; en el GTFS solo llegan al andén ESCN_01/02 y los ascensores, y las mecánicas quedan con ambos extremos en la mesanina, conectadas a la zona no pagada. |
|  | BIL | ✅ | General | Calle/Mesanina -1/Andén -2, accesos A y B, ascensor de calle y 2 ascensores a andén coinciden. |
| **Grecia** (RGR) | RGR | ℹ️ | Descansos intermedios | El esquema separa el Nivel Rotonda (bajo la calle) de la Boletería -1; el GTFS los fusiona en L-1, y por eso ASC03 y ESCN_01, ESCN_02, ESCN_A2 y ESCN_D2 tienen ambos extremos en el mismo nivel. |
|  | RGR | ✅ | General | Accesos A-D, ascensores de calle (B/C), 2 ascensores y 4 escaleras a andén, puertas PMR en BNE y BNO coinciden. |
| **Hospital Sótero del Río** (HSR) | HSR | ⚠️ | TOP/BOT | ESCN_02 tiene TOP y BOT invertidos. |
|  | HSR | ⚠️ | Nomenclatura de niveles | Nombre de nivel con error: "Nivl 1 - Cambio de andén". |
|  | HSR | 🔎 | Escaleras | El esquema muestra las escaleras del andén llegando al Intermedio +2; en el GTFS ESCN_01/02 van directo del andén a la boletería -1 sin pasar por el intermedio. |
|  | HSR | ✅ | General | Calle/Boletería -1/Intermedio +1/Andén +2 coincide; accesos A y B con ascensores de calle, ascensores a andén y puertas PMR coinciden. |
| **Las Mercedes** (LME) | LME | 🔎 | Mecánicas de andén | El esquema muestra mecánica + fija en cada andén; en el GTFS solo llegan al andén ESCN_01/02 y los ascensores, y las mecánicas quedan con ambos extremos en la mesanina, conectadas a la zona no pagada. |
|  | LME | 🔎 | Accesos | El esquema muestra una "Salida Centro Comercial" (junto a B) que el GTFS no modela. |
|  | LME | ✅ | General | Calle/Boletería -1/Andén -2, accesos A y B, ascensor de calle y 2 ascensores a andén coinciden. |
| **Las Torres** (LTO) | LTO | ⚠️ | Nomenclatura de niveles | El nivel LTO:L0 se llama "Nivel 1 - Calle y Andén" (índice 0). |
|  | LTO | ✅ | General | Boletería +1 y calle/andén 0 coincide; accesos A y B con ascensor cada uno, 2 ascensores y 4 escaleras a andén, 2 puertas PMR. |
| **Los Orientales** (LOR) | LOR | ⚠️ | Nomenclatura | "ESC_N01" en vez de ESCN_01; PMR con separador mixto. |
|  | LOR | 🔎 | Mecánicas de andén | El esquema muestra mecánica + fija en cada andén; en el GTFS solo llegan al andén ESCN_01/02 y los ascensores, y las mecánicas quedan con ambos extremos en la mesanina, conectadas a la zona no pagada. |
|  | LOR | ✅ | General | Calle/Mesanina -1/Andén -2, accesos A y B, ascensor de calle y 2 ascensores a andén coinciden. |
| **Los Presidentes** (LPR) | LPR | ✅ | General | Boletería +1 sobre calle y andén en trinchera a nivel 0 coincide; accesos A y B con ascensor cada uno, 2 ascensores y 4 escaleras a andén, 2 puertas PMR. |
| **Los Quillayes** (LQU) | LQU | ⚠️ | Nomenclatura | Puertas PMR codificadas "PMRE_01/PMRS_01" sin prefijo de batería. |
|  | LQU | 🔎 | Plataformas elevadoras | Los 3 ascensores del esquema (calle y 2 a andén) están codificados PLA01-03. |
|  | LQU | ✅ | General | Elevada: Calle/Boletería +1/Andén +2, acceso A, 4 escaleras a andén coinciden. |
| **Macul** (MAC) | MAC | ℹ️ | Descansos intermedios | ESCN_A1 tiene ambos extremos en la calle. |
|  | MAC | ✅ | General | Elevada: Calle/Boletería +1/Andén +2 coincide; dos boleterías (N y S) con puertas PMR, 4 ascensores, 4 mecánicas y 8 escaleras a andén coinciden. |
| **Plaza Egaña** (PEG-PZE) | PEG | ⚠️ | Nomenclatura de niveles | El mismo nivel físico tiene dos level_id: PEG:L-2 y PZE:L-2 (Intermedio L3/L4 -2), y PEG:L-3 y PZE:L-3. |
|  | PEG | 🔎 | Accesos | Hoja L4: igual que en la hoja L3, faltan el acceso C (Av. Irarrázaval) y la salida al mall. |
|  | PEG | ✅ | General | Andén L4 -3, ascensores y mecánicas de combinación L4-L3 coinciden en lo grueso. |
| **Plaza de Puente Alto** (PPA) | PPA | ⚠️ | Modo de arco | ESCN_B1 (escalera fija por su ID) está modelada como mecánica (modo 4). |
|  | PPA | ⚠️ | Nomenclatura | Ascensor de calle codificado ASC03_TOP_TO_INT / ASC03_INT_TO_BOT. |
|  | PPA | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en las dos baterías; el GTFS solo la modela en BS (BN sin PMRE/PMRS). |
|  | PPA | ✅ | General | Calle/Intermedio -1/Boletería -2/Andén -3 coincide ("Nivel galería" y "Servicios" en el GTFS); accesos A-D y ascensor de calle en C coinciden. |
| **Protectora de la Infancia** (PIN) | PIN | 🔎 | Plataformas elevadoras | Los 3 ascensores del esquema (calle y 2 a andén) están codificados PLA01-03. |
|  | PIN | ✅ | General | Elevada: Calle/Boletería +1/Andén +2, accesos A y B, 4 escaleras a andén y puertas PMR coinciden. |
| **Príncipe de Gales** (PDG) | PDG | 🔎 | Mecánicas de andén | El esquema muestra mecánica + fija en cada andén; en el GTFS solo llegan al andén ESCN_01/02 y los ascensores, y las mecánicas quedan con ambos extremos en la mesanina, conectadas a la zona no pagada. |
|  | PDG | ✅ | General | Calle/Boletería -1/Andén -2 coincide; accesos A, B y C, ascensor de calle en B, 2 ascensores a andén y puertas PMR coinciden. |
| **Quilín** (RQU) | RQU | ℹ️ | Descansos intermedios | ASC03 tiene ambos extremos en la boletería L-1. |
|  | RQU | ✅ | General | Calle/Boletería -1/Andén -2, accesos A y B con ascensor, 2 ascensores y 4 escaleras a andén, 2 puertas PMR coinciden. |
| **Rojas Magallanes** (RMA) | RMA | 🔎 | Plataformas elevadoras | Los 3 ascensores del esquema (calle y 2 a andén) están codificados PLA01-03. |
|  | RMA | ✅ | General | Elevada: Calle/Boletería +1/Andén +2, acceso A, 4 escaleras a andén y puertas PMR coinciden. |
| **San José de la Estrella** (SJE) | SJE | 🔎 | Plataformas elevadoras | Los 3 ascensores del esquema (calle y 2 a andén) están codificados PLA01-03. |
|  | SJE | ✅ | General | Elevada: Calle/Boletería +1/Andén +2, acceso A, 4 escaleras a andén y puertas PMR coinciden. |
| **Simón Bolívar** (SBO) | SBO | ⚠️ | Nomenclatura | PMR con separador mixto (BU-PMRE_01 / BU_PMRS_01). |
|  | SBO | 🔎 | Mecánicas de andén | El esquema muestra mecánica + fija en cada andén; en el GTFS solo llegan al andén ESCN_01/02 y los ascensores, y las mecánicas quedan con ambos extremos en la mesanina, conectadas a la zona no pagada. |
|  | SBO | ✅ | General | Calle/Boletería -1/Andén -2, accesos A y B, ascensor de calle y 2 ascensores a andén coinciden. |
| **Tobalaba** (TB-TOB) | TOB | 🔎 | Accesos | El GTFS modela los accesos E (Encomenderos) y F (Av. Apoquindo) y un nivel "Accesos MUT" -3 con 12 mecánicas y una plataforma; la hoja L4 solo muestra A-D. Probablemente el esquema es anterior al Mercado Urbano Tobalaba. |
|  | TOB | ℹ️ | Descansos intermedios | ESCN_09, ESCN_D2 (mesanina) y las 10 mecánicas ESC14-23 (nivel MUT) tienen ambos extremos en el mismo nivel. |
|  | TOB | ✅ | General | Hoja L4: Calle/Boletería -1/Intermedio -2/Andén L4 -3 coincide; accesos A-D, ascensores de calle (ASC03, ASC06), 4 ascensores y escaleras a andén L4 y puertas PMR por ascensor coinciden. |
| **Trinidad** (TRI) | TRI | ⚠️ | Nomenclatura | Puertas PMR codificadas "PMRE_01/PMRS_01" sin prefijo de batería. |
|  | TRI | 🔎 | Plataformas elevadoras | Los 3 ascensores del esquema (calle y 2 a andén) están codificados PLA01-03. |
|  | TRI | ✅ | General | Elevada: Calle/Boletería +1/Andén +2, acceso A, 4 escaleras a andén coinciden. |
| **Vicente Valdés** (VVA-VV) | VVA | ⚠️ | Puerta PMR en un solo sentido | BO y BP solo tienen PMRS; falta la entrada PMRE. |
|  | VVA | ⚠️ | Nomenclatura | Numeración con cero extra (ESCN_010…015) y ascensores *_TOP_TO_INT/*_INT_TO_BOT. |
|  | VVA | ℹ️ | Descansos intermedios | ESCN_08, ESCN_012, ESC05 y ESC06 tienen ambos extremos en el andén L5. |
|  | VVA | ✅ | General | Hoja L4: accesos A-D, ascensores de calle (A, B), boletería -1, andén L4 -2 y escaleras de combinación a L5 coinciden. |
| **Vicuña Mackenna** (VMA-VIM) | VMA | ⚠️ | Nomenclatura | Ascensores ASC01_TOP_TO_INT, ASC02_TOP_TOP_MID (con error de tipeo) e *_INT_TO_BOT fuera de la convención. |
|  | VMA | ℹ️ | Descansos intermedios | ESCN_A1 (calle) y ESCN_03 (andén L4) tienen ambos extremos en el mismo nivel. |
|  | VMA | ✅ | General | Hoja L4: boletería a nivel de calle, andén L4A -1 y L4 -2 coinciden; acceso A y escaleras de combinación coinciden. |

### L4A

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **La Cisterna** (LC-LCI) | LCI | ⚠️ | Puerta PMR en un solo sentido | Las baterías BS y BSPL4A no tienen PMRE/PMRS; BC y BL4A sí. Hay que revisar en terreno si BS y BSPL4A tienen puerta lateral. |
|  | LCI | ⚠️ | Nomenclatura de niveles | Los niveles de L4A usan el prefijo LC (código L2) y los de L2 el prefijo LCI: LC:L-1 "Boleteria L4A" y LCI:L-2 "Boleteria L2". Es el mismo cruce que en la hoja L2. |
|  | LCI | 🔎 | Plataformas elevadoras | Hay 4 ascensores codificados PLAxx (PLA01, PLA04-06), mezclados con ASCxx. |
|  | LCI | ✅ | General | Hoja L4A: Calle/Boletería -1/Andén -2 coincide; los 7 accesos A-G (D hacia el Intermodal y el centro comercial), los ascensores de calle y los de andén coinciden. |
| **La Granja** (LGR) | LGR | ⚠️ | Nomenclatura | Puertas PMR escritas PRME/PRMS. |
|  | LGR | 🔎 | Plataformas elevadoras | Los 4 ascensores del esquema están codificados PLA01-04. |
|  | LGR | ✅ | General | Boletería +1 sobre la autopista y andén a nivel 0 coincide; accesos A y B con ascensor, 2 ascensores y 4 escaleras a andén, 2 puertas PMR. |
| **San Ramón** (SRA) | SRA | ⚠️ | Nomenclatura | Puertas PMR escritas PRME/PRMS; las 6 escaleras fijas usan el prefijo ESC_xx (reservado a mecánicas) aunque son modo 2. |
|  | SRA | 🔎 | Plataformas elevadoras | Los 4 ascensores del esquema están codificados PLA01-04. |
|  | SRA | ✅ | General | Boletería +1 sobre la autopista y andén a nivel 0 coincide; accesos A y B con ascensor, 2 ascensores y 4 escaleras a andén, 2 puertas PMR. |
| **Santa Julia** (SJU) | SJU | ⚠️ | Nomenclatura | Entradas PMR escritas PRME (las salidas sí usan PMRS). |
|  | SJU | 🔎 | Plataformas elevadoras | Los 4 ascensores del esquema están codificados PLA01-04. |
|  | SJU | ✅ | General | Boletería +1 sobre la autopista y andén a nivel 0 coincide; accesos A y B con ascensor, 2 ascensores y 4 escaleras a andén, 2 puertas PMR. |
| **Santa Rosa** (SRO) | SRO | ⚠️ | Nomenclatura | Puertas PMR escritas PRME/PRMS; ascensores codificados como mezcla de PLA03-05 y ASC01_B1. |
|  | SRO | ✅ | General | Calle/Boletería -1/Andén -2 coincide; accesos A, B y los corredores C/D, 4 ascensores de calle, 2 ascensores y 4 escaleras a andén, 2 puertas PMR. |
| **Vicuña Mackenna** (VMA-VIM) | VIM | ✅ | General | Hoja L4A: boletería a nivel de calle, andén L4A -1 y combinación a L4 coinciden. Los hallazgos de la hoja L4 (IDs de ascensores, escaleras con ambos extremos en el mismo nivel) también aplican aquí. |

### L5

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **Baquedano** (BA-BQ) | BQ | ⚠️ | Nomenclatura | Numeración con cero extra (ESCN_010…022) y ascensor ASC01_TOP_TO_INT_1 / INT_1_TO_INT_2 / INT_2_TO_BOT; las puertas PMR están por ascensor (ASC03-PMRE). |
|  | BQ | ✅ | General | Hoja L5: Boletería -1/Intermedio -3/Andén L5 -4, accesos A-C, ascensor de calle en A y escaleras de combinación coinciden. |
| **Barrancas** (BR) | BR | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | BR | ✅ | General | Calle/Boletería -1/Intermedio -2/Intermedio -3/Andén -4 coincide; acceso A, ascensor de calle, ascensor boletería→-3 y 2 ascensores a andén coinciden. |
| **Bellas Artes** (BE) | BE | 🔎 | Puerta PMR del esquema | El esquema muestra dos líneas de torniquetes con puerta PMR; el GTFS modela una sola BATERIA_01 sin PMRE/PMRS. |
|  | BE | ✅ | General | Calle/Boletería -1/Andén -2 coincide; acceso A (Monjitas/Mosqueto), ascensor de calle y 2 ascensores a andén coinciden. |
| **Bellavista de La Florida** (LF) | LF | ⚠️ | Nomenclatura | Puertas PMR escritas PRME-ASC01 / PRMS-ASC01 (invertido y con PRM). |
|  | LF | 🔎 | Accesos | El esquema muestra, además de A-D, la salida al mall y al Intermodal Bellavista de La Florida (taxis colectivos y supermercado); el GTFS solo modela A-D. |
|  | LF | ℹ️ | Descansos intermedios | ESCN_A2, ESCN_B2, ESCN_C2 y ESCN_D2 tienen ambos extremos en la boletería. |
|  | LF | ✅ | General | Calle/Boletería -1/Andén -2 coincide; 2 boleterías (N/S), ascensores calle→andén en C y D y 8 escaleras a andén coinciden. |
| **Blanqueado** (BL) | BL | ⚠️ | Puerta PMR en un solo sentido | Solo hay BATERIA_PMRS_03 (salida, con nombre de batería distinto a BU_01); falta la entrada PMRE. |
|  | BL | ⚠️ | Nomenclatura de niveles | level_id BL:L1 con índice 0 (el esquema lo llama "Boletería 1", pero el id debería ser BL:L0). |
|  | BL | 🔎 | Accesos | El esquema muestra accesos A (Av. San Pablo) y B (Av. Sergio Valdovinos); el GTFS solo modela A. |
|  | BL | ✅ | General | Calle y Boletería/Intermedios -1 y -2/Intermedio -3/Andén -4 coincide; ascensor boletería→-3 y 2 ascensores a andén coinciden. |
| **Camino Agrícola** (AG) | AG | ⚠️ | TOP/BOT | En los 7 elementos verticales el nodo _TOP está en el nivel inferior (mismo patrón en CV, MA, PE, RA, SJ). |
|  | AG | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra puerta PMR en la batería; el GTFS solo tiene BATERIA_01 y PDS. Causa la accesibilidad "parcial". |
|  | AG | ⚠️ | Nomenclatura | Ascensores codificados como PATHWAY_00/PATHWAY_01 en vez de ASCxx. |
|  | AG | ✅ | Niveles | Esquema: Calle 1 / Boletería 2 / Andén 3 con pilar de viaducto. Estación elevada; level_index positivo correcto. |
| **Carlos Valdovinos** (CV) | CV | ⚠️ | TOP/BOT | 8 elementos con TOP y BOT invertidos, incluidos los ascensores ASC01/02 (viaducto). |
|  | CV | ⚠️ | Nomenclatura de niveles | Los nombres de nivel siguen la numeración del esquema ("Nivel 1 – Calle", "Nivel 3 – Andenes") pero los índices son 0/1/2. |
|  | CV | 🔎 | Puerta PMR del esquema | El esquema muestra puertas PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. Por eso la accesibilidad sale parcial. |
|  | CV | 🔎 | Accesos | El esquema muestra dos accesos, A (Vicuña Mackenna Poniente/Oriente) y B (Vicuña Mackenna Oriente); el GTFS solo modela A. |
|  | CV | ✅ | General | Elevada: Calle/Boletería/Andén; ascensor de calle, 2 ascensores y 4 escaleras a andén coinciden. |
| **Cumming** (RC) | RC | 🔎 | Niveles | El esquema tiene Intermedio -1 y Boletería -2; el GTFS llama "Boletería" al -1 y "Cambio de andén" al -2. |
|  | RC | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | RC | ✅ | General | Acceso A (Catedral), ascensor de calle, 2 ascensores a andén y andén -3 coinciden. |
| **Del Sol** (DS) | DS | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS tiene un arco "PMR_01" suelto y la batería BU sin PMRE/PMRS. Por eso la accesibilidad sale parcial. |
|  | DS | ✅ | General | Calle/Boletería -1/Andén -2 coincide; acceso A y acceso al Intermodal Del Sol, 2 ascensores de calle y 2 a andén coinciden. |
| **Gruta de Lourdes** (GL) | GL | ⚠️ | Puerta PMR en un solo sentido | Solo hay un arco "PDS_PMRE_01" (puerta de salida con sufijo de entrada); falta la PMR de salida y la QA no encuentra ninguna. |
|  | GL | ⚠️ | Nomenclatura de niveles | level_id GL:L1 con índice 0. |
|  | GL | ✅ | General | Calle y Boletería/Intermedios -1 a -3/Intermedio -4/Andén -5 coincide; accesos A, B y C, ascensor boletería→-4 y 2 ascensores a andén coinciden. |
| **Irarrázaval** (IRA-IR) | IR | ✅ | General | Hoja L5: Calle/Boletería -1/Andén L5 -2, accesos A-D, ascensores aislados de calle (E) y combinación a L3 coinciden. |
| **Laguna Sur** (LS) | LS | ⚠️ | Nomenclatura | Ascensores codificados PATHWAY_00/01 y PLA01. |
|  | LS | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. Por eso la accesibilidad sale parcial. |
|  | LS | 🔎 | Escaleras | El esquema muestra pares de mecánicas entre boletería, intermedio y andén; el GTFS solo modela escaleras fijas (ESCN01, ESCN02). |
|  | LS | ✅ | General | Elevada: Calle y Boletería 1/Intermedio 2/Andén 3/Intermedio 4 coincide; acceso A. |
| **Las Parcelas** (LP) | LP | ⚠️ | Nomenclatura | Ascensores y escaleras codificados PATHWAY_02/03/08/09/11/12; el ascensor PLA01 está mezclado con ASC. |
|  | LP | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | LP | ✅ | General | Estación elevada: Calle y Boletería 1/Intermedio 2/Intermedio y Andén 3/Intermedio 4 (paso a vía 2) coincide con el esquema. |
| **Lo Prado** (PR) | PR | ⚠️ | Puerta PMR en un solo sentido | Solo hay BATERIA_PMRS_01; falta la entrada PMRE. |
|  | PR | ⚠️ | TOP/BOT | 2 elementos con TOP y BOT invertidos (ESC02, entre otros). |
|  | PR | ⚠️ | Nomenclatura | Ascensores de andén (PATHWAY_02/03) y una escalera fija (PATHWAY_00) codificados PATHWAY_xx. |
|  | PR | ✅ | General | Calle/Boletería -1/Intermedio -2/Andén -3 coincide; acceso A, ascensor de calle, ascensor boletería→intermedio y 2 a andén coinciden. |
| **Mirador** (MA) | MA | ⚠️ | TOP/BOT | 8 elementos con TOP y BOT invertidos (viaducto), incluidos pasillos PAS_134A. |
|  | MA | ⚠️ | Nomenclatura | Ascensores codificados PATHWAY_00/01; los nombres de nivel siguen la numeración del esquema (1/2/3) con índices 0/1/2. |
|  | MA | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. Por eso la accesibilidad sale parcial. |
|  | MA | 🔎 | Accesos | El esquema muestra "Salida Mall" (pasarela al Mall Florida Center), que el GTFS no modela. |
|  | MA | 🔎 | Copia de otra estación | 27 de los 29 arcos son idénticos a los de RA (IDs, tiempos y largos). En SI/PB son 30 de 33 y en PE/CV 23 de 28. Parece una plantilla reutilizada; conviene revisar que las medidas sean las de cada estación. |
|  | MA | ℹ️ | Descansos intermedios | PATHWAY_00 es un ascensor con ambos extremos en el andén: corresponde al paso elevado sobre las vías, que no está modelado como nivel. |
|  | MA | ✅ | General | Elevada: Calle/Boletería/Andén coincide; acceso A, ascensor de calle, 2 ascensores y 4 escaleras a andén coinciden. |
| **Monte Tabor** (MT) | MT | ⚠️ | Nomenclatura | Ascensores y escaleras codificados PATHWAY_02/03/08/09/11/12; el ascensor PLA01 está mezclado con ASC. |
|  | MT | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | MT | 🔎 | Copia de otra estación | Los 33 arcos de MT son idénticos a los de LP: mismos IDs, extremos, tiempos, largos y stair_count. Los esquemas son casi iguales, pero conviene confirmar que las medidas no se copiaron de una estación a la otra. |
|  | MT | ✅ | General | Estación elevada: Calle y Boletería 1/Intermedio 2/Intermedio y Andén 3/Intermedio 4 (paso a vía 2) coincide con el esquema. |
| **Parque Bustamante** (PB) | PB | ⚠️ | Nomenclatura | Escaleras a andén codificadas PATHWAY_00/01; la batería se llama BU_FARE_01. |
|  | PB | 🔎 | Accesos | Las escaleras de acceso se llaman ESCN01_A1 y ESCN02_A2 (igual que en SI), aunque el ascensor es ASC03_B1 y la estación tiene acceso B; revisar si ESCN02 corresponde al acceso B. |
|  | PB | ✅ | General | Calle/Boletería -1/Andén -2 coincide; accesos A y B, ascensor de calle, 2 ascensores a andén y puertas PMR (BU-PMRE/PMRS) coinciden. |
| **Pedrero** (PE) | PE | ⚠️ | TOP/BOT | 8 elementos con TOP y BOT invertidos, incluidos los ascensores ASC01/02 (viaducto). |
|  | PE | ⚠️ | Nomenclatura de niveles | Los nombres de nivel siguen la numeración del esquema ("Nivel 1 – Calle", "Nivel 3 – Andenes") pero los índices son 0/1/2. |
|  | PE | 🔎 | Puerta PMR del esquema | El esquema muestra puertas PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. Por eso la accesibilidad sale parcial. |
|  | PE | ✅ | General | Elevada: Calle/Boletería/Andén coincide; acceso A, ascensor de calle, 2 ascensores y 4 escaleras a andén coinciden. |
| **Plaza de Armas** (PZ-PZA) | PZ | ℹ️ | Descansos intermedios | ESCN_A3, ESCN_B2, ESCN_C2, ESCN_D2 y las mecánicas ESC01-04 tienen ambos extremos en L-1. |
|  | PZ | ✅ | General | Hoja L5: Boletería L5 -1/Andén L5 -2 y accesos A-E coinciden. Los hallazgos de la hoja L3 (TOP/BOT, nivel PZA:L0 llamado "Nivel 1") también aplican aquí. |
| **Plaza de Maipú** (PM) | PM | ⚠️ | Puerta PMR en un solo sentido | El esquema muestra puerta PMR en las dos baterías; el GTFS solo tiene BATERIA_PMRS_01 (salida), sin entrada PMRE. |
|  | PM | ⚠️ | Nomenclatura | ESC06 y ESC08 son escaleras fijas (modo 2) con prefijo de mecánica; las fijas usan ESCN07 sin guion bajo; la puerta PMR se llama BATERIA_PMRS_01. |
|  | PM | ✅ | General | Calle/Boletería -1/Intermedio -2/Intermedio -3 ("Cambio de andén")/Andén -4 coincide; accesos A, B y C y ascensores coinciden. |
| **Pudahuel** (PU) | PU | ⚠️ | TOP/BOT | 4 elementos con TOP y BOT invertidos (ESC02, entre otros). |
|  | PU | ⚠️ | Nomenclatura | Ascensores (PATHWAY_00-02) y escaleras fijas (PATHWAY_06-09) codificados PATHWAY_xx. |
|  | PU | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | PU | ✅ | General | Calle y Boletería 1/Boletería 2 e Intermedio -1/Intermedio -2/Intermedio -3/Andén -4 coincide; accesos A y B, ascensores de calle, a -3 y a andén coinciden. |
| **Quinta Normal** (QN) | QN | ✅ | General | Calle/Boletería -1/Andén -2 coincide; accesos A y B, ascensor de calle, 2 ascensores a andén, 3 baterías (BC, BN, BS) con PMRE/PMRS. Es una estación modelo. |
| **Rodrigo de Araya** (RA) | RA | ⚠️ | TOP/BOT | 8 elementos con TOP y BOT invertidos (viaducto), incluidos pasillos PAS_134A. |
|  | RA | ⚠️ | Nomenclatura | Ascensores codificados PATHWAY_00/01; los nombres de nivel siguen la numeración del esquema (1/2/3) con índices 0/1/2. |
|  | RA | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR en la batería; el GTFS modela BATERIA_01 sin PMRE/PMRS. Por eso la accesibilidad sale parcial. |
|  | RA | ℹ️ | Descansos intermedios | PATHWAY_00 es un ascensor con ambos extremos en el andén: corresponde al paso elevado sobre las vías, que no está modelado como nivel. |
|  | RA | ✅ | General | Elevada: Calle/Boletería/Andén coincide; acceso A, ascensor de calle, 2 ascensores y 4 escaleras a andén coinciden. |
| **San Joaquín** (SJ) | SJ | ⚠️ | TOP/BOT | 7 elementos con TOP y BOT invertidos (ESCN01-03 de acceso, entre otros). |
|  | SJ | 🔎 | Ascensores de calle | El esquema muestra un ascensor en la calle (acceso A) y en la boletería; el GTFS no tiene ningún ascensor que llegue a la calle (L0). |
|  | SJ | 🔎 | Puerta PMR del esquema | El esquema muestra puertas PMR en la batería; el GTFS modela BATERIA_01/02 sin PMRE/PMRS. |
|  | SJ | ℹ️ | Descansos intermedios | ASC02 y PATHWAY_00 tienen ambos extremos en el andén: corresponden al paso elevado sobre las vías, que el GTFS no modela como nivel. |
|  | SJ | ✅ | General | Elevada: Calle/Boletería 1/Intermedio 2/Andén 3 coincide; accesos A y B (Campus San Joaquín). |
| **San Pablo** (SP-SO) | SO | ℹ️ | Descansos intermedios | El esquema tiene Intermedio -1 e Intermedio -2; el GTFS los junta en SO:L-2 "Puente de combinación". Por eso ESCN_05-08, ESC05-08, ASC03 y ASC04 tienen ambos extremos en el mismo nivel. |
|  | SO | ✅ | General | Hoja L5: accesos A-D, andén L5 -3, ascensores y puertas PMR por línea (BU-L1 / BU-L5) coinciden. |
| **Santa Ana** (AN-NA) | NA | ⚠️ | Puerta PMR en un solo sentido | La batería BP no tiene PMRE/PMRS; el esquema muestra puertas PMR en las dos líneas de torniquetes de la boletería L5. |
|  | NA | ✅ | General | Hoja L5: Boletería -1/Andén L5 -2, accesos A-D, ascensores de calle y escaleras de combinación coinciden. |
| **Santa Isabel** (SI) | SI | ⚠️ | Nomenclatura | Escaleras a andén codificadas PATHWAY_00/01; la batería se llama BU_FARE_01. |
|  | SI | ✅ | General | Calle/Boletería -1/Andén -2 coincide; accesos A y B, ascensor de calle, 2 ascensores a andén y puertas PMR (BU-PMRE/PMRS) coinciden. |
| **Santiago Bueras** (SB) | SB | ⚠️ | Puerta PMR en un solo sentido | Solo hay BATERIA_PMRS_01; falta la entrada PMRE. |
|  | SB | ✅ | General | Calle/Boletería/Intermedios -1 a -3/Intermedio -4/Andén -5 coincide; acceso A, ascensor de calle hasta el intermedio -4 y 2 ascensores a andén coinciden. |
| **Vicente Valdés** (VVA-VV) | VV | ✅ | General | Hoja L5: puente de cambio de andén -3 y andén L5 -4 coinciden. Valen los hallazgos de la hoja L4 (PMRE faltante, escaleras con ambos extremos en el andén L5). |
| **Ñuble** (NU-NUB) | NU | ⚠️ | TOP/BOT | 9 elementos con TOP y BOT invertidos (ESC03, entre otros). |
|  | NU | 🔎 | Puerta PMR del esquema | El control solo tiene TOR_01 y PDS_01, sin puertas PMR, aunque el esquema muestra acceso PMR en Servicios. |
|  | NU | ✅ | General | Hoja L5: Servicios +1 (a nivel de calle)/Andén L5 +2/Intermedios -1 a -3/Andén L6 -4 coincide; acceso A y ascensores de combinación coinciden. |

### L6

| Estación | Esquema | Estado | Tema | Detalle |
|---|---|---|---|---|
| **Bío Bío** (BIO) | BIO | ⚠️ | Nomenclatura | Escaleras de andén con nombres mezclados (ESCN02/ESCN03 sin guion bajo junto a ESCN_04); en BIO el ascensor usa _MID en vez de _INT. |
|  | BIO | ✅ | General | Calle/Servicios -1/Intermedio (puente) -2/Andén -3 coincide; acceso A (Av. Santa Rosa) y ascensor aislado de calle, ascensor de calle, ascensor en dos tramos hasta el andén, escaleras y puerta PMR de entrada y salida (BU-PMRE/PMRS) coinciden. |
| **Cerrillos** (CER) | CER | ⚠️ | Nomenclatura | Escaleras de andén con nombres mezclados (ESCN02/ESCN03 sin guion bajo junto a ESCN_04); en BIO el ascensor usa _MID en vez de _INT. |
|  | CER | ✅ | General | Calle/Servicios -1/Intermedio (puente) -2/Andén -3 coincide; acceso A (Av. Departamental), ascensor de calle, ascensor en dos tramos hasta el andén, escaleras y puerta PMR de entrada y salida (BU-PMRE/PMRS) coinciden. |
| **Estadio Nacional** (ESN) | ESN | ⚠️ | Modo de arco | PDS_01 (puerta de salida) está modelada como escalera mecánica (modo 4). |
|  | ESN | ⚠️ | TOP/BOT | ASC04 tiene TOP y BOT invertidos. |
|  | ESN | ✅ | General | Calle/Servicios -1/Intermedio -2/Andén -3 coincide; accesos A y B, ascensor de calle, 2 ascensores en dos tramos más ASC04, y 2 baterías (BO, BP) con PMRE/PMRS coinciden. |
| **Franklin** (FRA-FR) | FRA | ℹ️ | Descansos intermedios | ESC10 y ESC12 tienen ambos extremos en el intermedio -3; ESCN_A2 está en la boletería. |
|  | FRA | ✅ | General | Hoja L6: Calle/Servicios -1/Andén L2 -2/Intermedio -3/Andén L6 -4 coincide; accesos A, B e Intermodal, ascensores de combinación y baterías BN/BS con PMR coinciden. |
| **Inés de Suárez** (ISU) | ISU | ℹ️ | Descansos intermedios | ESCN_A2 tiene ambos extremos en la boletería. |
|  | ISU | ✅ | General | Calle/Servicios -1/Intermedio (puente) -2/Andén -3 coincide; acceso A (Av. Francisco Bilbao), ascensor de calle, ascensor en dos tramos hasta el andén, escaleras y puerta PMR de entrada y salida (BU-PMRE/PMRS) coinciden. |
| **Lo Valledor** (LVA) | LVA | ℹ️ | Descansos intermedios | ESCN_A2 tiene ambos extremos en la calle. |
|  | LVA | ✅ | General | Calle/Servicios -1/Intermedio (puente) -2/Andén -3 coincide; acceso A (Av. Carlos Valdovinos), ascensor de calle, ascensor en dos tramos hasta el andén, escaleras y puerta PMR de entrada y salida (BU-PMRE/PMRS) coinciden. |
| **Los Leones** (LE-LEN) | LEN | ⚠️ | Nomenclatura de niveles | LEN:L-3 se llama "Boletería (L6)" (el esquema dice Servicios -3) y el intermedio L6 usa el prefijo LE (LE:L-3). Sigue el id "LE:-1" sin la L, ya visto en la L1. |
|  | LEN | ⚠️ | Nomenclatura | Separadores mezclados: BU-S_PMRE_01 junto a BU-S-PMRS_01 y ASC02-N-INT_1_TO_INT_2. Por esto la QA no empareja la batería sur y la accesibilidad sale parcial. |
|  | LEN | 🔎 | Accesos | Los accesos D y E se llaman ambos "General Adolfo Holley"; según el esquema, D es Av. Suecia. |
|  | LEN | ℹ️ | Descansos intermedios | ASC01-S_INT_2_TO_BOT y ESC09-S/ESC10-S tienen ambos extremos en el mismo nivel; ASC01-S_TOP_TO_INT_1 salta de -1 a -4. |
|  | LEN | ✅ | General | Hoja L6: accesos A-E, servicios -1 a -3, intermedio -4, andén L6 -5 y ascensores N y S coinciden en lo grueso. |
| **Presidente Pedro Aguirre Cerda** (PAC) | PAC | ✅ | General | Calle/Servicios -1/Intermedio (puente) -2/Andén -3 coincide; acceso A (Av. Carlos Valdovinos), ascensor de calle, ascensor en dos tramos hasta el andén, escaleras y puerta PMR de entrada y salida (BU-PMRE/PMRS) coinciden. |
| **Ñuble** (NU-NUB) | NUB | ✅ | General | Hoja L6: igual que la hoja L5; los intermedios -1 a -3 y el andén L6 -4 coinciden. Valen los hallazgos de la hoja L5: 9 elementos con TOP y BOT invertidos y control sin puertas PMR. |
| **Ñuñoa** (NUN-NUO) | NUO | ⚠️ | Nomenclatura | Ascensor en tramos ASC02_T1/T2/T3; ESCN01 sin guion bajo. |
|  | NUO | 🔎 | Puerta PMR del esquema | El esquema muestra puerta PMR de entrada y salida en Servicios -1; el GTFS modela BATERIA_01 sin PMRE/PMRS. |
|  | NUO | ✅ | General | Hoja L6: Calle/Servicios -1/Intermedio -2/Andén L6 -3/Intermedio -4/Andén L3 -5 coincide; acceso A, ascensor de calle, ascensores y escaleras de combinación coinciden. |

## Pendiente

Toda la red está revisada. Lo pendiente son los puntos 🔎, que hay que confirmar en terreno o en planos de detalle.

Los avisos automáticos de cada estación (TOP/BOT, puertas PMR, nomenclatura) están en `web/data/calidad.csv` y en la pestaña *Calidad* del visor.
