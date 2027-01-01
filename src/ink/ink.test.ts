import { describe, expect, it } from 'vitest'
import { follow, ontoDoc } from '../engine/recipe'
import { cropDoc, startCrop } from '../project/crop'
import { History } from '../project/history'
import { addLayer, aspectOf, changeLayer, coverLayer, cornersOf, newDoc, standOf, type DrawLayer } from '../project/model'
import { boundsOf, redraw, shapeOf, snapShape, startDrawing, unitOf, type LineInk, type ShapeInk } from './ink'

const line = (...points: number[]): LineInk => ({ kind: 'line', brush: 'pen', points, size: 0.02, colour: '#ff0000', opacity: 100 })
const shape = (sShape: ShapeInk['shape'], ax: number, ay: number, bx: number, by: number): ShapeInk => ({ kind: 'shape', shape: sShape, ax, ay, bx, by, size: 0.02, colour: '#ff0000', opacity: 100, filled: false })
const doc = newDoc('a', 3000, 4000)
/** Where a point of a drawing is on the page. */
const seen = (oLayer: DrawLayer, x: number, y: number): number[] => Object.values(follow(ontoDoc(standOf(oLayer, 0.75), 0.75), (x - oLayer.frame.x) / oLayer.frame.w, (y - oLayer.frame.y) / oLayer.frame.h)).map((fValue) => Number(fValue.toFixed(4)))

describe('a drawing', () => {
  it('takes up what there is in it, width included, and nothing for what is rubbed out', () => {
    const oBox = boundsOf([line(0.2, 0.3, 0.6, 0.5), { kind: 'rub', points: [0, 0, 1, 1], size: 0.2 }])
    expect([oBox.x, oBox.y, oBox.w, oBox.h].map((fValue) => Number(fValue.toFixed(3)))).toEqual([0.19, 0.29, 0.42, 0.22])
    expect(boundsOf([]).w).toBeGreaterThan(0)
  })
  it('is on the page where the finger was', () => {
    const oLayer = startDrawing('Dibujo', line(0.2, 0.4, 0.6, 1), doc)
    // A unit is the width of the page, both ways
    expect(seen(oLayer, 0.2, 0.4)).toEqual([0.2, 0.3])
    expect(seen(oLayer, 0.6, 1)).toEqual([0.6, 0.75])
    expect(unitOf(oLayer)).toBeCloseTo(1)
  })
  it('does not move what was there when something is added, not even turned, larger and back to front', () => {
    const oFirst = startDrawing('Dibujo', line(0.2, 0.4, 0.6, 1), doc)
    const oTurned = { ...oFirst, place: { ...oFirst.place, turn: 0.7, w: oFirst.place.w * 1.6, x: 0.4, flipX: true } }
    const oMore = redraw(oTurned, [...oTurned.marks, line(0.9, 0.1, 1.2, 1.3)], doc)
    expect(oMore.frame.w).toBeGreaterThan(oTurned.frame.w)
    expect(seen(oMore, 0.2, 0.4)).toEqual(seen(oTurned, 0.2, 0.4))
    expect(seen(oMore, 0.5, 0.9)).toEqual(seen(oTurned, 0.5, 0.9))
  })
  it('stays on the same place of the photo when it is cropped', () => {
    const oWith = addLayer(doc, startDrawing('Dibujo', line(0.5, 0.6, 0.6, 0.8), doc))
    const oCut = cropDoc(oWith, { ...startCrop(oWith), w: 1500, h: 2000 })
    const [x, y] = seen(oCut.layers[1] as DrawLayer, 0.5, 0.6)
    expect(x).toBeCloseTo(0.5)
    expect(y).toBeCloseTo((0.6 * 3000 - 1000) / 2000)
    expect(aspectOf(oCut)).toBeCloseTo(0.75)
  })
})

describe('shapes', () => {
  it('straightens what is almost straight and evens what is almost even', () => {
    expect(snapShape(shape('arrow', 0, 0, 0.5, 0.012)).by).toBeCloseTo(0)
    expect(snapShape(shape('arrow', 0, 0, 0.5, 0.2)).by).toBe(0.2)
    expect(snapShape(shape('oval', 0, 0, 0.5, 0.48))).toMatchObject({ bx: 0.5, by: 0.5 })
    expect(snapShape(shape('box', 0.5, 0.5, 0.1, 0.11))).toMatchObject({ bx: 0.5 - 0.4, by: 0.5 - 0.4 })
    expect(snapShape(shape('box', 0, 0, 0.5, 0.3))).toMatchObject({ by: 0.3 })
  })
  it('can be changed while it is alone in its layer', () => {
    const oLayer = startDrawing('Flecha', shape('arrow', 0.1, 0.1, 0.5, 0.1), doc)
    expect(shapeOf(oLayer)?.shape).toBe('arrow')
    expect(shapeOf(redraw(oLayer, [...oLayer.marks, { kind: 'rub', points: [0, 0], size: 0.1 }], doc))).toBeUndefined()
    // The wings of an arrow are within its frame, and there is little more in it
    expect(cornersOf(oLayer, 0.75)[2].x).toBeLessThan(0.52)
  })
})

describe('what is kept of it', () => {
  it('has each stroke once, however many steps it took', () => {
    const oHistory = new History([{ doc, label: 'Abrir' }])
    let oLayer = startDrawing('Dibujo', line(0, 0, 0.1, 0.1), doc)
    oHistory.add(addLayer(doc, oLayer), 'Dibujar')
    for (let i = 1; i < 20; i++) {
      oLayer = redraw(oLayer, [...oLayer.marks, line(i / 20, 0, i / 20, 0.5)], doc)
      oHistory.add(changeLayer(oHistory.now, oLayer.id, oLayer), 'Dibujar')
    }
    const oCover = coverLayer('Censura', { kind: 'solid', size: 50, colour: '#000000' })
    oHistory.add(addLayer(oHistory.now, { ...oCover, mask: { from: 'none', inverse: false, strokes: [{ points: [0, 0, 1, 1], size: 0.1, soft: 0, shows: true }] } }), 'Censurar')
    const oPacked = JSON.parse(JSON.stringify(oHistory.pack()))
    expect(oPacked.lines).toHaveLength(21)
    const oBack = History.unpack(oPacked)
    expect(oBack.now).toEqual(oHistory.now)
    oBack.undo()
    oBack.undo()
    expect((oBack.now.layers[1] as DrawLayer).marks).toHaveLength(19)
  })
  it('opens projects from when the strokes were in their place', () => {
    const oStroke = { points: [0, 0], size: 0.1, soft: 0, shows: true }
    const oOld = { at: 0, steps: [{ label: 'Abrir', w: 1, h: 1, layers: [0] }], pool: [{ ...doc.layers[0], mask: { from: 'all' as const, inverse: false, strokes: [oStroke] } }] }
    expect(History.unpack(oOld).now.layers[0].mask?.strokes).toEqual([oStroke])
  })
})
