"""The drawing engine against what the browser itself paints.

    npx vite --port 4176 &
    python3 scripts/engine.py
"""
from playwright.sync_api import sync_playwright

ENGINE = """async () => {
  const { exportPhoto, composePhoto } = await import('/src/engine/export-photo.ts')
  const { Renderer } = await import('/src/engine/renderer.ts')
  const { BLENDS, PLAIN, WHOLE } = await import('/src/engine/recipe.ts')
  const { mix, toneOf } = await import('/src/engine/tone.ts')
  const { FILTERS } = await import('/src/engine/filters.ts')
  const { maskSheet } = await import('/src/engine/mask.ts')
  const W = 2600, H = 2300
  // Noise shows any seam, shift or resampling between pieces
  const noise = (iSeed, alpha = () => 255) => {
    const oCanvas = new OffscreenCanvas(W, H), oPen = oCanvas.getContext('2d'), oData = oPen.createImageData(W, H)
    let n = iSeed
    for (let i = 0; i < oData.data.length; i += 4) {
      n = (n * 1103515245 + 12345) & 0x7fffffff
      oData.data[i] = n & 255; oData.data[i + 1] = (n >> 8) & 255; oData.data[i + 2] = (n >> 16) & 255
      oData.data[i + 3] = alpha((i / 4) % W, Math.floor(i / 4 / W))
    }
    oPen.putImageData(oData, 0, 0)
    return oCanvas
  }
  // Soft colours, to compare what is turned: two ways of reading between pixels agree on them
  const clouds = (iHue) => {
    const oCanvas = new OffscreenCanvas(1400, 1000), oPen = oCanvas.getContext('2d')
    for (const [x, y, s] of [[0, 0, 'hsl(' + iHue + ' 80% 60%)'], [1400, 200, 'hsl(' + (iHue + 120) + ' 70% 45%)'], [600, 1000, 'hsl(' + (iHue + 240) + ' 75% 55%)']]) {
      const oFade = oPen.createRadialGradient(x, y, 0, x, y, 1300); oFade.addColorStop(0, s); oFade.addColorStop(1, 'transparent'); oPen.fillStyle = oFade; oPen.fillRect(0, 0, 1400, 1000)
    }
    oPen.globalCompositeOperation = 'destination-over'; oPen.fillStyle = '#556'; oPen.fillRect(0, 0, 1400, 1000)
    return oCanvas
  }
  const oBack = noise(7), oFront = noise(99, (x, y) => (x < W / 2 ? 0 : y < H / 2 ? 255 : 120)), oThin = noise(31, (x) => (x < 900 ? 0 : x < 1800 ? 90 : 255))
  const pixels = (oCanvas) => oCanvas.getContext('2d').getImageData(0, 0, W, H).data
  const read = async (oBlob) => { const oPic = await createImageBitmap(oBlob), oPen = new OffscreenCanvas(W, H).getContext('2d'); oPen.drawImage(oPic, 0, 0); return oPen.getImageData(0, 0, W, H).data }
  // Compared as they are seen: what is almost see-through counts little
  const worst = (a, b) => { let iMax = 0; for (let i = 0; i < a.length; i += 4) { iMax = Math.max(iMax, Math.abs(a[i + 3] - b[i + 3])); for (let c = 0; c < 3; c++) iMax = Math.max(iMax, Math.abs(a[i + c] * a[i + 3] - b[i + c] * b[i + 3]) / 255) } return Math.round(iMax) }
  // Dividing by almost nothing turns one unit of rounding into many: these two are judged as a whole
  const DIVIDE = ['color-dodge', 'color-burn']
  const mean = (a, b) => { let fSum = 0; for (let i = 0; i < a.length; i++) fSum += Math.abs(a[i] - b[i]); return Number((fSum / a.length).toFixed(3)) }
  const oRenderer = new Renderer(), oOut = { w: W, h: H, type: 'image/png' }, mResult = {}
  const layer = (oCanvas, oLook = {}) => ({ open: () => createImageBitmap(oCanvas), look: { box: WHOLE, opacity: 1, blend: 'normal', tone: toneOf(PLAIN), ...oLook } })
  const make = async (...aLayers) => read(await exportPhoto(oRenderer, aLayers, oOut))
  mResult.same = worst(await make(layer(oBack)), pixels(oBack))
  mResult.transparent = worst(await make(layer(oThin)), pixels(oThin))
  for (const [sName, oUnder] of [['', oBack], [' on glass', oThin]])
    for (const sBlend of BLENDS) {
      const oRef = new OffscreenCanvas(W, H).getContext('2d')
      oRef.drawImage(oUnder, 0, 0); oRef.globalAlpha = 0.7; oRef.globalCompositeOperation = sBlend === 'normal' ? 'source-over' : sBlend; oRef.drawImage(oFront, 0, 0)
      mResult[sBlend + sName] = (DIVIDE.includes(sBlend) ? mean : worst)(await make(layer(oUnder), layer(oFront, { blend: sBlend, opacity: 0.7 })), oRef.getImageData(0, 0, W, H).data)
    }
  // Turned, turned over and crossing the seams between pieces
  const oBase = new OffscreenCanvas(W, H); oBase.getContext('2d').fillStyle = '#808890'; oBase.getContext('2d').fillRect(0, 0, W, H)
  for (const [sName, fTurn, bFlip, fWide] of [['turned', 0.6, false, 1700], ['turned and flipped', -2.2, true, 1500], ['enlarged', 0.2, false, 4200], ['shrunk', 1.1, false, 420]]) {
    const oPicture = clouds(30), fHigh = (fWide * 1000) / 1400, oRef = new OffscreenCanvas(W, H).getContext('2d')
    oRef.drawImage(oBase, 0, 0); oRef.imageSmoothingQuality = 'high'; oRef.translate(1900, 1100); oRef.rotate(fTurn); oRef.scale(bFlip ? -1 : 1, 1); oRef.drawImage(oPicture, -fWide / 2, -fHigh / 2, fWide, fHigh)
    const aMade = await make(layer(oBase), layer(oPicture, { box: { x: (1900 - fWide / 2) / W, y: (1100 - fHigh / 2) / H, w: fWide / W, h: fHigh / H }, turn: fTurn, flipX: bFlip }))
    const aRef = oRef.getImageData(0, 0, W, H).data
    mResult[sName] = mean(aMade, aRef)
    // Seams would show as a line of big differences away from the edge of the layer
    let iOff = 0; for (let i = 0; i < aRef.length; i += 4) if (Math.abs(aMade[i] - aRef[i]) > 12) iOff++
    mResult[sName + ', pixels off'] = iOff
  }
  // A mask that hides the left half hides exactly that, and an inverted one the other half
  const oMask = { from: 'all', strokes: [{ points: [0.25, -0.5, 0.25, 1.5], size: 0.5, soft: 0, shows: false }], inverse: false }
  const masked = async (bInverse) => make({ ...layer(oBack), mask: { paint: (i) => maskSheet(oMask, W / H, i), inverse: bInverse } })
  const at = (a, x, y) => a[(y * W + x) * 4 + 3]
  const aLeft = await masked(false), aRight = await masked(true)
  mResult.mask = [at(aLeft, 400, 1200), at(aLeft, 2200, 1200), at(aRight, 400, 1200), at(aRight, 2200, 1200)].join()
  // An adjustment changes what is under it and nothing where there is nothing
  const aTuned = await make(layer(oThin), { look: { box: WHOLE, opacity: 1, blend: 'normal', tone: toneOf({ ...PLAIN, saturation: -100 }) } })
  let bGrey = true; for (let i = 0; i < aTuned.length; i += 40) if (aTuned[i + 3] === 255 && Math.abs(aTuned[i] - aTuned[i + 2]) > 1) bGrey = false
  mResult.adjustment = bGrey && at(aTuned, 100, 100) === 0
  // The controls that look around give the same with few pieces as with many: no seam can be seen
  const oWide = new OffscreenCanvas(1400, 1000); oWide.getContext('2d').drawImage(clouds(200), 0, 0); const oPen = oWide.getContext('2d'); oPen.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { oPen.fillStyle = i % 2 ? '#111' : '#eee'; oPen.fillRect((i * 97) % 1380, (i * 61) % 980, 14, 30) }
  const oStrong = toneOf({ ...PLAIN, sharpen: 90, clarity: 60, split: 100, shadow: 50, highlights: -40, glow: 30, vignette: 30 })
  const look = (oTone) => ({ box: WHOLE, opacity: 1, blend: 'normal', tone: oTone })
  const sized = async (aLayers, iSide) => { const oPage = await composePhoto(oRenderer, aLayers, { w: 1400, h: 1000 }, '#fff', undefined, undefined, iSide); return oPage.getContext('2d').getImageData(0, 0, 1400, 1000).data }
  for (const [sName, aLayers] of [['seams in a photo', [{ open: () => createImageBitmap(oWide), look: look(oStrong) }]], ['seams in an adjustment', [{ open: () => createImageBitmap(oWide), look: look(toneOf(PLAIN)) }, { look: look(oStrong) }]]]) {
    const aFew = await sized(aLayers, 2048), aMany = await sized(aLayers, 260)
    let iMost = 0; for (let i = 0; i < aFew.length; i++) iMost = Math.max(iMost, Math.abs(aFew[i] - aMany[i]))
    mResult[sName] = iMost
  }
  // An adjustment over a photo does what the same adjustment in the photo does
  const aIn = await sized([{ open: () => createImageBitmap(oWide), look: look(oStrong) }], 2048), aOver = await sized([{ open: () => createImageBitmap(oWide), look: look(toneOf(PLAIN)) }, { look: look(oStrong) }], 2048)
  mResult['adjustment over or inside, turned'] = mean(aIn, aOver)
  // No filter leaves anything that is not a colour, nor paints everything of one
  const oTry = new Renderer(new OffscreenCanvas(64, 64)), oSmall = new OffscreenCanvas(64, 64); oSmall.getContext('2d').drawImage(oWide, 0, 0, 64, 64)
  const oTexture = oTry.upload(oSmall); const aFlat = []
  for (const { filters } of FILTERS) for (const { name, tone } of filters) {
    oTry.draw([{ texture: oTexture, look: look(mix([tone, 1])) }]); const oRead = new OffscreenCanvas(64, 64).getContext('2d'); oRead.drawImage(oTry.canvas, 0, 0)
    const aLight = Array.from(oRead.getImageData(0, 0, 64, 64).data).filter((_, i) => i % 4 === 1); if (Math.max(...aLight) - Math.min(...aLight) < 90) aFlat.push(name)
  }
  mResult.flat = aFlat.join()
  oTry.dispose()
  oRenderer.dispose()
  return mResult
}"""

