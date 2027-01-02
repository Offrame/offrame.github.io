"""A film from beginning to end: it is put together with the finger, played, heard, exported and opened again. What comes out is
read with the same library that the app has, in the page of development.

    npm run build && npx vite preview --port 4175 &
    npx vite --port 4176 &
    python3 scripts/film.py [folder for screenshots]
"""
import base64
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
HERE = Path(__file__).parent
# One gets lighter as it goes, so that its grey says which instant it is, and its tone goes up half way. 4 s. The other is green, stands up, 3 s
COUNT, GREEN = str(HERE / 'media/cuenta.mp4'), str(HERE / 'media/verde.mp4')
# A white post in the middle of a landscape, seen by a camera that trembles seven points to each side. 2 s
SHAKY = str(HERE / 'media/temblor.mp4')
PHOTO = str(HERE.parent / 'src/assets/menu/alba.webp')
MIDDLE = [[0.5, 0.5]]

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
  // How high and how loud the sound is in each half second
  const oTrack = oFacts.sound ? await Track.open(oFile, oFacts.seconds) : null
  const aHalves = []
  if (oTrack) for await (const { buffer, at } of oTrack.stretch(0, oFacts.seconds)) {
    const aSound = buffer.getChannelData(0)
    for (let i = 1; i < aSound.length; i++) {
      const iHalf = Math.floor((at + i / buffer.sampleRate) * 2)
      const oHalf = aHalves[iHalf] ??= { crossings: 0, samples: 0, power: 0, rate: buffer.sampleRate }
      oHalf.samples++
      oHalf.power += aSound[i] ** 2
      if (aSound[i - 1] < 0 && aSound[i] >= 0) oHalf.crossings++
    }
  }
  oTrack?.close()
  return { ...oFacts, frames: aFrames, sound: aHalves.map((oHalf) => ({ tone: Math.round(oHalf.crossings / (oHalf.samples / oHalf.rate)), loud: Number(Math.sqrt(oHalf.power / oHalf.samples).toFixed(3)) })) }
}'''


def second(aColour) -> float:
    """Which second of the first video has that grey."""
    assert max(aColour) - min(aColour) < 8, f'It is not grey: {aColour}'
    return (aColour[1] / 1.1644 - 24) / 40


def is_green(aColour) -> bool:
    return aColour[1] > 120 and aColour[0] < 70 and aColour[2] < 100


expect.set_options(timeout=60_000)
with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 874}, device_scale_factor=1, has_touch=True, accept_downloads=True)
    oContext.set_default_timeout(120_000)
    oPage = oContext.new_page()
    oReader = oContext.new_page()
    oReader.goto('http://localhost:4176/')
    oPage.bring_to_front()
    aWrong, aAsked = [], []
    oPage.on('pageerror', lambda e: aWrong.append(str(e)))
    oContext.on('request', lambda o: aAsked.append(o.url) if not o.url.startswith(('http://localhost:', 'data:', 'blob:')) else None)

    def shoot(sName):
        if SHOTS:
            oPage.screenshot(path=SHOTS / f'film-{sName}.png')

    def tool(sName):
        oPage.get_by_role('navigation', name='Herramientas').get_by_role('button', name=sName, exact=True).click()
        oPage.wait_for_timeout(250)

    def act(sName):
        oPage.locator('.acts').get_by_role('button', name=sName, exact=True).click()
        oPage.wait_for_timeout(350)

    def seek(fTime):
        oPage.get_by_label('Momento del vídeo').first.fill(str(fTime))
        oPage.wait_for_timeout(450)

    def now() -> float:
        return float(oPage.get_by_label('Momento del vídeo').first.input_value())

    def things() -> list:
        """What there is in the line of time, with its seconds."""
        return [(oOne.inner_text().split(',')[0], float(oOne.inner_text().rsplit(', ', 1)[1].split(' ')[0].replace(',', '.'))) for oOne in oPage.locator('.time li button').all()]

    def take(sName):
        oPage.locator('.time li button').filter(has_text=sName).first.evaluate('(o) => o.click()')
        oPage.wait_for_timeout(450)

    def place(fFromMiddle, fDown=100):
        oBox = oPage.locator('.time').bounding_box()
        return oBox['x'] + oBox['width'] / 2 + fFromMiddle, oBox['y'] + fDown

    def drag(oFrom, fBy, fHold=0, iSteps=10):
        oPage.mouse.move(*oFrom)
        oPage.mouse.down()
        oPage.wait_for_timeout(fHold)
        for i in range(iSteps):
            oPage.mouse.move(oFrom[0] + fBy * (i + 1) / iSteps, oFrom[1])
            oPage.wait_for_timeout(20)
        oPage.wait_for_timeout(150)
        oPage.mouse.up()
        oPage.wait_for_timeout(500)

    def made(aTimes, aSpots=MIDDLE, sSize='720p'):
        """Creates the video, and reads what it has at some instants."""
        oPage.get_by_role('button', name='Exportar', exact=True).click()
        oPage.get_by_role('radio', name=sSize).click()
        oPage.get_by_role('button', name='Crear el vídeo').click()
        oSave = oPage.get_by_role('button', name='Guardar MP4')
        expect(oSave).to_be_visible(timeout=300_000)
        with oPage.expect_download() as oDown:
            oSave.click()
        aFile = Path(oDown.value.path()).read_bytes()
        oPage.wait_for_timeout(400)
        return oReader.evaluate(READ, [base64.b64encode(aFile).decode(), aTimes, aSpots])

    oPage.goto(PAGE)
    oPage.get_by_label('Vídeo: elegir vídeos y fotos').set_input_files([COUNT, GREEN])
    expect(oPage.get_by_role('region', name='Montaje')).to_be_visible()
    oPage.wait_for_timeout(1500)
    assert things() == [('Vídeo', 4), ('Vídeo 2', 3)], things()

    # It runs, and stops where it was
    oPage.get_by_role('button', name='Reproducir').click()
    oPage.wait_for_timeout(1800)
    oPage.get_by_role('button', name='Pausa').click()
    fNow = now()
    assert 0.5 < fNow < 2.5, fNow
    drag(place(60), -56)
    assert abs(now() - fNow - 1) < 0.15, (fNow, now())
    print('It runs, and the finger moves it')

    # Cut, pulled, copied, taken to another place and taken away
    seek(1)
    act('Separar')
    assert things() == [('Vídeo', 1), ('Vídeo 3', 3), ('Vídeo 2', 3)], things()
    drag(place(3 * 56 - 6), -56)
    assert things()[1] == ('Vídeo 3', 2), things()
    seek(1)
    drag(place(6), 28)
    assert things()[1] == ('Vídeo 3', 1.5), things()
    # 1.5 to 3 of the first one, and then the green one is taken to the beginning
    seek(3)
    assert things()[2] == ('Vídeo 2', 3)
    drag(place(20), -260, 450)
    assert [sName for sName, _ in things()] == ['Vídeo 2', 'Vídeo', 'Vídeo 3'], things()
    shoot('order')
    take('Vídeo 2')
    act('Eliminar')
    assert things() == [('Vídeo', 1), ('Vídeo 3', 1.5)], things()
    oPage.get_by_role('button', name='Deshacer').click()
    oPage.get_by_role('button', name='Deshacer').click()
    oPage.wait_for_timeout(300)
    assert [sName for sName, _ in things()] == ['Vídeo', 'Vídeo 3', 'Vídeo 2'], things()
    print('It is cut, pulled and put in another order')

    # A change, a photo of an instant, something on top that moves, and a sound
    seek(2.4)
    oPage.get_by_role('button', name='Cambio entre las dos piezas').last.click()
    oPage.get_by_role('radio', name='Fundido').click()
    oPage.wait_for_timeout(500)
    shoot('join')
    oPage.get_by_role('button', name='Listo').click()
    seek(0.5)
    act('Capturar')
    oPage.wait_for_timeout(800)
    assert things() == [('Vídeo', 0.5), ('Foto', 5), ('Vídeo 4', 0.5), ('Vídeo 3', 1.5), ('Vídeo 2', 3)], things()
    # It is pulled until it lasts one second
    seek(5.3)
    drag(place(0.2 * 56 - 6), -4 * 56, iSteps=24)
    assert things()[1] == ('Foto', 1), things()
    oOut = made([0.25, 1, 1.75, 2.5, 3.2, 4.5])
    aSeconds = [second(aFrame[0]) for aFrame in oOut['frames'][:4]]
    assert all(abs(fIs - fMust) < 0.08 for fIs, fMust in zip(aSeconds, [0.25, 0.5, 0.75, 2])), aSeconds
    # Half way through the change there is some of each
    aMixed = oOut['frames'][4][0]
    assert not is_green(aMixed) and aMixed[1] - aMixed[0] > 20 and is_green(oOut['frames'][5][0]), oOut['frames']
    assert abs(oOut['seconds'] - 5.9) < 0.15 and (oOut['w'], oOut['h'], oOut['rate']) == (1280, 720, 30), oOut
    aTones = [oHalf['tone'] for oHalf in oOut['sound']]
    assert oOut['sound'][1]['loud'] < 0.02 and abs(aTones[0] - 440) < 25 and abs(aTones[8] - 660) < 25, oOut['sound']
    print('What comes out is what was put together:', [round(f, 2) for f in aSeconds], aTones)
    shoot('whole')

    # Faster, without changing its tone, and backwards
    for sName in ['Vídeo 2', 'Foto', 'Vídeo 4', 'Vídeo 3']:
        take(sName)
        act('Eliminar')
    seek(0.2)
    drag(place(0.3 * 56 - 6), 5 * 56, iSteps=24)
    assert things() == [('Vídeo', 4)], things()
    act('Velocidad')
    oPage.get_by_role('radio', name='2×').click()
    oPage.get_by_role('button', name='Listo').click()
    assert things() == [('Vídeo', 2)], things()
    act('Al revés')
    expect(oPage.locator('.acts').get_by_role('button', name='Del derecho')).to_be_visible(timeout=120_000)
    oOut = made([0.25, 1, 1.75])
    aSeconds = [second(aFrame[0]) for aFrame in oOut['frames']]
    assert all(abs(fIs - fMust) < 0.12 for fIs, fMust in zip(aSeconds, [3.5, 2, 0.5])), aSeconds
    aTones = [oHalf['tone'] for oHalf in oOut['sound']]
    assert abs(aTones[0] - 880) < 30 and abs(aTones[2] - 440) < 30, aTones
    act('Del derecho')
    print('Twice as fast and backwards, with the same tone:', [round(f, 2) for f in aSeconds], aTones)

    # Another shape, with itself behind; a video on top that moves by itself; a text; a sound that comes little by little
    tool('Formato')
    oPage.get_by_role('radio', name='1 por 1').click()
    oPage.get_by_role('tab', name='Fondo').click()
    oPage.get_by_role('radio', name='Desenfocado').click()
    oPage.wait_for_timeout(400)
    shoot('page')
    tool('Montaje')
    seek(0)
    oPage.locator('.acts').get_by_label('Superponer').set_input_files(GREEN)
    expect(oPage.locator('.time li')).to_have_count(2)
    oPage.wait_for_timeout(900)
    oPage.get_by_role('button', name='Poner un punto de animación').click()
    seek(1.9)
    oStage = oPage.locator('.stage').bounding_box()
    oMiddle = (oStage['x'] + oStage['width'] / 2, oStage['y'] + oStage['height'] / 2)
    drag(oMiddle, 150)
    shoot('over')
    tool('Sonido')
    seek(1)
    oPage.get_by_label('Añadir el sonido de un vídeo').set_input_files(GREEN)
    expect(oPage.get_by_role('button', name='verde')).to_be_visible()
    oPage.get_by_label('Volumen de todos los vídeos').fill('0')
    shoot('sound')
    oOut = made([0.05, 1.9], [[0.5, 0.5], [0.84, 0.5], [0.1, 0.05]])
    assert is_green(oOut['frames'][0][0]) and not is_green(oOut['frames'][0][1]), oOut['frames']
    assert is_green(oOut['frames'][1][1]) and not is_green(oOut['frames'][1][0]), oOut['frames']
    # Above and below there is the same video, out of focus, and not black
    assert abs(second(oOut['frames'][1][2]) - 3.8) < 0.3, oOut['frames']
    assert oOut['w'] == oOut['h'] == 720, oOut
    aSound = oOut['sound']
    assert aSound[0]['loud'] < 0.02 and abs(aSound[3]['tone'] - 660) < 40, aSound
    print('On top, moving by itself, on a square page and with another sound')

    # Closed and opened again, it is the same
    aWas = things() if oPage.locator('.time li').count() else None
    tool('Montaje')
    aWas = things()
    oPage.get_by_role('button', name='Guardar y volver al menú').click()
    oPage.get_by_role('button', name='Proyectos').click()
    oPage.get_by_role('button', name='Vídeo del').first.click()
    expect(oPage.get_by_role('region', name='Montaje')).to_be_visible()
    oPage.wait_for_timeout(1200)
    assert things() == aWas, (things(), aWas)
    shoot('again')
    oPage.get_by_role('button', name='Guardar y volver al menú').click()

    # A camera that trembles is made steady, and it is made better
    oPage.get_by_label('Vídeo: elegir vídeos y fotos').set_input_files(SHAKY)
    expect(oPage.get_by_role('region', name='Montaje')).to_be_visible()
    oPage.wait_for_timeout(1000)
    aTimes = [i / 30 + 0.01 for i in range(4, 56)]
    aRow = [[0.4 + i * 0.002, 0.5] for i in range(101)]

    def trembles(oMade) -> float:
        """How many points the post goes from one frame to the next, as a mean."""
        aAt = []
        for aFrame in oMade['frames']:
            aWhite = [aRow[i][0] for i, aColour in enumerate(aFrame) if min(aColour) > 190]
            assert aWhite, 'The post is not where it should be'
            aAt.append(sum(aWhite) / len(aWhite) * 320)
        return sum(abs(fIs - fWas) for fWas, fIs in zip(aAt, aAt[1:])) / (len(aAt) - 1)

    fBefore = trembles(made(aTimes, aRow))
    act('Estabilizar')
    expect(oPage.get_by_role('heading', name='Estabilizar')).to_be_visible()
    shoot('steady')
    oPage.get_by_role('button', name='Listo').click()
    act('Mejorar')
    expect(oPage.get_by_role('heading', name='Mejorar')).to_be_visible()
    shoot('better')
    oPage.get_by_role('button', name='Listo').click()
    fAfter = trembles(made(aTimes, aRow))
    assert fBefore > 4 and fAfter < 0.5, (fBefore, fAfter)
    print(f'It trembled {fBefore:.1f} points from one frame to the next, and now {fAfter:.2f}')
    assert not aWrong, aWrong
    assert not aAsked, aAsked
    print('It is kept as it was. Nothing has gone out')
    oBrowser.close()
