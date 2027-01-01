"""The whole journey of a person with a collage, on the page as it is published.

    npm run build && npx vite preview --port 4175 &
    python3 scripts/collage.py [folder for screenshots]
"""
import io
import re
import sys
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageStat
from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ART = Path(__file__).parent.parent / 'src/assets/menu'
PHOTOS = [ART / f'{s}.webp' for s in ('cumbre', 'niebla', 'alba', 'nieve')]


def apart(oOne, oOther, fSoft=0.0) -> float:
    if fSoft:
        oOne, oOther = (o.filter(ImageFilter.GaussianBlur(fSoft)) for o in (oOne, oOther))
    return sum(ImageStat.Stat(ImageChops.difference(oOne, oOther)).mean) / 3


# What the machine of GitHub takes its time with is not wrong for that
expect.set_options(timeout=40_000)
with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 874}, device_scale_factor=2, has_touch=True)
    oContext.set_default_timeout(90_000)
    oPage = oContext.new_page()
    oHand = oContext.new_cdp_session(oPage)
    aErrors = []
    oPage.on('console', lambda oMessage: aErrors.append(oMessage.text) if oMessage.type == 'error' else None)
    oPage.on('pageerror', lambda oError: aErrors.append(str(oError)))

    def shot(sName):
        if SHOTS:
            oPage.wait_for_timeout(500)
            oPage.screenshot(path=SHOTS / f'{sName}.png')

    def touch(sType, *aPoints):
        oHand.send('Input.dispatchTouchEvent', {'type': sType, 'timestamp': time.time(), 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(aPoints)]})

    def drag(oFrom, oTo, iHeld=0):
        touch('touchStart', oFrom)
        oPage.wait_for_timeout(iHeld)
        for i in range(1, 11):
            touch('touchMove', (oFrom[0] + (oTo[0] - oFrom[0]) * i / 10, oFrom[1] + (oTo[1] - oFrom[1]) * i / 10))
            oPage.wait_for_timeout(16)
        touch('touchEnd')
        oPage.wait_for_timeout(200)

    def look():
        oPage.wait_for_timeout(900)
        return Image.open(io.BytesIO(oPage.locator('.stage canvas[role=img]').first.screenshot())).convert('RGB')

    def ready():
        expect(oPage.get_by_text('Abriendo la foto')).to_have_count(0)
        while oPage.evaluate("document.getAnimations().some((o) => o.effect?.pseudoElement?.startsWith('::view-transition'))"):
            oPage.wait_for_timeout(50)
        oPage.wait_for_timeout(300)

    oPage.goto(PAGE)
    oPage.get_by_label('Collage: elegir fotos y vídeos').set_input_files(PHOTOS)
    oPanel = oPage.locator('section.collage')
    expect(oPanel).to_be_visible()
    ready()
    oPanel.get_by_role('radio', name='Plantilla 1 de 4').click()
    oBox = oPage.locator('.stage').bounding_box()
    fX, fY = oBox['x'] + oBox['width'] / 2, oBox['y'] + oBox['height'] / 2
    shot('c1-collage')

    # A border that is dragged changes the two photos that it separates, and nothing else
    oOne = look()
    drag((fX, fY - 130), (fX + 50, fY - 130))
    oOther = look()
    iHalf = oOne.height // 2
    assert apart(oOne.crop((0, 0, oOne.width, iHalf - 30)), oOther.crop((0, 0, oOne.width, iHalf - 30))) > 4, 'The border has not moved'
    assert apart(oOne.crop((0, iHalf + 30, oOne.width, oOne.height)), oOther.crop((0, iHalf + 30, oOne.width, oOne.height))) < 0.3, 'The ones below have changed too'

    # A photo moves inside its cell and, held for a moment, to another one
    drag((fX - 100, fY - 120), (fX - 60, fY - 90))
    expect(oPage.locator('path.cell')).to_have_count(1)
    touch('touchStart', (fX - 100, fY - 120))
    expect(oPage.locator('.ghost')).to_be_visible()
    for i in range(1, 11):
        touch('touchMove', (fX - 100 + 20 * i, fY - 120 + 24 * i))
        oPage.wait_for_timeout(16)
    expect(oPage.locator('path.aim')).to_have_count(1)
    touch('touchEnd')
    expect(oPage.locator('.ghost')).to_have_count(0)
    oPage.get_by_role('button', name='Girar la foto').click()
    oPage.get_by_role('button', name='Que se vea entero').click()
    expect(oPage.get_by_role('button', name='Llenar el hueco')).to_be_visible()
    shot('c2-cambiadas')

    # What is between them and what is behind
    oPanel.get_by_role('tab', name='Bordes').click()
    oPanel.get_by_role('button', name='Esquinas').click()
    oPanel.get_by_role('slider', name='Esquinas').fill('30')
    oPanel.get_by_role('tab', name='Fondo').click()
    oPanel.get_by_role('radio', name='Degradado').click()
    oPanel.get_by_role('radio', name='Foto desenfocada').click()
    oPanel.get_by_role('tab', name='Formato').click()
    oPanel.get_by_role('radio', name='1 por 1').click()
    expect(oPage.locator('.stage canvas[role=img]').first).to_have_attribute('aria-label', re.compile('4096 por 4096'))
    shot('c3-formato')

    # Cells that are divided, filled, joined and kept as a template
    oPanel.get_by_role('tab', name='Huecos').click()
    oPanel.get_by_role('button', name='Dividir a lo ancho').click()
    expect(oPage.locator('.empty')).to_have_count(1)
    oPage.get_by_label('Poner una foto o un vídeo en este hueco').set_input_files(ART / 'noche.webp')
    expect(oPage.locator('.empty')).to_have_count(0)
    oPanel.get_by_role('button', name='Guardar plantilla').click()
    expect(oPage.get_by_text('Guardada')).to_be_visible()
    oPanel.get_by_role('tab', name='Plantillas').click()
    expect(oPanel.get_by_role('radio', name='Plantilla tuya 1')).to_have_attribute('aria-checked', 'true')
    oPanel.get_by_role('button', name='Mezclar').click()
    shot('c4-huecos')

    # The tools of a photo work on the one that is touched, and what it has can go to the rest
    oPage.get_by_role('button', name='Filtros').click()
    oBox = oPage.locator('.stage').bounding_box()
    oPage.touchscreen.tap(fX - 90, oBox['y'] + oBox['height'] / 2 - 90)
    oPage.get_by_role('button', name='Hierro').click()
    oPage.get_by_role('button', name='En todas').click()
    expect(oPage.get_by_role('button', name='En todas')).to_be_disabled()
    oPage.get_by_role('button', name='Texto', exact=True).click()
    oPage.get_by_role('button', name='Estilo Pegatina').click()
    oPage.keyboard.type('Montañas')
    oPage.get_by_role('button', name='Listo').click()
    oPage.get_by_role('button', name='Capas').click()
    expect(oPage.locator('.shelf button[data-tile]')).to_have_count(6)
    shot('c5-capas')

    # It comes out as it is seen
    oPage.get_by_role('button', name='Capas').click()
    oPage.wait_for_timeout(800)
    oSeen = look()
    oPage.get_by_role('button', name='Exportar').click()
    expect(oPage.get_by_role('button', name='Guardar JPG')).to_be_enabled(timeout=120_000)
    with oPage.expect_download() as oWait:
        oPage.get_by_role('button', name='Guardar JPG').click()
    oOut = Image.open(oWait.value.path())
    assert oOut.size == (4096, 4096) and oWait.value.suggested_filename.startswith('Collage del '), (oOut.size, oWait.value.suggested_filename)
    iSide = min(oSeen.size)
    iLeft, iTop = (oSeen.width - iSide) // 2, (oSeen.height - iSide) // 2
    fApart = apart(oOut.convert('RGB').resize((iSide, iSide), Image.LANCZOS), oSeen.crop((iLeft, iTop, iLeft + iSide, iTop + iSide)), 2.5)
    print(f'Exported against seen: {fApart:.2f} of 255 on average')
    assert fApart < 2, fApart

    # With its layers apart, for other programs: the same picture, and one layer for each thing
    oPage.get_by_role('button', name='Exportar').click()
    oPage.get_by_role('radio', name='PSD').click()
    oPage.get_by_role('radio', name='Pequeño').click()
    expect(oPage.get_by_role('button', name='Guardar PSD')).to_be_enabled(timeout=120_000)
    with oPage.expect_download() as oWait:
        oPage.get_by_role('button', name='Guardar PSD').click()
    oLayered = Image.open(oWait.value.path())
    # Pillow leaves out the layers that have a mask, so their names are read from the file
    aBytes = Path(oWait.value.path()).read_bytes()
    aNames = [aBytes[o.end() + 8:o.end() + 8 + 2 * int.from_bytes(aBytes[o.end() + 4:o.end() + 8])].decode('utf-16-be') for o in re.finditer(b'8BIMluni', aBytes)]
    assert oLayered.format == 'PSD' and len(aNames) == 7 and aNames[0] == 'Fondo' and aNames[-1] == 'Montañas', aNames
    fApart = apart(oOut.convert('RGB').resize(oLayered.size, Image.LANCZOS), oLayered.convert('RGB'), 2)
    print(f'With its layers apart: {fApart:.2f} of 255')
    assert fApart < 1, fApart

    # And it is there when coming back
    oPage.wait_for_timeout(900)
    oPage.reload()
    oPage.get_by_role('button', name='Proyectos 1 guardado').click()
    oPage.locator('.open').click()
    ready()
    oPage.get_by_role('button', name='Collage', exact=True).click()
    oPage.wait_for_timeout(1200)
    fApart = apart(oSeen, look())
    print(f'After closing and opening: {fApart:.2f} of 255')
    assert fApart < 0.5, fApart
    oPage.get_by_role('button', name='Collage', exact=True).click()
    for _ in range(4):
        oPage.get_by_role('button', name='Deshacer').click()
    shot('c6-deshecho')
    assert apart(oSeen, look()) > 2, 'Undoing has changed nothing'
    for _ in range(4):
        oPage.get_by_role('button', name='Rehacer').click()

    # The design is kept and used again with other photos: what is written stays
    oPage.get_by_role('button', name='Exportar').click()
    oPage.get_by_role('button', name='Guardar como plantilla').click()
    expect(oPage.get_by_text('Está en el menú, en Plantillas')).to_be_visible()
    oPage.get_by_role('button', name='Cerrar').click()
    oPage.get_by_role('button', name='Guardar y volver al menú').click()
    oPage.get_by_role('button', name='Plantillas 1 guardada').click()
    shot('c7-plantillas')
    oPage.get_by_label('Usar la plantilla Collage').set_input_files([ART / 'alba.webp', ART / 'noche.webp'])
    expect(oPage.locator('section.collage')).to_be_visible()
    ready()
    shot('c8-usada')
    oPage.get_by_role('button', name='Guardar y volver al menú').click()
    expect(oPage.get_by_role('button', name='Proyectos 2 guardados')).to_be_visible()
    oPage.get_by_role('button', name='Plantillas 1 guardada').click()
    oPage.get_by_role('button', name='Opciones de').click()
    oPage.get_by_role('button', name='Borrar').click()
    oPage.get_by_role('button', name='Borrar «').click()
    expect(oPage.get_by_text('Todavía no hay ninguna')).to_be_visible()

    # A project is taken to another device in a file that only opens with its password
    oPage.get_by_role('button', name='Volver al menú').click()
    oPage.get_by_role('button', name='Proyectos 2 guardados').click()
    oPage.get_by_role('button', name='Opciones de').last.click()
    oPage.get_by_role('button', name='Llevar a otro dispositivo').click()
    oPage.get_by_label('Contraseña').fill('montañas 27')
    oPage.get_by_role('button', name='Crear').click()
    shot('c9-archivo')
    with oPage.expect_download() as oWait:
        oPage.get_by_role('button', name='Guardar el archivo').click()
    sFile = oWait.value.suggested_filename
    assert sFile.startswith('Collage del ') and sFile.endswith('.offrame'), sFile
    oCopy = Path(tempfile.mkdtemp()) / sFile
    oWait.value.save_as(oCopy)
    aBytes = oCopy.read_bytes()
    assert not any(sClue in aBytes for sClue in (b'JFIF', b'WEBP', b'RIFF', 'Montañas'.encode(), b'layers')), 'The file says something to whoever does not have the password'
    oOther = oBrowser.new_context(viewport={'width': 1300, 'height': 820})
    oOther.set_default_timeout(90_000)
    oDesk = oOther.new_page()
    oDesk.on('pageerror', lambda oError: aErrors.append(str(oError)))
    oDesk.goto(PAGE)
    oDesk.get_by_role('button', name='Proyectos').click()
    oDesk.get_by_label('Traer un proyecto de otro dispositivo').set_input_files(oCopy)
    oDesk.get_by_label('Contraseña').fill('montanas 27')
    oDesk.get_by_role('button', name='Abrir').click()
    expect(oDesk.get_by_role('alert')).to_have_text('La contraseña no es esa.')
    oDesk.get_by_label('Contraseña').fill('montañas 27')
    oDesk.get_by_role('button', name='Abrir').click()
    oDesk.locator('.open').click()
    expect(oDesk.locator('.list li', has_text='Montañas')).to_be_visible()
    expect(oDesk.get_by_text('Abriendo la foto')).to_have_count(0)
    if SHOTS:
        oDesk.wait_for_timeout(1500)
        oDesk.screenshot(path=SHOTS / 'c10-traido.png')
    print('It opens in another device with its password, and not without it')

    print('Errors in the console:', aErrors)
    assert not aErrors
    oBrowser.close()
print('OK')
