"""
Convierte los esquemas PDF de planos/ en imágenes para el visor.

    pip install pymupdf
    python herramientas/preparar_esquemas.py            # todos los PDF de planos/
    python herramientas/preparar_esquemas.py --dpi 110  # más resolución

Salida: web/data/esquemas/<CODIGO>.png  +  web/data/esquemas/index.json
Se recorta solo el bloque "Esquema de estación" (se omite la sección de
Seguridad y Emergencia del pie del afiche).
"""
import argparse
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--planos", default=str(RAIZ / "planos"))
    ap.add_argument("--out", default=str(RAIZ / "web" / "data" / "esquemas"))
    ap.add_argument("--dpi", type=int, default=90)
    a = ap.parse_args()
    try:
        import pymupdf as fitz
    except ImportError:
        try:
            import fitz  # versiones antiguas
        except ImportError:
            print("Falta PyMuPDF:  pip install pymupdf")
            return 1

    src, out = Path(a.planos), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    idx = {}
    for pdf in sorted(src.glob("*.pdf")):
        code = pdf.stem
        doc = fitz.open(pdf)
        page = doc[0]
        r = page.rect
        # El afiche tiene franjas negras de título: "Esquema de estación" y "Seguridad y
        # Emergencia". Se recorta entre la primera y la segunda.
        bandas = []
        for d in page.get_drawings():
            f, rr = d.get("fill"), d.get("rect")
            if f and rr and max(f) < 0.25 and rr.width > r.width * 0.6 and rr.height < r.height * 0.08:
                bandas.append(rr)
        bandas.sort(key=lambda b: b.y0)
        if len(bandas) >= 2:
            b0, b1 = bandas[0], next((b for b in bandas[1:] if b.y0 > bandas[0].y1 + r.height * 0.1), bandas[1])
            clip = fitz.Rect(b0.x0, b0.y0, b0.x1, b1.y0)
        else:
            clip = fitz.Rect(r.width * 0.04, r.height * 0.05, r.width * 0.96, r.height * 0.6)
        pix = page.get_pixmap(dpi=a.dpi, clip=clip)
        pix.save(out / f"{code}.png")
        idx[code] = {"archivo": f"{code}.png", "ancho": pix.width, "alto": pix.height, "pdf": pdf.name}
        print(f"{code}: {pix.width}×{pix.height}px")
    (out / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(idx)} esquemas → {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
