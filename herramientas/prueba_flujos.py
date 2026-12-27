"""
Pruebas de no regresión de la interfaz (documento maestro v2, secciones 12 y 13) y criterios de
aceptación del informe estratégico de Cururo (UX-01…EXP-01).

  1. Los 11 flujos críticos (buscar, filtros, tiempos OD, matriz, equipos críticos, rutas,
     inspector, servicio, calidad, esquema y PNG).
  2. Criterios de aceptación del rediseño (KPIs clicables, estados vacíos, modo de análisis,
     espacios de estación, casos de borde de rutas, Esc por pasos, tema).

Requiere (solo para desarrollo, dentro del .venv):
    pip install playwright && python -m playwright install chromium
Uso, con el visor corriendo (iniciar.bat o python serve.py --port 8765):
    python herramientas/prueba_flujos.py [URL]
"""
import asyncio
import sys
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/'


async def flujos_criticos():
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
        await pg.goto(URL+'#/explorar'); await pg.wait_for_timeout(1500)
        n0 = await pg.locator('#lista-est li').count()
        await pg.select_option('#filtro-linea', 'L4'); await pg.wait_for_timeout(300)
        n1 = await pg.locator('#lista-est li').count()
        await pg.click('#filtro-acc [data-v=parcial]'); await pg.wait_for_timeout(300)
        n2 = await pg.locator('#lista-est li').count()
        await pg.click('#filtro-acc [data-v=problemas]'); await pg.wait_for_timeout(300)
        await ok('2 filtros', n0 > n1 >= n2)
        await pg.select_option('#filtro-linea', ''); await pg.click('#filtro-acc [data-v=""]')
        # 3 OD
        await pg.goto(URL+'#/analizar/tiempos'); await pg.wait_for_timeout(1500)
        await pg.select_option('#od-origen', 'LH-HE'); await pg.wait_for_timeout(1500)
        t1 = await pg.inner_text('#od-res')
        await pg.select_option('#ctx-periodo', 'valle'); await pg.select_option('#ctx-perfil', 'sin_escaleras'); await pg.wait_for_timeout(800)
        t2 = await pg.inner_text('#od-res')
        await ok('3 tiempos OD', len(t1) > 10 and t1 != t2)
        # 4-11 en estación
        await pg.select_option('#ctx-periodo', 'punta_manana'); await pg.select_option('#ctx-perfil', 'general')
        await pg.goto(URL+'#/estacion/LH-HE'); await pg.wait_for_timeout(5000)
        await pg.click('.tab[data-tab=acceso]'); await pg.wait_for_timeout(300)
        await ok('4 matriz accesibilidad', await pg.locator('#acc-matriz table tr').count() > 1)
        crit = pg.locator('#acc-criticos li .loc')
        if await crit.count():
            await crit.first.click(); await pg.wait_for_timeout(800)
            await ok('5 crítico→modelo', not await pg.locator('#inspector').is_hidden())
        else: await ok('5 crítico→modelo (sin críticos)', True)
        await pg.click('.tab[data-tab=ruta]'); await pg.wait_for_timeout(300)
        await pg.check('#ruta-acc')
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
    return res, errs


