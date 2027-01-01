"""The whole journey of a person with a photo, on the page as it is published.

    npm run build && npx vite preview --port 4175 &
    python3 scripts/journey.py photo.jpg [folder for screenshots]
"""
import base64
import io
import math
import re
import sys
import tempfile
from datetime import datetime, timedelta
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageStat
from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
sPhoto = sys.argv[1]
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
ART = Path(__file__).parent.parent / 'src/assets/menu'
FONT = Path(__file__).parent.parent / 'node_modules/@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2'

# Everything that is kept, as it is kept
KEPT = """async () => {
  const oBase = await new Promise((fnDone) => { const o = indexedDB.open('offrame'); o.onsuccess = () => fnDone(o.result) })
  const all = (s) => new Promise((fnDone) => { const o = oBase.transaction(s).objectStore(s).getAll(); o.onsuccess = () => fnDone(o.result) })
  const mFound = {}
  for (const s of ['cards', 'projects', 'pictures', 'filters', 'styles', 'fonts']) {
    const aKept = await all(s)
    mFound[s] = { count: aKept.length, text: aKept.map((o) => new TextDecoder('latin1').decode(o.data)).join('') }
  }
  const [oKey] = await all('keys')
  mFound.readable = oKey ? await crypto.subtle.exportKey('raw', oKey.key).then(() => true, () => false) : null
  oBase.close()
  return mFound
}"""


def saved_photo(oPage, sButton='Guardar JPG') -> tuple[bytes, str]:
    expect(oPage.get_by_role('button', name=sButton)).to_be_enabled(timeout=120_000)
    with oPage.expect_download() as oWait:
        oPage.get_by_role('button', name=sButton).click()
    return Path(oWait.value.path()).read_bytes(), oWait.value.suggested_filename


def touch(sType: str, *aPoints, fAt: float | None = None):
    oHand.send('Input.dispatchTouchEvent', {'type': sType, 'timestamp': fAt or time.time(), 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(aPoints)]})


def tap(*aPoints):
    """It lasts what a tap lasts, however slow the machine that plays it is."""
    fNow = time.time()
    touch('touchStart', *aPoints, fAt=fNow)
    touch('touchEnd', fAt=fNow + 0.09)


