"""A collage with videos: it is played, heard, exported and opened again. The files that come out are read with the same
library that the app has, in the page of development.

    npm run build && npx vite preview --port 4175 &
    npx vite --port 4176 &
    python3 scripts/movie.py [folder for screenshots]
"""
import base64
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
HERE = Path(__file__).parent
# One lies down and says in its data how to stand it up: blue above, red below, 0.6 s. The other gets lighter as it goes, 1.2 s
CLIPS = [HERE / 'media/tumbado.mp4', HERE / 'media/gris.mp4']
SPOTS = [[0.7, 0.2], [0.7, 0.8], [0.15, 0.25]]
PHOTO = HERE.parent / 'src/assets/menu/alba.webp'

READ = '''async ([sFile, aTimes, aSpots]) => {
  const { readClip, MovingClip, Track } = await import('/src/movie/clips.ts')
  const oFile = new Blob([Uint8Array.from(atob(sFile), (sOne) => sOne.charCodeAt(0))])
  const oFacts = await readClip(oFile)
  const oClip = await MovingClip.open(oFile, oFacts.seconds)
  const aFrames = []
  const oPen = new OffscreenCanvas(oFacts.w, oFacts.h).getContext('2d')
  for await (const oFrame of oClip.frames(aTimes)) {
    oFrame.draw(oPen, 0, 0, oFacts.w, oFacts.h)
    oFrame.close()
    aFrames.push(aSpots.map(([x, y]) => [...oPen.getImageData(x * oFacts.w, y * oFacts.h, 1, 1).data].slice(0, 3)))
  }
  oClip.close()
  // How high the sound is, by how many times it goes through the middle
  const oTrack = oFacts.sound ? await Track.open(oFile, oFacts.seconds) : null
  let iCrossings = 0, iSamples = 0, iRate = 1, fWas = 0
  if (oTrack) for await (const { buffer } of oTrack.play(0, oFacts.seconds)) {
    iRate = buffer.sampleRate
    for (const fNow of buffer.getChannelData(0)) { iSamples++; if (fWas < 0 && fNow >= 0) iCrossings++; fWas = fNow }
  }
  oTrack?.close()
  return { ...oFacts, frames: aFrames, tone: Math.round(iCrossings / (iSamples / iRate || 1)) }
}'''


def near(aOne, aOther, iRoom=14) -> bool:
    return all(abs(iOne - iOther) <= iRoom for iOne, iOther in zip(aOne, aOther))


expect.set_options(timeout=60_000)
with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 874}, device_scale_factor=1, has_touch=True, accept_downloads=True)
    oContext.set_default_timeout(120_000)
    oPage = oContext.new_page()
    oReader = oContext.new_page()
    oReader.goto('http://localhost:4176/')
    oPage.bring_to_front()
    aErrors = []
    oPage.on('console', lambda oMessage: aErrors.append(oMessage.text) if oMessage.type == 'error' else None)
    oPage.on('pageerror', lambda oError: aErrors.append(str(oError)))

    def shot(sName):
        if SHOTS:
            oPage.wait_for_timeout(400)
            oPage.screenshot(path=SHOTS / f'{sName}.png')

    def make(aTimes, aSpots):
        oPage.get_by_role('button', name='Exportar', exact=True).click()
        oPage.get_by_role('radio', name='720p').click()
        oPage.get_by_role('button', name='Crear el vídeo').click()
        expect(oPage.get_by_role('button', name='Guardar MP4')).to_be_visible(timeout=240_000)
        with oPage.expect_download() as oDownload:
            oPage.get_by_role('button', name='Guardar MP4').click()
        sPath = Path(tempfile.mkdtemp()) / 'out.mp4'
        oDownload.value.save_as(sPath)
        return oReader.evaluate(READ, [base64.b64encode(sPath.read_bytes()).decode(), aTimes, aSpots])

    # ---- Two videos and a photo --------------------------------------------------------------------
    oPage.goto(PAGE)
    oPage.get_by_label('Collage: elegir fotos y vídeos').set_input_files([*CLIPS, PHOTO])
    oPage.wait_for_selector('.stage canvas[role=img]')
    # The one that lies down takes up the right, from top to bottom, and the other the corner above on the left
    oPage.get_by_role('radio', name='Plantilla 2 de 3').click()
    oPage.wait_for_timeout(1000)
    shot('1-collage')

    oPage.get_by_role('button', name='Ver el collage en movimiento').click()
    oPage.get_by_role('button', name='Pausa').click()
    oSlider = oPage.get_by_role('slider', name='Momento del vídeo')
    expect(oSlider).to_have_attribute('max', '1.2')
    for sAt in ('0.3', '0.9', '0.5'):
        oSlider.fill(sAt)
    shot('2-reproductor')
    oPage.get_by_role('button', name='Volver a editar').click()

    sWhere = oPage.evaluate('''() => [...document.querySelectorAll('.long')].map((o) => o.textContent.trim()).join()''')
    assert sWhere == '0:01,0:01', sWhere

    oMade = make([0, 0.5, 0.7, 1.1], SPOTS)
    print('made', oMade)
    assert (oMade['w'], oMade['h']) == (720, 900) and abs(oMade['seconds'] - 1.2) < 0.05, oMade
    for i, fTime in enumerate([0, 0.5, 0.7, 1.1]):
        aUp, aDown, aGrey = oMade['frames'][i]
        # It stands up as it was recorded, also when it begins again
        assert near(aUp, (0, 0, 255), 40) and near(aDown, (255, 0, 0), 40), (fTime, aUp, aDown)
        fGrey = 5 * round(fTime * 30) * 255 / 219
        assert near(aGrey, [fGrey] * 3), f'At {fTime} s it should be {fGrey:.0f}: {aGrey}'
    assert abs(oMade['tone'] - 440) < 12, oMade['tone']

    # ---- What is heard -----------------------------------------------------------------------------
    oPage.get_by_role('tab', name='Sonido').click()
    oPage.get_by_role('radio', name='Vídeo 2').click()
    assert abs(make([0], [[0.5, 0.5]])['tone'] - 880) < 20
    oPage.get_by_role('radio', name='Nada').click()
    assert not make([0], [[0.5, 0.5]])['sound']
    oPage.get_by_label('Usar el sonido de otro vídeo').set_input_files(CLIPS[0])
    expect(oPage.get_by_text('tumbado', exact=True)).to_be_visible()
    shot('3-sonido')

    # ---- Kept sealed, and opened again -------------------------------------------------------------
    oPage.wait_for_timeout(1500)
    oPage.get_by_role('button', name='Guardar y volver al menú').click()
    oPage.reload()
    oPage.get_by_role('button', name='Proyectos').click()
    oPage.locator('li .open').first.click()
    oPage.wait_for_selector('.stage canvas[role=img]')
    oAgain = make([0.7], SPOTS)
    assert abs(oAgain['tone'] - 440) < 12 and near(oAgain['frames'][0][2], oMade['frames'][2][2]), oAgain

    # ---- A photo is still possible -----------------------------------------------------------------
    oPage.get_by_role('button', name='Exportar', exact=True).click()
    oPage.get_by_role('radio', name='JPG').click()
    expect(oPage.get_by_role('button', name='Guardar JPG')).to_be_enabled()
    assert not aErrors, aErrors
    oBrowser.close()
print('OK')