async def criterios_aceptacion():
    res=[]
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':1500,'height':900}); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        ok=lambda n,c: res.append((n,bool(c)))
        await pg.goto(URL + '#/explorar'); await pg.wait_for_timeout(2500)
        # KPI clicable y estado vacío
        await pg.click('[data-filtro=problemas]'); await pg.wait_for_timeout(200)
        n1 = await pg.locator('#lista-est li').count()
        await pg.select_option('#filtro-linea','L4A'); await pg.click('#filtro-acc [data-v=parcial]'); await pg.wait_for_timeout(200)
        vac = await pg.locator('#lista-vacia').is_visible()
        await pg.click('#vacio-limpiar'); await pg.wait_for_timeout(200)
        ok('KPI filtra + vacío + limpiar', n1>0 and vac and await pg.locator('#lista-est li').count()==126)
        # Analizar tiempos: modo y quitar
        await pg.goto(URL + '#/analizar/tiempos'); await pg.wait_for_timeout(1500)
        await pg.select_option('#od-origen','BA-BQ'); await pg.wait_for_timeout(1000)
        m1 = await pg.inner_text('#sb-modo')
        await pg.click('#od-limpiar'); await pg.wait_for_timeout(300)
        ok('tiempos: modo + quitar', 'Baquedano' in m1 and 'Elige una estación' in await pg.inner_text('#od-res') and 'Baquedano' not in await pg.inner_text('#sb-modo'))
        # rail deshabilitado sin estación
        ok('rail deshabilitado sin estación', await pg.locator('.rail-btn[data-tab=ruta]').is_disabled())
        # abrir, ir a Calidad, volver a red, volver por rail
        await pg.goto(URL+'#/estacion/PZ-PZA'); await pg.wait_for_timeout(4000)
        await pg.click('.rail-btn[data-tab=calidad]'); await pg.click('.rail-btn[data-grupo=explorar]'); await pg.wait_for_timeout(800)
        await pg.click('.rail-btn[data-tab=calidad]'); await pg.wait_for_timeout(3000)
        ok('persistencia estación+espacio', 'PZ-PZA' in pg.url and await pg.locator('[data-pane=calidad]').is_visible())
        # Rutas: origen = destino y sin ruta accesible
        await pg.click('.rail-btn[data-tab=ruta]')
        o = await pg.eval_on_selector('#ruta-o', 'e=>e.value')
        await pg.select_option('#ruta-d', o); await pg.click('#btn-ruta'); await pg.wait_for_timeout(200)
        ok('origen=destino', 'recorrido nulo' in await pg.inner_text('#ruta-res'))
        await pg.select_option('#ruta-o', ''); 
        ok('calcular deshabilitado incompleto', await pg.locator('#btn-ruta').is_disabled())
        # Restablecer + Esc por pasos
        await pg.click('.rail-btn[data-tab=capas]'); await pg.dblclick('#niveles li >> nth=0'); await pg.wait_for_timeout(400)
        await pg.click('#btn-reset'); await pg.wait_for_timeout(300)
        ok('restablecer', await pg.locator('#niveles li.off').count()==0)
        await pg.click('.rail-btn[data-tab=calidad]'); q = pg.locator('#qa-lista .loc')
        if await q.count(): await q.first.click(); await pg.wait_for_timeout(500)
        await pg.mouse.click(5,5)  # foco fuera de inputs
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        st1 = await pg.locator('#inspector').is_hidden()
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(800)
        ok('Esc por pasos', st1 and await pg.locator('#vista-red').is_visible())
        # '/' busca, Esc en el campo no navega
        await pg.keyboard.press('/'); f = await pg.evaluate('document.activeElement.id')
        ok('atajo /', f=='buscar')
        # esquema ausente
        await pg.goto(URL+'#/estacion/SL'); await pg.wait_for_timeout(3000)
        await pg.click('.rail-btn[data-tab=calidad]')
        ok('esquema ausente', await pg.locator('#esq-vacio').is_visible())
        # tema
        await pg.click('#btn-tema'); await pg.wait_for_timeout(500)
        ok('cambio de tema', await pg.evaluate("document.documentElement.dataset.tema")=='claro')
        await b.close()
    return res, errs


