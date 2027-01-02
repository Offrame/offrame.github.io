"""Something is pointed at in a film, and it is followed from there to the end and back to the beginning: first it is left alone, and then the
camera goes after it. It is half a second, because here there is no real graphics chip.

    node scripts/models.ts && npm run build && npx vite preview --port 4175 &
    npx vite --port 4176 &
    python3 scripts/follow.py [folder for screenshots]
"""
import base64
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
# A red ball of 480 × 270 that goes from left to right, in front of a background that goes from blue to orange
BALL = str(Path(__file__).parent / 'media/pelota.mp4')

# Where there is red in each frame, and the colour of a corner
READ = '''async ([sFile, aTimes]) => {
  const { readClip, MovingClip } = await import('/src/movie/clips.ts')
  const oFile = new Blob([Uint8Array.from(atob(sFile), (sOne) => sOne.charCodeAt(0))])
  const { w, h, seconds } = await readClip(oFile)
  const oClip = await MovingClip.open(oFile, seconds)
  const aOut = []
  const oPen = new OffscreenCanvas(w, h).getContext('2d')
  for await (const oFrame of oClip.frames(aTimes)) {
    oFrame.draw(oPen, 0, 0, w, h)
    oFrame.close()
    const { data: aData } = oPen.getImageData(0, 0, w, h)
    let [iAll, fX] = [0, 0]
    for (let i = 0; i < aData.length; i += 4) if (aData[i] > 150 && aData[i + 1] < 90 && aData[i + 2] < 90) { iAll++; fX += (i / 4) % w }
    aOut.push({ share: iAll / (w * h), x: fX / iAll / w, corner: [...aData.slice((h * 0.9 | 0) * w * 4 + 40, (h * 0.9 | 0) * w * 4 + 43)] })
  }
  oClip.close()
  return aOut
}'''

expect.set_options(timeout=400_000)
with sync_playwright() as p:
    oFolder = TemporaryDirectory()
    oContext = p.chromium.launch_persistent_context(oFolder.name, executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'], viewport={'width': 430, 'height': 874}, has_touch=True, accept_downloads=True)
    oContext.set_default_timeout(120_000)
    oPage = oContext.new_page()
    oReader = oContext.new_page()
    oReader.goto('http://localhost:4176/')
    oPage.bring_to_front()
    aWrong, aAsked = [], []
    oPage.on('pageerror', lambda oError: aWrong.append(str(oError)))
    oContext.on('request', lambda o: aAsked.append(o.url) if not o.url.startswith(('http://localhost:', 'data:', 'blob:', 'about:')) else None)

    def shoot(sName):
        if SHOTS:
            oPage.screenshot(path=SHOTS / f'follow-{sName}.png')

    def act(sName):
        oPage.locator('.acts').get_by_role('button', name=sName, exact=True).click()
        oPage.wait_for_timeout(500)

    def seek(fTime):
        oPage.get_by_label('Momento del vídeo').first.fill(str(fTime))
        oPage.wait_for_timeout(600)

    def made():
        oPage.get_by_role('button', name='Exportar', exact=True).click()
        oPage.get_by_role('radio', name='720p').click()
        oPage.get_by_role('button', name='Crear el vídeo').click()
        oSave = oPage.get_by_role('button', name='Guardar MP4')
        expect(oSave).to_be_visible()
        with oPage.expect_download() as oDown:
            oSave.click()
        oPage.wait_for_timeout(400)
        return oReader.evaluate(READ, [base64.b64encode(Path(oDown.value.path()).read_bytes()).decode(), [0.01, 0.15, 0.3, 0.45]])

    oPage.goto(PAGE)
    oPage.get_by_label('Vídeo: elegir vídeos y fotos').set_input_files(BALL)
    expect(oPage.get_by_role('region', name='Montaje')).to_be_visible()
    oPage.wait_for_timeout(1000)
    seek(0.5)
    act('Separar')
    act('Eliminar')
    # From the middle, so that it has to go both ways
    seek(0.2)
    oBefore = made()
    act('Quitar fondo')
    expect(oPage.get_by_text('Toca lo que quieras seguir')).to_be_visible()
    oPage.wait_for_timeout(500)
    oBox = oPage.locator('.follow canvas').bounding_box()
    fScale = min(oBox['width'] / 480, oBox['height'] / 270)
    oPage.mouse.click(oBox['x'] + oBox['width'] / 2 + (0.27 - 0.5) * 480 * fScale, oBox['y'] + oBox['height'] / 2 + 0.07 * 270 * fScale)
    expect(oPage.get_by_text('Si falta algo')).to_be_visible()
    shoot('point')
    oPage.get_by_role('button', name='Seguir', exact=True).click()
    expect(oPage.get_by_role('heading', name='Lo que se sigue')).to_be_visible()
    oPage.wait_for_timeout(800)
    shoot('alone')
    oPage.get_by_role('button', name='Listo').click()
    for oWas, oIs in zip(oBefore, made()):
        assert max(oIs['corner']) < 12 < max(oWas['corner']), (oWas, oIs)
        assert abs(oIs['share'] / oWas['share'] - 1) < 0.06 and abs(oIs['x'] - oWas['x']) < 0.006, (oWas, oIs)
    print('It is left alone, and it is where it was')

    act('Seguir')
    oPage.get_by_role('button', name='Quitar el fondo').click()
    oPage.wait_for_timeout(500)
    shoot('near')
    oPage.get_by_role('button', name='Listo').click()
    oAfter = made()
    assert all(oIs['share'] > oWas['share'] * 2 and max(oIs['corner']) > 12 for oWas, oIs in zip(oBefore, oAfter)), (oBefore, oAfter)
    fWent, fGoes = (max(o['x'] for o in aOne) - min(o['x'] for o in aOne) for aOne in (oBefore, oAfter))
    assert abs(sum(o['x'] for o in oAfter) / 4 - 0.5) < 0.15, oAfter
    print(f'The camera goes after it: it went {fWent:.2f} of the frame and now it goes {fGoes:.2f}, {oAfter[0]["share"] / oBefore[0]["share"]:.1f} times as large')
    assert not [oFrame for oFrame in oPage.frames if oFrame != oPage.main_frame], 'The room is still open'
    assert not aWrong, aWrong
    assert not aAsked, aAsked
    oContext.close()
    oFolder.cleanup()
print('OK')
