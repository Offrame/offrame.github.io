"""The tests of artificial intelligence, as a person would do them and with no connection.

    node scripts/models.ts && npm run build && npx vite preview --port 4175 &
    python3 scripts/ai.py [folder for screenshots]

It works here with the processor, which is slow: what is checked is that it understands, that it follows and that
what is going to be pasted in a chat does not give anything away.
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
MEDIA = Path(__file__).parent / 'media'
# Someone says «Hola, hoy estoy probando el editor de vídeo», and a red ball goes from left to right
VOICE, BALL = str(MEDIA / 'voz.mp4'), str(MEDIA / 'pelota.mp4')
SLOW = 400_000

with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 932}, has_touch=True)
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

    oPage.get_by_label('Vídeo con poca calidad').set_input_files(BALL)
    oPage.get_by_role('button', name='Mejorar unos fotogramas').click()
    wait()
    assert not [oFrame for oFrame in oPage.frames if oFrame != oPage.main_frame], 'The room is still open'
    expect(oPage.get_by_text('Un vídeo de 20 segundos tardaría')).to_be_visible()
    oPage.get_by_role('button', name='Probar con más detalle').click()
    wait()
    expect(oPage.get_by_text('Un vídeo de 20 segundos tardaría')).to_have_count(2)
    print('It sharpens')
    shoot('todo')

    sReport = oPage.locator('pre').inner_text()
    print(sReport)
    for sNeeded in ('Conexiones a otros sitios: 0', 'texto: BIEN', 'perdido: 0', 'sinConexion: sí', 'Mejorar la resolución'):
        assert sNeeded in sReport, sNeeded
    assert 'error' not in sReport and 'cierre' not in sReport
    # Before, the precise one needed almost two gigas, and the iPhone closed the page
    aMegas = [int(s) for s in re.findall(r'memoriaMB: (\d+)', sReport)]
    assert aMegas and max(aMegas) < 700, aMegas
    for sPrivate in ('voz', 'pelota', '.mp4', 'probando', 'editor', 'hola'):
        assert not re.search(rf'\b{re.escape(sPrivate)}\b', sReport.lower()), f'The report gives away: {sPrivate}'
    print('What is pasted in the chat does not give anything away')
    assert not aWrong, aWrong
    oBrowser.close()
print('OK')