async def explorar_y_accesibilidad():
    res=[]
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':1440,'height':880}); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'tiles' not in m.text and 'ERR_' not in m.text and 'Failed to load' not in m.text else None)
        ok=lambda n,c: res.append((n,bool(c)))
        await pg.goto(URL + '#/explorar/demanda'); await pg.wait_for_timeout(3500)
        ok('explorar: capítulo', 'CAPÍTULO 1' in (await pg.inner_text('#exp-historia')).upper())
        await pg.click('[data-cap="1"]'); await pg.wait_for_timeout(800)
        await pg.click('#lt-play'); await pg.wait_for_timeout(2200); await pg.click('#lt-play')
        ok('play avanza', (await pg.inner_text('#lt-hora')) != '07:30')
        await pg.click('#exp-modo [data-v=libre]'); await pg.wait_for_timeout(500)
        await pg.click('#lt-pub [data-v=mayor]'); await pg.wait_for_timeout(500)
        await pg.click('#exp-libre li[data-est] >> nth=0'); await pg.wait_for_timeout(800)
        ok('detalle estación', await pg.locator('.tarjeta-est').count()==1)
        for c in ['flujos','carga','cuencas']:
            await pg.click(f'[data-capa={c}]'); await pg.wait_for_timeout(1500)
        ok('cuenca reparto', await pg.locator('.reparto').count()==1)
        await pg.goto(URL + '#/accesibilidad'); await pg.wait_for_timeout(2500)
        ok('accesibilidad lista', await pg.locator('.ranking.eq li').count()>10)
        await pg.click('.ranking.eq li >> nth=0'); await pg.wait_for_timeout(600)
        await pg.click('.ranking.eq li.sel [data-ver3d]'); await pg.wait_for_timeout(5000)
        ok('ver en 3D → Accesibilidad', 'estacion' in pg.url and await pg.locator('[data-pane=acceso]').is_visible())
        await pg.wait_for_timeout(1500)
        ok('exposición en Accesibilidad', await pg.locator('#acc-criticos .expo').count()>0)
        await pg.click('.rail-btn[data-tab=resumen]'); await pg.wait_for_timeout(800)
        ok('demanda en Resumen', await pg.locator('#res-demanda svg').count()>=1)
        await pg.click('[data-explorar-est]'); await pg.wait_for_timeout(2500)
        ok('Resumen → Explorar estación', 'explorar' in pg.url and await pg.locator('.tarjeta-est').count()==1)
        ctx = await b.new_context(viewport={'width':390,'height':820}, is_mobile=True, has_touch=True)
        m = await ctx.new_page(); m.on('pageerror', lambda e: errs.append(str(e)))
        await m.goto(URL + '#/explorar/demanda'); await m.wait_for_timeout(3500)
        await m.goto(URL + '#/accesibilidad'); await m.wait_for_timeout(2500)
        ctx2 = await b.new_context(viewport={'width':1024,'height':768})
        t = await ctx2.new_page(); await t.goto(URL + '#/explorar/demanda'); await t.wait_for_timeout(3500)
        await b.close()
    return res, errs


async def paisaje_3d():
    res, errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1400, 'height': 860})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("localStorage.removeItem('pw3d.paisaje'); localStorage.removeItem('pw3d.claveGoogle')")
        def ok(n, c): res.append((n, bool(c)))
        await pg.goto(URL + '#/estacion/LH-HE'); await pg.wait_for_timeout(4000)
        await pg.click('.rail-btn[data-tab=capas]'); await pg.wait_for_timeout(800)
        await pg.evaluate("document.querySelector('details[data-grupo=entorno]').open = true")
        ok('esquemático por defecto', await pg.evaluate("visor3d.opts.paisaje") == 'esquema' and await pg.locator('#paisaje-hora').is_hidden())
        await pg.click('#paisaje button[data-v=realista]'); await pg.wait_for_timeout(1500)
        ok('realista: control del sol', await pg.locator('#paisaje-hora').is_visible() and 'Esri' in await pg.inner_text('.atrib-3d'))
        await pg.evaluate("visor3d.setHora(8)"); y1 = await pg.evaluate("visor3d.sun.position.x")
        await pg.evaluate("visor3d.setHora(18)"); y2 = await pg.evaluate("visor3d.sun.position.x")
        ok('el sol se mueve con la hora', y1 > 0 > y2)
        await pg.click('#paisaje button[data-v=foto]'); await pg.wait_for_timeout(800)
        ok('fotorrealista sin clave pide clave', await pg.locator('#paisaje-clave').is_visible() and 'Google' in await pg.inner_text('.atrib-3d'))
        await pg.click('#paisaje button[data-v=esquema]'); await pg.wait_for_timeout(800)
        ok('vuelve a esquemático', await pg.locator('#paisaje-clave').is_hidden() and 'OpenStreetMap' in await pg.inner_text('.atrib-3d'))
        await b.close()
    return res, errs