# A stroke that grows piece by piece, on the screen or among the layers, against the same one painted at once
STROKES = """async () => {
  const { LiveSheet, Patches } = await import('/src/editor/live.ts')
  const { boundsOf, grownIn, BRUSHES, SHAPES } = await import('/src/ink/ink.ts')
  const { paintMark } = await import('/src/ink/paint.ts')
  const W = 700, H = 900, aOff = [], frame = () => new Promise(requestAnimationFrame)
  let iSeed = 5; const next = () => (iSeed = (iSeed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  for (const [sInto, aInto] of [['straight', [500, 0, 0, 500, 60, 40]], ['turned', [300, 170, -170, 300, 210, 30]]])
    for (const bOver of [true, false])
      for (const oKind of [...BRUSHES, ...SHAPES]) {
        const bLine = BRUSHES.includes(oKind), oOver = document.createElement('canvas'), oChip = document.createElement('canvas'), oOn = oChip.getContext('2d')
        oChip.width = W; oChip.height = H
        // A chip that only remembers the pieces that it is given
        const oRenderer = { clean: () => (oOn.clearRect(0, 0, W, H), oOn), patch: (_, oFrom, { x, y, w, h }) => (oOn.clearRect(x, y, w, h), oOn.drawImage(oFrom, 0, 0, w, h, x, y, w, h)), forget: () => {} }
        const oLive = new LiveSheet(oOver, oRenderer, new Patches(oRenderer, false), false, () => ({ w: W, h: H, dots: 1, page: { x: 0, y: 0, w: W, h: H } }), () => {})
        const oLook = { colour: '#e0457b', opacity: 60, size: 0.05 }
        let oMark = bLine ? { kind: 'line', brush: oKind.id, points: [0.2, 0.2], ...(oKind.id === 'brush' && { press: [0.5] }), ...oLook } : { kind: 'shape', shape: oKind.id, ax: 0.3, ay: 0.3, bx: 0.3, by: 0.3, filled: false, ...oLook }
        for (let iMove = 0; iMove < 45; iMove++) {
          if (bLine) for (let i = 0; i <= next() * 4; i++) { oMark.points.push(Number((0.5 + Math.sin(iMove * 0.31 + i * 0.07) * 0.4).toFixed(5)), Number((0.5 + Math.cos(iMove * 0.23 + i * 0.05) * 0.45).toFixed(5))); oMark.press?.push(next()) }
          else oMark = { ...oMark, bx: 0.3 + Math.sin(iMove * 0.2) * 0.5, by: 0.35 + iMove * 0.012 }
          const oNow = oMark
          oLive.show({ opacity: 1, blend: 'normal', into: aInto, points: () => (bLine ? oNow.points.length / 2 : 0), changed: (iShown) => (bLine ? grownIn(oNow, iShown) : boundsOf([oNow])), paint: (oPen, base, oNear) => paintMark(oPen, oNow, base, false, oNear) }, bOver)
          await frame()
        }
        const oWhole = document.createElement('canvas'); oWhole.width = W; oWhole.height = H
        paintMark(oWhole.getContext('2d'), oMark, (oPen) => oPen.setTransform(...aInto), false)
        const a = (bOver ? oOver : oChip).getContext('2d').getImageData(0, 0, W, H).data, b = oWhole.getContext('2d').getImageData(0, 0, W, H).data
        // The smoothing of an edge depends on how much of the line is painted: what matters is that nothing is missing or left behind
        let iMost = 0, iOff = 0; for (let i = 3; i < a.length; i += 4) { const iFar = Math.abs(a[i] - b[i]); iMost = Math.max(iMost, iFar); if (iFar > 12) iOff++ }
        if (iMost > 70 || iOff > 600) aOff.push([oKind.id, sInto, bOver ? 'over' : 'among', iMost, iOff].join(' '))
      }
  return aOff
}"""

with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oPage = oBrowser.new_page()
    oPage.goto('http://localhost:4176/')
    mFound = oPage.evaluate(ENGINE)
    for sName, oValue in mFound.items():
        print(f'{sName}: {oValue}')
    assert mFound.pop('mask') == '0,255,255,0'
    assert mFound.pop('adjustment') is True
    assert mFound.pop('flat') == ''
    for sName, fValue in mFound.items():
        assert fValue <= (20 if sName.endswith('pixels off') else 0.5 if 'turned' in sName or 'color-' in sName or sName in ('enlarged', 'shrunk') else 8 if sName.startswith('seams') else 3), (sName, fValue)
    aOff = oPage.evaluate(STROKES)
    print('strokes that change when they end:', aOff)
    assert not aOff
    oBrowser.close()
print('OK')
