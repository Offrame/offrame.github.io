"""The whole journey of a person with a photo, on the page as it is published.

    npm run build && npx vite preview --port 4175 &
    python3 scripts/journey.py photo.jpg [folder for screenshots]
"""
import base64
import io
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
sPhoto = sys.argv[1]
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
ART = Path(__file__).parent.parent / 'src/assets/menu'

# Everything that is kept, as it is kept
KEPT = """async () => {
  const oBase = await new Promise((fnDone) => { const o = indexedDB.open('offrame'); o.onsuccess = () => fnDone(o.result) })
  const all = (s) => new Promise((fnDone) => { const o = oBase.transaction(s).objectStore(s).getAll(); o.onsuccess = () => fnDone(o.result) })
  const mFound = {}
  for (const s of ['cards', 'projects', 'pictures']) {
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


with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 874}, device_scale_factor=2, has_touch=True)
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
    expect(oPage.get_by_role('button', name='Privacidad y ajustes. Conexiones a otros sitios: 0')).to_be_visible()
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
    oEdge = oRuler.bounding_box()
    oPage.mouse.move(oEdge['x'] + 100, oEdge['y'] + 20)
    oPage.mouse.down()
    for i in range(12):
        oPage.mouse.move(oEdge['x'] + 100 + i * 5, oEdge['y'] + 20)
    oPage.mouse.up()
    expect(oPage.locator('.adjust .line b')).to_have_text('+34')
    oPage.get_by_role('tab', name='Color').click()
    oPage.get_by_role('button', name='Cálido').click()
    oPage.get_by_role('slider', name='Cálido').fill('60')
    shot('2-ajustar')

    # Layers: two more photos, moved with two fingers, mixed and with a mask
    oPage.get_by_role('button', name='Capas').click()
    oPage.locator('.add input').set_input_files([ART / 'luna.webp', ART / 'noche.webp'])
    expect(oPage.locator('.list li')).to_have_count(3)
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
    expect(oPage.locator('.list li').first).to_contain_text('Trama')
    oPage.get_by_role('button', name='Máscara', exact=True).click()
    oPage.mouse.move(fX - 60, fY)
    oPage.mouse.down()
    for i in range(20):
        oPage.mouse.move(fX - 60 + i * 6, fY + i * 2)
    oPage.mouse.up()
    oPage.get_by_role('button', name='Listo').click()
    expect(oPage.locator('.list li').first).to_contain_text('con máscara')
    # A tap with two fingers takes back the last thing, and one with three does it again
    tap((fX - 30, fY), (fX + 30, fY))
    expect(oPage.locator('.list li').first).not_to_contain_text('con máscara')
    tap((fX - 40, fY), (fX, fY), (fX + 40, fY))
    expect(oPage.locator('.list li').first).to_contain_text('con máscara')

    # What is locked does not move
    oPage.get_by_role('button', name='Foto 2', exact=True).click()
    oPage.get_by_role('button', name='Bloquear Foto 2').click()
    sBefore = oPage.locator('polygon').get_attribute('points')
    oPage.mouse.move(fX, fY)
    oPage.mouse.down()
    oPage.mouse.move(fX + 60, fY + 60, steps=5)
    oPage.mouse.up()
    assert oPage.locator('polygon').get_attribute('points') == sBefore, 'A locked layer has moved'
    expect(oPage.get_by_role('button', name='Borrar', exact=True)).to_be_disabled()
    oPage.get_by_role('button', name='Separar').click()
    shot('4-separadas')
    oPage.get_by_role('button', name='Juntar').click()

    # It comes out as it is seen
    oPage.get_by_role('button', name='Ajustar').click()
    oPage.wait_for_timeout(1500)
    oSeen = Image.open(io.BytesIO(oPage.locator('.stage').screenshot())).convert('RGB')
    oPage.get_by_role('button', name='Exportar').click()
    shot('5-exportar')
    aOut, sName = saved_photo(oPage)
    oOut = Image.open(io.BytesIO(aOut))
    assert oOut.size == Image.open(sPhoto).size and sName == f'{Path(sPhoto).stem}.jpg', (oOut.size, sName)
    iHigh = round(oSeen.width * oOut.height / oOut.width)
    iTop = round((oSeen.height - iHigh) / 2)
    oSmall = oOut.convert('RGB').resize((oSeen.width, iHigh), Image.LANCZOS)
    oCut = oSeen.crop((0, iTop, oSeen.width, iTop + iHigh))
    fApart = sum(ImageStat.Stat(ImageChops.difference(oSmall, oCut)).mean) / 3
    print(f'Exported against seen: {fApart:.2f} of 255 on average')
    assert fApart < 3, fApart
    mExif = oOut.getexif()
    assert not mExif.get_ifd(0x8825) and 0x0110 not in mExif, 'It still says where or with what it was taken'

    # Closing the app loses nothing, not even the way back
    oPage.wait_for_timeout(900)
    oPage.reload()
    oPage.get_by_role('button', name='Proyectos 1 guardado').click()
    shot('6-proyectos')
    oPage.locator('.open').click()
    expect(oPage.get_by_text('Abriendo la foto')).to_have_count(0, timeout=60_000)
    oPage.wait_for_timeout(1500)
    oAgain = Image.open(io.BytesIO(oPage.locator('.stage').screenshot())).convert('RGB')
    fApart = sum(ImageStat.Stat(ImageChops.difference(oSeen, oAgain)).mean) / 3
    print(f'After closing and opening: {fApart:.2f} of 255')
    assert fApart < 0.5, fApart
    for _ in range(3):
        oPage.get_by_role('button', name='Deshacer').click()
    oPage.get_by_role('button', name='Capas').click()
    expect(oPage.locator('.list li').first).not_to_contain_text('con máscara')
    oPage.get_by_role('button', name='Guardar y volver al menú').click()

    # What is kept says nothing to whoever looks at it from outside
    mKept = oPage.evaluate(KEPT)
    assert mKept['cards']['count'] == 1 and mKept['pictures']['count'] == 3, {s: mKept[s]['count'] for s in ('cards', 'projects', 'pictures')}
    assert mKept['readable'] is False, 'The key can be taken out'
    for sClue in ('JFIF', 'Exif', 'RIFF', 'data:image', Path(sPhoto).stem, 'layers', 'iPhone'):
        assert all(sClue not in mKept[s]['text'] for s in ('cards', 'projects', 'pictures')), sClue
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
    oPage.get_by_role('button', name='Privacidad y ajustes').click()
    shot('7-privacidad')
    oPage.get_by_role('button', name='Borrar todo').click()
    oPage.get_by_role('button', name='Borrar todo para siempre').click()
    expect(oPage.get_by_text('0 proyectos guardados')).to_be_visible()
    assert sum(oPage.evaluate(KEPT)[s]['count'] for s in ('cards', 'projects', 'pictures')) == 0
    print('Errors in the console:', aErrors)
    assert not aErrors
    oBrowser.close()
print('OK')