async def informe_estrategico():
    """Criterios de aceptación verificables del informe estratégico (sección 12)."""
    import csv, io, json, urllib.request
    res, errs = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1440, 'height': 880}, accept_downloads=True)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("localStorage.removeItem('gruposCapas2'); sessionStorage.clear()")
        def ok(n, c): res.append((n, bool(c)))
        async def descarga(sel):
            async with pg.expect_download() as d:
                await pg.click(sel)
            return open(await (await d.value).path(), encoding='utf-8-sig').read()
        await pg.goto(URL); await pg.wait_for_timeout(3000)
        ok('Inicio: 3 tareas y estado de datos', await pg.locator('.tarjeta-tarea').count() == 3 and 'V171' in await pg.inner_text('#inicio-datos'))
        grupos = await pg.eval_on_selector_all('.rail-btn[data-grupo]', 'bs => bs.map(b => b.dataset.grupo)')
        ok('UX-01 tres espacios a un nivel', all(g in grupos for g in ('explorar', 'analizar', 'simular')))
        await pg.focus('.rail-btn[data-grupo=analizar]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(1500)
        ok('A11Y-01 navegar con teclado', '#/analizar' in pg.url)
        # UX-03 contexto persistente
        await pg.select_option('#ctx-periodo', 'valle'); await pg.select_option('#ctx-perfil', 'sin_escaleras'); await pg.wait_for_timeout(300)
        await pg.evaluate("location.hash = '#/estacion/BA-BQ'"); await pg.wait_for_timeout(4500)
        await pg.click('.rail-btn[data-tab=viaje]'); await pg.wait_for_timeout(1500)
        v1 = await pg.eval_on_selector('#v-periodo', 'e => e.value'); a1 = await pg.is_checked('#v-acc')
        await pg.click('.rail-btn[data-grupo=analizar]'); await pg.wait_for_timeout(1200)
        ok('UX-03 contexto persistente', v1 == 'valle' and a1 and await pg.eval_on_selector('#ctx-periodo', 'e => e.value') == 'valle')
        await pg.select_option('#ctx-periodo', 'punta_manana'); await pg.select_option('#ctx-perfil', 'general')
        # UX-02 controles avanzados plegados
        await pg.goto(URL + '#/estacion/BA-BQ'); await pg.wait_for_timeout(4000)
        await pg.click('.rail-btn[data-tab=capas]'); await pg.wait_for_timeout(500)
        ok('UX-02 controles técnicos plegados', not await pg.locator('#vexag').is_visible() and not await pg.locator('#chk-losas').is_visible() and not await pg.locator('#chk-transito').is_visible())
        # UX-04 estado vacío con causa y acción
        await pg.goto(URL + '#/explorar'); await pg.wait_for_timeout(1500)
        await pg.select_option('#filtro-linea', 'L4A'); await pg.click('#filtro-acc [data-v=parcial]'); await pg.wait_for_timeout(300)
        ok('UX-04 estado vacío explica filtros', 'Filtros activos' in await pg.inner_text('#lista-vacia') and await pg.locator('#vacio-limpiar').is_visible())
        await pg.click('#vacio-limpiar')
        # NET-01 grafo válido
        qa = json.loads(urllib.request.urlopen(URL + 'data/qa_grafo.json').read())
        ok('NET-01 sin arcos huérfanos ni partes desconectadas', not any(qa['reglas'].get(k) for k in ('arco_huerfano', 'componente_desconectado', 'tiempo_no_positivo')))
        # TIME-01 / TIME-02 tiempos descompuestos con supuestos visibles
        await pg.goto(URL + '#/analizar/tiempos?o=LH-HE'); await pg.wait_for_timeout(3000)
        await pg.click('#od-desglose tbody tr >> nth=0'); await pg.wait_for_timeout(600)
        ok('TIME-01 desglose por componente', await pg.locator('#od-par .barra-comp i').count() >= 3)
        await pg.click('#od-desglose .metodo summary')
        met = await pg.inner_text('#od-desglose .metodo')
        ok('TIME-02 supuestos visibles', 'Perfil' in met and 'período' in met.lower() and 'espera' in met.lower())
        txt = await descarga('#od-csv')
        ok('EXP-01 / QA-01 exportación trazable', '# Versiones: feed gtfs-' in txt and 'grafo-' in txt and '# Configuración:' in txt and '# Unidades:' in txt)
        filas = [r for r in csv.reader(io.StringIO('\n'.join(l for l in txt.splitlines() if not l.startswith('#'))))][1:]
        suma = all(abs(int(r[2]) - sum(int(x) for x in r[3:8])) <= 3 for r in filas if r[2] not in ('', '0'))
        ok('TIME-01 componentes suman el total', suma and len(filas) == 126)
        await pg.goto(URL + '#/analizar/matriz'); await pg.wait_for_timeout(2500)
        txt = await descarga('#mx-largo')
        ok('TIME-03 matriz OD exportable', txt.count('\n') > 15000 and 'n_transbordos' in txt)
        await pg.goto(URL + '#/analizar/acumulada'); await pg.wait_for_timeout(2500)
        ok('accesibilidad acumulada y brecha', await pg.locator('#an-acumulada tbody tr').count() == 126)
        await pg.goto(URL + '#/analizar/costos'); await pg.wait_for_timeout(2500)
        ok('costo de entrar y salir', await pg.locator('#an-costos tbody tr').count() == 126 and 'horas-persona' in await pg.inner_text('#an-costos'))
        # Simular: base vs escenario, configuración reproducible
        await pg.goto(URL + '#/estacion/BA-BQ'); await pg.wait_for_timeout(4000)
        await pg.click('.rail-btn[data-tab=escenarios]'); await pg.wait_for_timeout(500)
        await pg.click('#est-escenarios [data-simular] >> nth=0'); await pg.wait_for_timeout(3000)
        ok('SIM-03 base vs escenario', '#/simular' in pg.url and await pg.locator('#sim-res tbody tr').count() >= 1 and 'Base' not in await pg.inner_text('#ctx-escenario'))
        cfg = json.loads(await descarga('#sim-json'))
        ok('SIM-01 réplicas y versiones registradas', cfg.get('replicas') == 1 and 'semilla' in cfg and cfg.get('versiones', {}).get('grafo', '').startswith('grafo-'))
        await pg.click('.rail-btn[data-grupo=recursos]'); await pg.wait_for_timeout(1500)
        ok('Recursos: versiones, evidencia y diccionario', 'Clasificación de la evidencia' in await pg.inner_text('#recursos-cuerpo') and await pg.locator('#recursos-cuerpo table').count() >= 5 and 'Base' in await pg.inner_text('#ctx-escenario'))
        await b.close()
    return res, errs


async def main():
    todo_ok = True
    for titulo, f in (('Flujos críticos', flujos_criticos), ('Criterios de aceptación', criterios_aceptacion), ('Explorar y Accesibilidad', explorar_y_accesibilidad), ('Paisaje 3D', paisaje_3d), ('Informe estratégico', informe_estrategico)):
        res, errs = await f()
        print(f'\n== {titulo} ==')
        for n, v in res:
            print(('OK    ' if v else 'FALLA ') + n)
        print('errores JS:', errs or 'ninguno')
        todo_ok &= all(v for _, v in res) and not errs
    sys.exit(0 if todo_ok else 1)


if __name__ == '__main__':
    asyncio.run(main())
