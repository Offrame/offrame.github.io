"""Whole test page in a real browser, plus the drawing engine against what the browser itself paints.

    npm run build && npx vite preview --port 4175 &     # The page as it is published
    npx vite --port 4176 &                              # The engine, module by module
    python3 scripts/e2e.py photo.jpg clip.mp4 [folder for screenshots]
"""
import base64
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

PAGE, MODULES = 'http://localhost:4175/', 'http://localhost:4176/'
sPhoto, sClip = sys.argv[1:3]
SHOTS = Path(sys.argv[3]) if len(sys.argv) > 3 else None

ENGINE = """async () => {
  const { exportPhoto } = await import('/src/engine/export-photo.ts')
  const { Renderer } = await import('/src/engine/renderer.ts')
  const { PLAIN, WHOLE } = await import('/src/engine/recipe.ts')
  const W = 2600, H = 2300
  // Noise shows any seam, shift or resampling between pieces
  const paint = (iSeed, bHole) => {
    const oCanvas = new OffscreenCanvas(W, H), oPen = oCanvas.getContext('2d'), oData = oPen.createImageData(W, H)
    let n = iSeed
    for (let i = 0; i < oData.data.length; i += 4) {
      n = (n * 1103515245 + 12345) & 0x7fffffff
      oData.data[i] = n & 255; oData.data[i + 1] = (n >> 8) & 255; oData.data[i + 2] = (n >> 16) & 255
      oData.data[i + 3] = bHole && (i / 4) % W < W / 2 ? 0 : 255
    }
    oPen.putImageData(oData, 0, 0)
    return oCanvas
  }
  const oBack = paint(7), oFront = paint(99, true)
  const read = async (oBlob) => { const oPic = await createImageBitmap(oBlob), oPen = new OffscreenCanvas(W, H).getContext('2d'); oPen.drawImage(oPic, 0, 0); return oPen.getImageData(0, 0, W, H).data }
  const worst = (a, b) => { let iMax = 0; for (let i = 0; i < a.length; i++) if (i % 4 !== 3) iMax = Math.max(iMax, Math.abs(a[i] - b[i])); return iMax }
  const oRenderer = new Renderer(), oOut = { w: W, h: H, type: 'image/png' }, mResult = {}
  const layer = (oCanvas, sBlend = 'normal', fOpacity = 1) => ({ open: () => createImageBitmap(oCanvas), look: { box: WHOLE, opacity: fOpacity, blend: sBlend, recipe: PLAIN } })
  mResult.same = worst(await read(await exportPhoto(oRenderer, [layer(oBack)], oOut)), oBack.getContext('2d').getImageData(0, 0, W, H).data)
  for (const [sBlend, fOpacity] of [['normal', 0.5], ['multiply', 1], ['screen', 1], ['overlay', 1]]) {
    const oRef = new OffscreenCanvas(W, H).getContext('2d')
    oRef.drawImage(oBack, 0, 0); oRef.globalAlpha = fOpacity; oRef.globalCompositeOperation = sBlend === 'normal' ? 'source-over' : sBlend; oRef.drawImage(oFront, 0, 0)
    mResult[sBlend] = worst(await read(await exportPhoto(oRenderer, [layer(oBack), layer(oFront, sBlend, fOpacity)], oOut)), oRef.getImageData(0, 0, W, H).data)
  }
  oRenderer.dispose()
  return mResult
}"""

with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])

    oPage = oBrowser.new_page()
    oPage.goto(MODULES)
    mWorst = oPage.evaluate(ENGINE)
    print('Biggest difference with the browser, out of 255:', mWorst)
    assert max(mWorst.values()) <= 2, mWorst
    oPage.close()

    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2, permissions=['clipboard-read', 'clipboard-write'])
    oPage = oContext.new_page()
    aAsked, aErrors = [], []
    oContext.on('request', lambda oRequest: aAsked.append(oRequest.url))
    oPage.on('console', lambda oMessage: aErrors.append(oMessage.text) if oMessage.type == 'error' else None)
    oPage.on('pageerror', lambda oError: aErrors.append(str(oError)))
    oPage.goto(PAGE)
    expect(oPage.get_by_role('button', name='Empezar la prueba')).to_be_disabled()
    if SHOTS:
        oPage.screenshot(path=SHOTS / '1-inicio.png', full_page=True)
    oPage.locator('input[type=file]').nth(0).set_input_files(sPhoto)
    oPage.locator('input[type=file]').nth(1).set_input_files(sClip)
    oPage.get_by_role('button', name='Empezar la prueba').click()
    if SHOTS:
        oPage.locator('canvas.stage').wait_for(state='visible', timeout=600_000)
        oPage.wait_for_timeout(1500)
        oPage.screenshot(path=SHOTS / '2-collage.png', full_page=True)
    expect(oPage.get_by_role('button', name='Repetir la prueba')).to_be_enabled(timeout=900_000)
    sReport = oPage.locator('pre').inner_text()
    print(sReport)
    assert 'No ha podido' not in sReport and 'sin hacer' not in sReport, sReport

    # What comes out keeps its size and says nothing about where or with what it was taken
    aBytes = base64.b64decode(oPage.evaluate("""async () => { const o = await (await fetch(document.querySelector('figure img').src)).blob(); return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(o) }) }"""))
    oOut = Image.open(io.BytesIO(aBytes))
    assert oOut.size == Image.open(sPhoto).size, oOut.size
    assert not oOut.getexif(), dict(oOut.getexif())
    aClip = base64.b64decode(oPage.evaluate("""async () => { const o = await (await fetch(document.querySelector('figure video').src)).blob(); return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(o) }) }"""))
    Path('/tmp/media/out.mp4').write_bytes(aClip)
    assert b'+40.48' not in aClip

    oPage.get_by_role('button', name='Se ve bien').first.click()
    oPage.get_by_role('button', name='Copiar informe').click()
    assert 'Colores de la foto: se ven bien' in oPage.evaluate('navigator.clipboard.readText()')
    if SHOTS:
        oPage.screenshot(path=SHOTS / '3-final.png', full_page=True)

    # A page that iOS closes knows where it fell when it opens again
    oPage.evaluate("localStorage.setItem('offrame.lab', JSON.stringify({ results: {}, running: 'layers' }))")
    oPage.reload()
    expect(oPage.get_by_text('El navegador cerró la página en «Diez capas»')).to_be_visible()

    # Once visited, it opens with no connection at all
    oPage.evaluate('navigator.serviceWorker.ready')
    oPage.wait_for_timeout(1500)
    oContext.set_offline(True)
    oPage.reload()
    expect(oPage.get_by_role('heading', name='¿Cuánto aguanta este dispositivo?')).to_be_visible()
    oContext.set_offline(False)

    # And the security policy stops anything that tries to leave
    assert oPage.evaluate("fetch('https://example.com/').then(() => 'out', () => 'stopped')") == 'stopped'
    aOut = [sUrl for sUrl in aAsked if not sUrl.startswith(('http://localhost:4175/', 'blob:', 'data:'))]
    assert not aOut, aOut
    print('Errors in the console:', [s for s in aErrors if 'example.com' not in s])
    oBrowser.close()
print('OK')