# The machine that runs this before publishing draws without a graphics chip, and takes its time
def still(look):
    """A slow machine may still be making it finer: it is looked at when it no longer changes."""
    oNow = look()
    for _ in range(20):
        time.sleep(0.5)
        oWas, oNow = oNow, look()
        if oWas.tobytes() == oNow.tobytes():
            break
    return oNow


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

    oPage.goto(PAGE)
    expect(oPage.get_by_role('button', name='0 conexiones a otros sitios. Privacidad y ajustes')).to_be_visible()
    shot('1-menu')

    # Opening and adjusting
    oPage.get_by_label('Foto: abrir una foto').set_input_files(sPhoto)
    expect(oPage.get_by_role('img', name=f'{Path(sPhoto).stem}')).to_be_visible(timeout=60_000)
    expect(oPage.get_by_text('Abriendo la foto')).to_have_count(0, timeout=60_000)
    # The change from one screen to the next lets nothing through while it lasts
    while oPage.evaluate("document.getAnimations().some((o) => o.effect?.pseudoElement?.startsWith('::view-transition'))"):
        oPage.wait_for_timeout(50)
    oPage.wait_for_timeout(200)
    oRuler = oPage.locator('.adjust .ruler')
    # Touching the tool that is open closes it, and touching it again brings it back as it was
    iOpen = oPage.locator('.stage').bounding_box()['height']
    oPage.get_by_role('button', name='Contraste').click()
    oPage.get_by_role('button', name='Ajustar').click()
    expect(oRuler).to_be_hidden()
    assert oPage.locator('.stage').bounding_box()['height'] > iOpen + 150
    oPage.get_by_role('button', name='Ajustar').click()
    expect(oPage.get_by_role('button', name='Contraste')).to_have_attribute('aria-pressed', 'true')
    oPage.get_by_role('button', name='Brillo').click()
    oEdge = oRuler.bounding_box()
    oPage.mouse.move(oEdge['x'] + 100, oEdge['y'] + 20)
    oPage.mouse.down()
    for i in range(12):
        oPage.mouse.move(oEdge['x'] + 100 + i * 5, oEdge['y'] + 20)
    oPage.mouse.up()
    oValue = oPage.locator('.adjust .dials [aria-pressed=true] b')
    expect(oValue).to_have_text(re.compile(r'\+(2[6-9]|3[0-2])'))
    # Two touches on its circle leave it as it was, and that can be undone
    oPage.get_by_role('button', name='Brillo').dblclick()
    expect(oValue).to_have_text('0')
    oPage.get_by_role('button', name='Deshacer').click()
    expect(oValue).to_have_text(re.compile(r'\+(2[6-9]|3[0-2])'))
    oPage.get_by_role('tab', name='Color').click()
    oPage.get_by_role('button', name='Cálido').click()
    oPage.get_by_role('slider', name='Cálido').fill('60')
    shot('2-ajustar')
    oPage.get_by_role('button', name='HSL').click()
    oPage.get_by_role('radio', name='Azul').click()
    oPage.get_by_role('slider', name='Azul: Tono').fill('-40')
    oPage.get_by_role('button', name='Listo').click()
    oPage.get_by_role('button', name='Curva').click()
    oBox = oPage.locator('.curve').bounding_box()
    oPage.mouse.click(oBox['x'] + 60, oBox['y'] + 190)
    expect(oPage.locator('.curve circle')).to_have_count(3)
    oPage.get_by_role('button', name='Listo').click()
    oPage.get_by_role('tab', name='Iluminación').click()
    oPage.get_by_role('button', name='Corregir').click()
    oPage.get_by_role('slider', name='Corregir').fill('50')
    oPage.get_by_role('tab', name='Detalles').click()
    oPage.get_by_role('button', name='Claridad').click()
    oPage.get_by_role('slider', name='Claridad').fill('45')

    # A filter on top, and one of their own made from all of it that looks the same
    oPage.get_by_role('button', name='Filtros').click()
    oPage.get_by_role('button', name='Hierro').click()
    oPage.get_by_role('slider', name='Intensidad del filtro').fill('60')
    oPage.wait_for_timeout(600)
    shot('2-filtros')
    look = lambda: Image.open(io.BytesIO(oPage.locator('.stage').screenshot())).convert('RGB')
    oWith = still(look)
    oPage.get_by_role('tab', name='Míos').click()
    oPage.get_by_role('button', name='Guardar', exact=True).click()
    oPage.get_by_label('Nombre del filtro').fill('Prueba')
    oPage.get_by_role('button', name='Guardar', exact=True).last.click()
    expect(oPage.get_by_role('button', name='Prueba')).to_be_visible()
    oPage.wait_for_timeout(2200)
    fApart = sum(ImageStat.Stat(ImageChops.difference(oWith, still(look))).mean) / 3
    assert fApart < 0.3, f'Keeping a filter has changed the photo: {fApart}'

    # Cropping, which can be opened again
    oPage.get_by_role('button', name='Recortar').click()
    oPage.get_by_role('radio', name='4:5').click()
    oPage.get_by_role('tab', name='Enderezar').click()
    oPage.get_by_role('slider', name='Enderezar').fill('40')
    shot('2-recortar')
    oPage.get_by_role('button', name='Aplicar').click()
    w, h = Image.open(sPhoto).size
    iCutW, iCutH = map(int, re.findall(r'(\d+) por (\d+)', oPage.locator('.stage canvas[role=img]').get_attribute('aria-label'))[0])
    assert abs(iCutW / iCutH - 0.8) < 0.01 and iCutW < w, (iCutW, iCutH)

    # Layers: two more photos, moved with two fingers, mixed and with a mask
    oPage.get_by_role('button', name='Capas').click()
    oPage.get_by_role('button', name='Añadir', exact=True).click()
    oPage.locator('.layers .tall input').set_input_files([ART / 'luna.webp', ART / 'noche.webp'])
    # Each one in the row says what it has to whoever does not see it
    oTiles = oPage.locator('.shelf button[data-tile]')
    has = lambda sWords: re.compile(f'.*{sWords}.*')
    expect(oTiles).to_have_count(3)
    oPage.wait_for_timeout(500)
    oStage = oPage.locator('.stage').bounding_box()
    fX, fY = oStage['x'] + oStage['width'] / 2, oStage['y'] + oStage['height'] / 2
    touch('touchStart', (fX - 50, fY), (fX + 50, fY))
    for i in range(1, 11):
        oPage.wait_for_timeout(20)
        touch('touchMove', (fX - 50 - i, fY - i * 5), (fX + 50 + i, fY + i * 5))
    touch('touchEnd')
    shot('3-capas')
    oPage.get_by_role('button', name='Mezcla').click()
    oPage.get_by_role('radio', name='Trama').click()
    oPage.get_by_role('button', name='Listo').click()
    expect(oTiles.first).to_have_attribute('aria-label', has('Trama'))
    oPage.get_by_role('button', name='Máscara', exact=True).click()
    oPage.mouse.move(fX - 60, fY)
    oPage.mouse.down()
    for i in range(20):
        oPage.mouse.move(fX - 60 + i * 6, fY + i * 2)
    oPage.mouse.up()
    oPage.get_by_role('button', name='Listo').click()
    expect(oTiles.first).to_have_attribute('aria-label', has('con máscara'))
    # A tap with two fingers takes back the last thing, and one with three does it again
    tap((fX - 30, fY), (fX + 30, fY))
    expect(oTiles.first).not_to_have_attribute('aria-label', has('con máscara'))
    tap((fX - 40, fY), (fX, fY), (fX + 40, fY))
    expect(oTiles.first).to_have_attribute('aria-label', has('con máscara'))

    # A text: written, with two words that look different, hidden behind something and with a font of their own
    oPage.get_by_role('button', name='Texto', exact=True).click()
    oPage.get_by_role('button', name='Estilo Neón').click()
    expect(oPage.get_by_label('Palabras del texto')).to_be_focused()
    oPage.keyboard.type('Hola desde la cima')
    oPage.get_by_role('button', name='Listo').click()
    expect(oPage.locator('.text .tabs')).to_have_count(1)
    shot('3-texto')
    oPage.get_by_role('tab', name='Color').click()
    oPage.locator('.words button', has_text='cima').click()
    oPage.get_by_role('button', name='Color #ffc42e').click()
    oPage.get_by_role('tab', name='Formato').click()
    oPage.locator('.words button', has_text='Hola').click()
    oPage.get_by_role('slider', name='Tamaño').fill('160')
    oPage.get_by_role('tab', name='Curva').click()
    oPage.get_by_role('slider', name='Curva').fill('20')
    oPage.get_by_role('tab', name='Contorno').click()
    oPage.get_by_role('button', name='Añadir', exact=True).click()
    oPage.get_by_role('tab', name='Estilos').click()
    oPage.get_by_role('button', name='Guardar', exact=True).click()
    oPage.get_by_label('Nombre del estilo').fill('Cartel')
    oPage.get_by_role('button', name='Guardar', exact=True).last.click()
    expect(oPage.get_by_role('button', name='Estilo Cartel')).to_be_visible()
    oPage.get_by_role('tab', name='Detrás').click()
    oPage.mouse.move(fX + 20, fY - 30)
    oPage.mouse.down()
    oPage.mouse.move(fX + 90, fY + 30, steps=10)
    oPage.mouse.up()
    oPage.get_by_role('tab', name='Fuente').click()
    oPage.get_by_role('tab', name='Mías').click()
    oPage.locator('.add input').set_input_files(FONT)
    oOwn = oPage.locator('.grid button', has_text='shrikhand')
    expect(oOwn).to_have_attribute('aria-pressed', 'true')
    oPage.wait_for_timeout(800)
    oBefore = look()
    oPage.get_by_role('button', name='Borrar la elegida').click()
    expect(oOwn).to_have_count(0)
    oPage.wait_for_timeout(800)
    # Without the notice, which comes down from the top
    iFrom = oBefore.height // 5
    fApart = sum(ImageStat.Stat(ImageChops.difference(*(oOne.crop((0, iFrom, oOne.width, oOne.height)) for oOne in (oBefore, look())))).mean) / 3
    assert fApart < 0.3, f'Taking a font out of the list has changed the text: {fApart}'
    shot('3-texto-hecho')

    # Drawing: several strokes in one layer, an arrow in its own, and something covered
    def drag(fFromX, fFromY, fToX, fToY, iSteps=12):
        oPage.mouse.move(fFromX, fFromY)
        oPage.mouse.down()
        oPage.mouse.move(fToX, fToY, steps=iSteps)
        oPage.mouse.up()

    oPage.get_by_role('button', name='Dibujar').click()
    oDraw = oPage.locator('.draw')
    for sBrush, iDown in (('Neón', 90), ('Pincel', 120), ('Tiza', 150)):
        oDraw.get_by_role('radio', name=sBrush, exact=True).click()
        drag(fX - 120, fY + iDown, fX + 110, fY + iDown + 12)
    oDraw.get_by_role('tab', name='Goma').click()
    expect(oDraw).to_contain_text('Borrar «Dibujo» entero')
    drag(fX, fY + 80, fX, fY + 170)
    oDraw.get_by_role('tab', name='Formas').click()
    drag(fX - 130, fY - 150, fX - 40, fY - 90)
    expect(oPage.locator('polygon')).to_have_count(1)
    oDraw.get_by_role('button', name='Color #3d8bff').click()
    oDraw.get_by_role('tab', name='Censura').click()
    drag(fX + 20, fY - 160, fX + 130, fY - 130)
    oDraw.get_by_role('radio', name='Bloque').click()
    oDraw.get_by_role('radio', name='Cuadro').click()
    drag(fX + 40, fY - 110, fX + 130, fY - 80)
    # A second finger says that it was not a stroke
    touch('touchStart', (fX - 60, fY + 40))
    touch('touchMove', (fX - 50, fY + 40))
    touch('touchStart', (fX - 50, fY + 40), (fX + 50, fY + 40))
    touch('touchEnd')
    # What was painted over the screen while the finger was on it does not stay there
    oPage.wait_for_timeout(200)
    assert oPage.evaluate("() => { const oSheet = document.querySelector('canvas.sheet'); return oSheet.width > 300 && oSheet.getContext('2d').getImageData(0, 0, oSheet.width, oSheet.height).data.every((iValue) => !iValue) }")
    shot('3-dibujo')

    # Something is taken away from the photo, tried in another way, and a part of it is copied onto another
    def settled():
        oPage.wait_for_timeout(150)
        expect(oPage.locator('.stage .ask')).to_have_count(0)
        expect(oErase.get_by_role('button', name='Quitar todos los arreglos')).to_be_enabled()

    oPage.get_by_role('button', name='Borrador').click()
    oErase = oPage.locator('.erase')
    oWith = look()
    drag(fX - 60, fY + 190, fX + 40, fY + 195)
    settled()
    oBox = ImageChops.difference(oWith, look()).point(lambda i: 255 if i > 12 else 0).getbbox()
    assert oBox and oBox[1] > oWith.height * 0.6, f'Nothing has been taken away from the photo, or not where the finger was: {oBox}'
    oErase.get_by_role('button', name='Probar otro relleno').click()
    settled()
    shot('3-borrador')
    oErase.get_by_role('tab', name='Clonar').click()
    oPage.mouse.click(fX - 90, fY - 190)
    expect(oErase).to_contain_text('La cruz marca')
    drag(fX + 60, fY + 185, fX + 110, fY + 185)
    drag(fX + 60, fY + 195, fX + 110, fY + 195)
    settled()
    shot('3-clonar')

    # A sticker: surrounded loosely, its edge is found, something is taken off and it is put with its outline
    oPage.get_by_role('button', name='Stickers').click()
    with oPage.expect_file_chooser() as oChooser:
        oPage.locator('.from label', has_text='Otra foto').click()
    oChooser.value.set_files(ART / 'cumbre-fg.webp')
    oCut = oPage.locator('.cut[role=img]')
    expect(oCut).to_contain_text('Rodea con el dedo')
    oBox = oCut.bounding_box()
    fMidX, fMidY = oBox['x'] + oBox['width'] / 2, oBox['y'] + oBox['height'] / 2
    oPage.mouse.move(fMidX + 150, fMidY)
    oPage.mouse.down()
    for i in range(1, 25):
        oPage.mouse.move(fMidX + math.cos(i / 24 * math.tau) * 150, fMidY + math.sin(i / 24 * math.tau) * 190)
    oPage.mouse.up()
    expect(oPage.get_by_role('button', name='Listo')).to_be_enabled()
    oPage.get_by_role('radio', name='Quitar').click()
    oPage.get_by_role('switch', name='Seguir los bordes').click()
    drag(fMidX - 120, fMidY + 90, fMidX + 120, fMidY + 90)
    shot('3-recortar')
    oPage.get_by_role('button', name='Deshacer').click()
    expect(oPage.get_by_role('button', name='Rehacer')).to_be_enabled()
    oPage.get_by_role('button', name='Listo').click()
    expect(oPage.get_by_role('radio', name='Pegatina')).to_have_attribute('aria-checked', 'true')
    expect(oPage.locator('polygon')).to_have_count(1)
    shot('3-sticker')

    # Going back to the light is going back to the photo, and the text stays as a layer
    oPage.get_by_role('button', name='Ajustar').click()
    expect(oPage.locator('.adjust .whom')).to_have_text('Sticker')
    oPage.get_by_role('button', name='Capas').click()
    expect(oTiles).to_have_count(9)
    expect(oTiles.filter(has_text='Hola desde la cima')).to_have_attribute('aria-label', has('con máscara'))

    # What is locked does not move
    oTiles.filter(has_text='Foto 2').click()
    oPage.get_by_role('button', name='Bloquear Foto 2').click()
    sBefore = oPage.locator('polygon').get_attribute('points')
    oPage.mouse.move(fX, fY)
    oPage.mouse.down()
    oPage.mouse.move(fX + 60, fY + 60, steps=5)
    oPage.mouse.up()
    assert oPage.locator('polygon').get_attribute('points') == sBefore, 'A locked layer has moved'
    expect(oPage.get_by_role('button', name='Borrar', exact=True)).to_be_disabled()
    # Two that go together: they fade as one, move as one and, made into one image, nothing changes
    oPage.get_by_role('button', name='Juntar').click()
    for sName in ('Hola desde la cima', 'Dibujo', 'Flecha'):
        oTiles.filter(has_text=sName).click()
    oTiles.filter(has_text='Foto 2').click()
    oPage.get_by_role('button', name='Agrupar').click()
    expect(oTiles).to_have_count(7)
    oPage.get_by_role('slider', name='Opacidad del grupo').fill('70')
    drag(fX, fY, fX + 12, fY + 8)
    shot('4-grupo')
    oWith = still(look)
    oPage.get_by_role('button', name='Fusionar').click()
    expect(oPage.get_by_role('button', name='Mezcla')).to_be_visible(timeout=60_000)
    # It is first seen as it comes out of its project, and then as fine as the screen can show it
    for _ in range(20):
        oMerged = look()
        fApart = sum(ImageStat.Stat(ImageChops.difference(oWith.filter(ImageFilter.GaussianBlur(2)), oMerged.filter(ImageFilter.GaussianBlur(2)))).mean) / 3
        if fApart < 1.4:
            break
    print(f'Seen before and after merging: {fApart:.2f} of 255')
    # The frame around it is not the same: now it also takes in what the letters have around them
    assert fApart < 1.4, fApart
    oPage.get_by_role('button', name='Deshacer').click()
    expect(oPage.get_by_role('button', name='Separar')).to_be_visible()
    oPage.get_by_role('button', name='Despiece').click()
    shot('4-separadas')
    oPage.get_by_role('button', name='Despiece').click()

    # It comes out as it is seen. With everything closed, the photo takes the whole width
    oPage.get_by_role('button', name='Capas').click()
    oPage.wait_for_timeout(1500)
    oSeen = Image.open(io.BytesIO(oPage.locator('.stage').screenshot())).convert('RGB')
    oPage.get_by_role('button', name='Exportar').click()
    shot('5-exportar')
    aOut, sName = saved_photo(oPage)
    oOut = Image.open(io.BytesIO(aOut))
    assert oOut.size == (iCutW, iCutH) and sName == f'{Path(sPhoto).stem}.jpg', (oOut.size, sName)
    iHigh = round(oSeen.width * oOut.height / oOut.width)
    iTop = round((oSeen.height - iHigh) / 2)
    oSmall = oOut.convert('RGB').resize((oSeen.width, iHigh), Image.LANCZOS)
    oCut = oSeen.crop((0, iTop, oSeen.width, iTop + iHigh))
    # A small photo has less detail than the screen: what matters is that everything has its colour and its place
    oSoft = ImageFilter.GaussianBlur(2.5)
    fApart = sum(ImageStat.Stat(ImageChops.difference(oSmall.filter(oSoft), oCut.filter(oSoft))).mean) / 3
    print(f'Exported against seen: {fApart:.2f} of 255 on average')
    assert fApart < 2, fApart
    mExif = oOut.getexif()
    assert not mExif.get_ifd(0x8825) and 0x0110 not in mExif, 'It still says where or with what it was taken'
    oTaken = datetime.strptime(mExif.get_ifd(0x8769)[0x9003], '%Y:%m:%d %H:%M:%S')
    assert abs(datetime.now() - oTaken) < timedelta(minutes=3), oTaken

    # Closing the app loses nothing, not even the way back
    oPage.wait_for_timeout(900)
    oPage.reload()
    oPage.get_by_role('button', name='Proyectos 1 guardado').click()
    shot('6-proyectos')
    oPage.locator('.open').click()
    expect(oPage.get_by_text('Abriendo la foto')).to_have_count(0, timeout=60_000)
    oPage.wait_for_timeout(1500)
    oPage.get_by_role('button', name='Ajustar').click()
    oPage.wait_for_timeout(1500)
    oAgain = Image.open(io.BytesIO(oPage.locator('.stage').screenshot())).convert('RGB')
    fApart = sum(ImageStat.Stat(ImageChops.difference(oSeen, oAgain)).mean) / 3
    print(f'After closing and opening: {fApart:.2f} of 255')
    assert fApart < 0.5, fApart
    for _ in range(3):
        oPage.get_by_role('button', name='Deshacer').click()
    oPage.get_by_role('button', name='Capas').click()
    # The group was made three steps ago
    expect(oTiles).to_have_count(9)
    oTiles.last.click()
    oPage.get_by_role('button', name='Filtros').click()
    oPage.get_by_role('tab', name='Míos').click()
    expect(oPage.get_by_role('button', name='Prueba')).to_be_visible()
    oPage.get_by_role('button', name='Ajustar').click()
    oPage.get_by_role('button', name='Copiar', exact=True).click()
    oPage.get_by_role('button', name='Guardar y volver al menú').click()

    # What is kept says nothing to whoever looks at it from outside
    mKept = oPage.evaluate(KEPT)
    assert mKept['cards']['count'] == 1 and mKept['pictures']['count'] == 10, {s: mKept[s]['count'] for s in ('cards', 'projects', 'pictures')}
    assert mKept['readable'] is False, 'The key can be taken out'
    for sClue in ('JFIF', 'Exif', 'RIFF', 'data:image', Path(sPhoto).stem, 'layers', 'iPhone', 'Prueba', 'Cartel', 'Hola', 'wOF2'):
        assert all(sClue not in mKept[s]['text'] for s in ('cards', 'projects', 'pictures', 'filters', 'styles', 'fonts')), sClue
    print('Kept sealed: nothing can be read from outside')

    # Copies are their own, and deleting leaves nothing behind
    oPage.get_by_role('button', name='Proyectos 1 guardado').click()
    oPage.get_by_role('button', name='Opciones de').click()
    oPage.get_by_role('button', name='Duplicar').click()
    expect(oPage.locator('.open')).to_have_count(2)
    oPage.get_by_role('button', name='Opciones de').last.click()
    oPage.get_by_role('button', name='Borrar').click()
    oPage.get_by_role('button', name='Borrar «').click()
    expect(oPage.locator('.open')).to_have_count(1)
    oPage.locator('.open').click()
    expect(oPage.get_by_text('Abriendo la foto')).to_have_count(0, timeout=60_000)
    oPage.get_by_role('button', name='Guardar y volver al menú').click()
    # What was done to the light of one photo is put on another one, even after closing the app
    oPage.reload()
    oPage.get_by_label('Foto: abrir una foto').set_input_files(ART / 'nieve.webp')
    oPage.get_by_role('button', name='Pegar').click()
    expect(oPage.get_by_role('button', name='Pegar')).to_have_count(0)
    oPage.get_by_role('button', name='Filtros').click()
    expect(oPage.get_by_role('slider', name='Intensidad del filtro')).to_be_visible()
    oPage.get_by_role('button', name='Guardar y volver al menú').click()
    oPage.get_by_role('button', name='Privacidad y ajustes').click()
    shot('7-privacidad')
    oPage.get_by_role('button', name='Borrar todo').click()
    oPage.get_by_role('button', name='Borrar todo para siempre').click()
    expect(oPage.get_by_text('0 proyectos guardados')).to_be_visible()
    assert sum(oPage.evaluate(KEPT)[s]['count'] for s in ('cards', 'projects', 'pictures', 'filters', 'styles', 'fonts')) == 0

    # The livelier colours of a phone come out as they went in
    LIVELY = (20, 200, 180)
    oP3 = Path(tempfile.mkdtemp()) / 'viva.jpg'
    oP3.write_bytes(base64.b64decode(oPage.evaluate("""async (c) => {
      const oCanvas = new OffscreenCanvas(400, 500), oPen = oCanvas.getContext('2d', { colorSpace: 'display-p3' })
      oPen.fillStyle = `color(display-p3 ${c[0] / 255} ${c[1] / 255} ${c[2] / 255})`; oPen.fillRect(0, 0, 400, 500)
      const oBlob = await oCanvas.convertToBlob({ type: 'image/jpeg', quality: 1 })
      return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(oBlob) })
    }""", list(LIVELY))))
    oPage.get_by_role('button', name='Volver al menú').click()
    oPage.get_by_label('Foto: abrir una foto').set_input_files(oP3)
    oPage.get_by_role('button', name='Exportar').click()
    aOut, _ = saved_photo(oPage)
    oOut = Image.open(io.BytesIO(aOut))
    assert b'P3' in oOut.info.get('icc_profile', b'').replace(b'\0', b''), 'The photo does not say that its colours are the lively ones'
    assert max(abs(a - b) for a, b in zip(oOut.convert('RGB').getpixel((200, 250)), LIVELY)) <= 3, oOut.convert('RGB').getpixel((200, 250))
    print('Lively colours come out as they went in')

    print('Errors in the console:', aErrors)
    assert not aErrors
    oBrowser.close()
print('OK')
