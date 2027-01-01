import { describe, expect, it } from 'vitest'
import { follow, intoLayer, PLAIN, seenThrough, WHOLE } from '../engine/recipe'
import { fitCamera, moveCamera, pinchPlace, snapPlace, snapTurn, toDoc, toStage, viewOf } from '../editor/view'
import { dressJpeg, only, readFacts } from './facts'
import { History } from './history'
import { addLayer, adjustLayer, changeLayer, copyOf, fitLimits, freeName, lookOf, moveLayer, newDoc, photoLayer, picturesOf, removeLayer, type PhotoLayer } from './model'
import { fileName, projectName } from './photos'

const doc = newDoc('a', 3000, 4000)
const withTwo = addLayer(doc, photoLayer('Foto 2', 'b', 1, { w: 0.5 }))

describe('layers', () => {
  it('starts with the photo as a locked floor', () => {
    expect(doc).toMatchObject({ w: 3000, h: 4000 })
    expect(doc.layers[0]).toMatchObject({ name: 'Foto', locked: true, recipe: PLAIN })
  })
  it('never changes a document that someone may still be holding', () => {
    const sBefore = JSON.stringify(withTwo)
    changeLayer(withTwo, withTwo.layers[1].id, { opacity: 10 })
    moveLayer(withTwo, withTwo.layers[1].id, 0)
    removeLayer(withTwo, withTwo.layers[1].id)
    expect(JSON.stringify(withTwo)).toBe(sBefore)
  })
  it('puts a new one above the chosen one', () => {
    const oThree = addLayer(withTwo, adjustLayer('Ajuste'), withTwo.layers[0].id)
    expect(oThree.layers.map((oLayer) => oLayer.name)).toEqual(['Foto', 'Ajuste', 'Foto 2'])
    expect(moveLayer(oThree, oThree.layers[0].id, 9).layers.map((oLayer) => oLayer.name)).toEqual(['Ajuste', 'Foto 2', 'Foto'])
  })
  it('gives names that are free', () => {
    expect(freeName(withTwo, 'Foto')).toBe('Foto 3')
    expect(copyOf({ ...withTwo.layers[1], name: 'Luna copia 2', locked: true })).toMatchObject({ name: 'Luna copia', locked: false })
  })
  it('keeps within what a phone can make', () => {
    const { w, h } = fitLimits(20000, 5000)
    expect(w).toBeLessThanOrEqual(16384)
    expect(w * h).toBeLessThanOrEqual(64e6)
    expect(w / h).toBeCloseTo(4, 2)
    expect(fitLimits(6048, 8064)).toEqual({ w: 6048, h: 8064 })
  })
})

describe('history', () => {
  it('joins a whole gesture, undoes it and survives being put away', () => {
    const oHistory = new History([{ doc, label: 'Abrir' }])
    const sId = doc.layers[0].id
    for (const iValue of [90, 80, 70]) oHistory.add(changeLayer(oHistory.now, sId, { opacity: iValue }), 'Opacidad', 'opacity')
    oHistory.settle()
    oHistory.add(changeLayer(oHistory.now, sId, { opacity: 60 }), 'Opacidad', 'opacity')
    oHistory.add(addLayer(oHistory.now, photoLayer('Foto 2', 'b', 1)), 'Añadir una foto')
    const oPacked = JSON.parse(JSON.stringify(oHistory.pack()))
    // Four versions of the floor and the new one, however many steps there are
    expect(oPacked.pool).toHaveLength(4)
    const oBack = History.unpack(oPacked)
    expect(oBack.now).toEqual(oHistory.now)
    expect(oBack.undo()).toBe('Añadir una foto')
    expect(oBack.undo()).toBe('Opacidad')
    expect(oBack.now.layers[0].opacity).toBe(70)
    expect(oBack.undo()).toBe('Opacidad')
    expect(oBack.now.layers[0].opacity).toBe(100)
    expect(oBack.undo()).toBeNull()
    expect(oBack.redo()).toBe('Opacidad')
    expect(picturesOf(oBack.docs)).toEqual(new Set(['a', 'b']))
  })
  it('forgets what was undone once something else is done', () => {
    const oHistory = new History([{ doc, label: 'Abrir' }])
    oHistory.add(withTwo, 'Uno')
    oHistory.undo()
    oHistory.add(changeLayer(doc, doc.layers[0].id, { hidden: true }), 'Otro')
    expect(oHistory.redo()).toBeNull()
    expect(oHistory.last).toBe('Otro')
  })
})

