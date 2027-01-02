"""The tests of artificial intelligence, as a person would do them and with no connection.

    node scripts/models.ts && npm run build && npx vite preview --port 4175 &
    python3 scripts/ai.py [folder for screenshots]

It works here with the processor, which is slow: what is checked is that it understands, that it follows and that
what is going to be pasted in a chat does not give anything away.
"""
import re
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
MEDIA = Path(__file__).parent / 'media'
# Someone says «Hola, hoy estoy probando el editor de vídeo», a red ball goes from left to right, and something very small:
# without a real graphics chip, a frame of a normal size takes minutes
VOICE, BALL, TINY = str(MEDIA / 'voz.mp4'), str(MEDIA / 'pelota.mp4'), str(MEDIA / 'mini.mp4')
SLOW = 400_000

with sync_playwright() as p:
    # With a folder of its own, as a normal window: in a private one, the browser leaves room for the models or not by chance
    oFolder = TemporaryDirectory()
    oContext = p.chromium.launch_persistent_context(oFolder.name, executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'], viewport={'width': 430, 'height': 932}, has_touch=True)
    oPage = oContext.new_page()
    aWrong, aAsked = [], []
    oPage.on('pageerror', lambda oError: aWrong.append(str(oError)))
    oContext.on('request', lambda oRequest: aAsked.append(oRequest.url))

    def enter():
        oPage.get_by_role('button', name='Privacidad y ajustes').first.click()
        oPage.get_by_role('button', name='Abrir las pruebas').click()

    def wait():
        oPage.wait_for_timeout(300)
        expect(oPage.locator('.doing')).to_have_count(0, timeout=SLOW)

    def must(sText, iTimes):
        oWhere = oPage.get_by_text(sText)
        # What it has written down says why it could not
        assert oWhere.count() == iTimes, f'{sText}: {oWhere.count()}\n' + oPage.locator('pre').inner_text()

    def shoot(sName):
        if SHOTS:
            oPage.screenshot(path=SHOTS / f'{sName}.png', full_page=True)

    oPage.goto(PAGE)
    oPage.evaluate('navigator.serviceWorker.ready')
    enter()
    oPage.get_by_role('button', name='Descargar los modelos').click()
    expect(oPage.get_by_text('Ya están en este dispositivo')).to_be_visible(timeout=SLOW)
    assert all(sUrl.startswith((PAGE, 'blob:', 'data:', 'about:')) for sUrl in aAsked), aAsked
    print('The models come from the site of the app')

    oPage.wait_for_timeout(1500)
    oContext.set_offline(True)
    oPage.reload()
    enter()
    expect(oPage.get_by_text('Estás sin conexión')).to_be_visible()

    oPage.get_by_label('Hablando en silencio').set_input_files(VOICE)
    for sEar in ('rápido', 'preciso'):
        oPage.get_by_role('button', name=f'Subtítulos con el modelo {sEar}').click()
        wait()
    assert oPage.locator('article', has_text='¿Es lo que dices?').count() == 2, 'One of them has taken the other away'
    sFine = ' '.join(oPage.locator('article', has_text='modelo preciso').locator('dd').all_inner_texts()).lower()
    assert 'probando el editor' in sFine, sFine
    print('It hears:', sFine)
    oPage.get_by_role('radio', name='Bien').last.click()
    oPage.get_by_role('button', name='Montar el vídeo con subtítulos').click()
    wait()
    expect(oPage.locator('video')).to_have_count(1)
    fSeconds = oPage.evaluate("async () => { const o = document.querySelector('video'); while (!o.duration) await new Promise((fnDone) => setTimeout(fnDone, 100)); return o.duration }")
    assert abs(fSeconds - 12) < 0.3, fSeconds
    print('It puts the videos together with what is said written on them')
    shoot('hablar')

    oPage.get_by_label('Vídeo con alguien').set_input_files(BALL)
    oPage.get_by_role('button', name='Elegir qué seguir').click()
    expect(oPage.get_by_text('Toca lo que quieras seguir')).to_be_visible(timeout=SLOW)
    oView = oPage.locator('canvas').first
    mBox = oView.bounding_box()
    oView.click(position={'x': mBox['width'] * 105 / 480, 'y': mBox['height'] * 0.5})
    expect(oPage.get_by_text('Si falta algo')).to_be_visible(timeout=SLOW)
    shoot('elegir')
    for sButton in ('Seguirlo, en rápido', 'Seguirlo otra vez, en fino'):
        oPage.get_by_role('button', name=sButton).click()
        wait()
    expect(oPage.get_by_text('¿Lo recorta bien de principio a fin?')).to_have_count(2)
    print('It follows what it is told to')

    oPage.get_by_label('Vídeo con poca calidad').set_input_files(TINY)
    oPage.get_by_role('button', name='Mejorar el vídeo').click()
    wait()
    assert not [oFrame for oFrame in oPage.frames if oFrame != oPage.main_frame], 'The room is still open'
    must('¿Se ve estable, sin parpadeos?', 1)
    oPage.get_by_role('button', name='Mejorarlo con más detalle').click()
    wait()
    must('¿Se ve estable, sin parpadeos?', 2)
    # What was red, green and blue still is: the network darkens, and that is put right afterwards
    aColours = oPage.locator('canvas[aria-label="El fotograma mejorado"]').first.evaluate("o => [0.17, 0.5, 0.83].map(f => [...o.getContext('2d').getImageData(o.width * f, o.height / 2, 1, 1).data].slice(0, 3))")
    for i, aColour in enumerate(aColours):
        assert abs(aColour[i] - 160) < 12 and all(abs(iOther - 60) < 12 for j, iOther in enumerate(aColour) if j != i), aColours
    print('It sharpens the whole video, and the colours are still the same:', aColours)
    shoot('todo')

    sReport = oPage.locator('pre').inner_text()
    print(sReport)
    for sNeeded in ('Conexiones a otros sitios: 0', 'texto: BIEN', 'perdido: 0', 'sinConexion: sí', 'Mejorar la resolución', 'sale: 192 × 128', 'Distinguir voces', 'voces: 1'):
        assert sNeeded in sReport, sNeeded
    assert 'error' not in sReport and 'cierre' not in sReport
    # Before, the precise one needed almost two gigas, and the iPhone closed the page
    aMegas = [int(s) for s in re.findall(r'memoriaMB: (\d+)', sReport)]
    assert aMegas and max(aMegas) < 700, aMegas
    for sPrivate in ('voz', 'pelota', '.mp4', 'probando', 'editor', 'hola'):
        assert not re.search(rf'\b{re.escape(sPrivate)}\b', sReport.lower()), f'The report gives away: {sPrivate}'
    print('What is pasted in the chat does not give anything away')

    # And in a film: what is said is written over it, and what is changed in one is changed in all of them
    oPage.reload()
    oPage.get_by_label('Vídeo: elegir vídeos y fotos').set_input_files([VOICE, VOICE])
    expect(oPage.get_by_role('region', name='Montaje')).to_be_visible(timeout=60_000)
    oTools = oPage.get_by_role('navigation', name='Herramientas')
    oTools.get_by_role('button', name='Texto').click()
    oPage.get_by_role('button', name='Subtítulos').click()
    oPage.get_by_role('radio', name='Preciso').click()
    oPage.get_by_role('button', name='Un color por voz').click()
    oPage.get_by_role('button', name='Crear subtítulos').click()
    expect(oPage.get_by_role('button', name='Quitar todos')).to_be_visible(timeout=SLOW)
    oPage.wait_for_timeout(500)
    shoot('subtitulos')
    oPage.get_by_role('button', name='Resaltar cada palabra').click()
    oPage.wait_for_timeout(1500)
    oPage.get_by_role('button', name='Listo').click()
    oPage.get_by_role('button', name='Estilo Nota').click()
    oPage.wait_for_timeout(500)
    oTools.get_by_role('button', name='Montaje').click()
    aSaid = [o.inner_text() for o in oPage.locator('.time li button').all() if 'encima' in o.inner_text()]
    sAll = ' '.join(aSaid).lower()
    assert len(aSaid) >= 2 and sAll.count('editor') == 2, aSaid
    # The second time that it is said, in the other piece, it has the look that was given to the first one: black over white
    oPage.get_by_label('Momento del vídeo').first.fill('8')
    oPage.wait_for_timeout(1500)
    oOther = oPage.locator('.time li button').filter(has_text='encima').last
    oOther.evaluate('(o) => o.click()')
    oPage.wait_for_timeout(800)
    shoot('subtitulos-todos')
    oTools.get_by_role('button', name='Texto').click()
    oPage.get_by_role('tab', name='Fondo').click()
    oPage.wait_for_timeout(300)
    assert not [oFrame for oFrame in oPage.frames if oFrame != oPage.main_frame], 'The room is still open'
    print('It writes the subtitles of a film:', aSaid)
    assert not aWrong, aWrong
    oContext.close()
    oFolder.cleanup()
print('OK')
