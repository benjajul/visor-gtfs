"""
Prueba de no regresión de los 11 flujos críticos de la interfaz (propuesta de rediseño, sección 8).

Requiere (solo para desarrollo, dentro del .venv):
    pip install playwright && python -m playwright install chromium
Uso, con el visor corriendo (iniciar.bat o python serve.py --port 8765):
    python herramientas/prueba_flujos.py [URL]
"""
import asyncio, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/'
async def main():
    res = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':1500,'height':900}, accept_downloads=True)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def ok(n, cond): res.append((n, bool(cond)))
        await pg.goto(URL); await pg.wait_for_timeout(3000)
        # 1 buscar y abrir
        await pg.fill('#buscar', 'baqued'); await pg.wait_for_timeout(200); await pg.press('#buscar', 'Enter'); await pg.wait_for_timeout(4000)
        await ok('1 buscar→3D', 'Baquedano' in await pg.inner_text('#est-head'))
        # 2 filtros
        await pg.goto(URL+'#/'); await pg.wait_for_timeout(1500)
        n0 = await pg.locator('#lista-est li').count()
        await pg.select_option('#filtro-linea', 'L4'); await pg.wait_for_timeout(300)
        n1 = await pg.locator('#lista-est li').count()
        await pg.click('#filtro-acc [data-v=parcial]'); await pg.wait_for_timeout(300)
        n2 = await pg.locator('#lista-est li').count()
        await pg.click('#filtro-acc [data-v=problemas]'); await pg.wait_for_timeout(300)
        await ok('2 filtros', n0 > n1 >= n2)
        await pg.select_option('#filtro-linea', ''); await pg.click('#filtro-acc [data-v=""]')
        # 3 OD
        await pg.select_option('#od-origen', 'LH-HE'); await pg.wait_for_timeout(1500)
        t1 = await pg.inner_text('#od-res')
        await pg.select_option('#od-periodo', 'valle'); await pg.check('#od-acc'); await pg.wait_for_timeout(800)
        t2 = await pg.inner_text('#od-res')
        await ok('3 tiempos OD', len(t1) > 10 and t1 != t2)
        # 4-11 en estación
        await pg.goto(URL+'#/estacion/LH-HE'); await pg.wait_for_timeout(5000)
        await pg.click('.tab[data-tab=ruta]'); await pg.wait_for_timeout(300)
        await pg.check('#ruta-acc')
        await ok('4 matriz accesibilidad', await pg.locator('#acc-matriz table tr').count() > 1)
        crit = pg.locator('#acc-criticos li')
        if await crit.count():
            await crit.first.click(); await pg.wait_for_timeout(800)
            await ok('5 crítico→modelo', not await pg.locator('#inspector').is_hidden())
        else: await ok('5 crítico→modelo (sin críticos)', True)
        await pg.click('#btn-ruta'); await pg.wait_for_timeout(500)
        r1 = await pg.inner_text('#ruta-res')
        await pg.uncheck('#ruta-acc'); await pg.click('#btn-ruta'); await pg.wait_for_timeout(300)
        await pg.click('#btn-ruta-x'); await pg.wait_for_timeout(200)
        await ok('6 ruta/limpiar', len(r1) > 5 and (await pg.inner_text('#ruta-res')).strip() == '')
        await pg.locator('#insp-body details summary').last.click(); await pg.wait_for_timeout(200)
        await ok('7 inspector atributos', 'pathway_mode' in await pg.inner_text('#insp-body') or 'location_type' in await pg.inner_text('#insp-body'))
        await pg.click('.tab[data-tab=viaje]'); await pg.wait_for_timeout(1500)
        await ok('8 servicio', 'Acceso' in await pg.inner_text('#v-puerta') or len(await pg.inner_text('#v-puerta')) > 30)
        await pg.click('.tab[data-tab=calidad]'); await pg.wait_for_timeout(300)
        q = pg.locator('#qa-lista li[data-ref]:not([data-ref=""])')
        if await q.count():
            await q.first.click(); await pg.wait_for_timeout(600)
        await ok('9 calidad→ubicar', not await pg.locator('#inspector').is_hidden())
        await pg.click('.tab[data-tab=esquema]'); await pg.wait_for_timeout(300)
        ch = pg.locator('#esq-codigos .chip')
        if await ch.count():
            await ch.first.click(); await pg.wait_for_timeout(800)
            await ok('10 esquema', not await pg.locator('#esq-panel').is_hidden())
        else: await ok('10 esquema (no hay)', True)
        if await pg.locator('#btn-png').is_hidden(): await pg.click('.tab[data-tab=capas]')
        async with pg.expect_download() as d:
            await pg.click('#btn-png')
        await ok('11 PNG', (await d.value).suggested_filename.endswith('.png'))
        await b.close()
    for n, v in res: print(('OK    ' if v else 'FALLA ') + n)
    print('errores JS:', errs or 'ninguno')
    sys.exit(0 if all(v for _, v in res) and not errs else 1)
asyncio.run(main())