describe('geometry', () => {
  const oTurned = { ...photoLayer('x', 'x', 2), place: { x: 0.25, y: 0.75, w: 0.4, turn: Math.PI / 2, flipX: false, flipY: false } } as PhotoLayer
  it('takes the corners of a turned layer to where they are', () => {
    const oPath = intoLayer(lookOf(oTurned, 0.75), 0.75)
    expect(follow(oPath, 0.25, 0.75).x).toBeCloseTo(0.5)
    // Turned a quarter, its left side looks up. Half its width, in heights of the document, is 0.15
    const oTop = follow(oPath, 0.25, 0.75 - 0.15)
    expect(oTop.x).toBeCloseTo(0)
    expect(oTop.y).toBeCloseTo(0.5)
  })
  it('knows which piece is seen', () => {
    expect(seenThrough(intoLayer({ box: { x: 0.5, y: 0, w: 1, h: 1 } }, 1), WHOLE)).toEqual({ x: 0, y: 0, w: 0.5, h: 1 })
    expect(seenThrough(intoLayer({ box: { x: 2, y: 0, w: 1, h: 1 } }, 1), WHOLE)).toBeNull()
  })
  it('goes from the screen to the document and back', () => {
    const oStage = { w: 430, h: 580 }
    const oCamera = fitCamera(doc, oStage)
    expect(oCamera.zoom).toBeCloseTo(430 / 3000)
    const oSpot = { x: 100, y: 200 }
    const oBack = toStage(oCamera, doc, toDoc(oCamera, doc, oSpot))
    expect(oBack.x).toBeCloseTo(100)
    expect(oBack.y).toBeCloseTo(200)
    expect(viewOf(oCamera, doc, oStage)).toMatchObject({ w: 1 })
  })
  it('enlarges around the finger', () => {
    Object.assign(globalThis, { devicePixelRatio: 3 })
    const oStage = { w: 430, h: 580 }
    const oCamera = fitCamera(doc, oStage)
    const oFinger = { x: 150, y: 300 }
    const oWas = toDoc(oCamera, doc, oFinger)
    const oIs = toDoc(moveCamera(oCamera, doc, oStage, oFinger, oFinger, 2), doc, oFinger)
    expect(oIs.x).toBeCloseTo(oWas.x)
    expect(oIs.y).toBeCloseTo(oWas.y)
  })
  it('keeps under the fingers what was under them', () => {
    const oPlace = pinchPlace({ x: 0.5, y: 0.5, w: 0.5, turn: 0, flipX: false, flipY: false }, { w: 1000, h: 1000 }, 1, [{ x: 400, y: 500 }, { x: 600, y: 500 }], [{ x: 500, y: 400 }, { x: 500, y: 800 }])
    expect(oPlace).toMatchObject({ w: 1, x: 0.5, y: 0.6 })
    expect(oPlace.turn).toBeCloseTo(Math.PI / 2)
  })
  it('settles where it is almost straight or almost centred', () => {
    expect(snapTurn(0.03)).toBe(0)
    expect(snapTurn(0.3)).toBeCloseTo(0.3)
    const oLayer = withTwo.layers[1] as PhotoLayer
    expect(snapPlace(oLayer, { ...oLayer.place, x: 0.502, y: 0.3 }, doc, 20)).toMatchObject({ place: { x: 0.5, y: 0.3 }, guides: { x: 0.5 } })
    expect(snapPlace(oLayer, { ...oLayer.place, x: 0.2515, y: 0.3 }, doc, 20).guides).toMatchObject({ x: 0 })
  })
})

describe('facts of a photo', () => {
  const oAll = { maker: 'Apple', phone: 'iPhone 15 Pro Max', date: '2026:08:14 18:32:10', zone: '+02:00', place: { north: [40, 1, 29, 1, 312, 100], northRef: 'N', east: [3, 1, 42, 1, 0, 1], eastRef: 'W' } }
  const bare = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xda, 9, 9, 9, 0xff, 0xd9])])
  const bytes = async (oBlob: Blob): Promise<Uint8Array> => new Uint8Array(await oBlob.arrayBuffer())
  it('reads what it writes', async () => {
    expect(readFacts(await bytes(await dressJpeg(bare, oAll)))).toEqual(oAll)
  })
  it('leaves only what was asked for', async () => {
    const oDressed = await dressJpeg(bare, oAll)
    const aDated = await bytes(await dressJpeg(oDressed, only(oAll, ['date'])))
    expect(readFacts(aDated)).toEqual({ date: oAll.date, zone: oAll.zone })
    expect(new TextDecoder('latin1').decode(aDated)).not.toContain('iPhone')
    // With nothing to keep, it is as it was before
    expect(await bytes(await dressJpeg(oDressed, {}))).toEqual(await bytes(bare))
  })
  it('does not trip over what is not there or is broken', () => {
    expect(readFacts(new Uint8Array(40))).toEqual({})
    expect(readFacts(new TextEncoder().encode('....Exif\0\0MM\0*\xff\xff\xff\xff......................'))).toEqual({})
  })
})

describe('names', () => {
  it('uses the one of the file unless it says nothing', () => {
    expect(projectName('IMG_4821.HEIC')).toBe('IMG_4821')
    expect(projectName('image.jpg', new Date(2027, 0, 1))).toBe('Foto del 1 de enero')
    expect(fileName('Cumbre / verano: 1?', 'image/png')).toBe('Cumbre  verano 1.png')
  })
})
