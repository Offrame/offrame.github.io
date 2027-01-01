import { describe, expect, it } from 'vitest'
import { aspectOf, coverLayer, newDoc, photoLayer, stickerLayer, textLayer, type Doc } from '../project/model'
import { celled, newCollage } from './collage'
import { reuse, slotsOf } from './reuse'

const words = () => textLayer('Texto', { text: { words: 'Hola' } as never, ratio: 2, wide: 2, margin: { x: 0, y: 0 } }, { w: 0.5, x: 0.3, y: 0.8 })
const STROKE = { points: [0, 0, 1, 1], size: 0.1, soft: 0, shows: false }

describe('using a design again', () => {
  it('takes the shape of the new photo when the page was the whole of the old one', () => {
    const oOld = newDoc('a', 3000, 4000)
    const oText = { ...words(), mask: { from: 'all' as const, strokes: [STROKE], inverse: false } }
    const oDoc: Doc = { ...oOld, layers: [{ ...oOld.layers[0], recipe: { ...oOld.layers[0].recipe, warmth: 30 }, filter: { id: 'iron', amount: 80 } }, coverLayer('Censura', { kind: 'solid', size: 0, colour: '#000000' }), oText, stickerLayer('Sticker', { picture: 'a', cut: 'c', part: { x: 0, y: 0, w: 1, h: 1 }, ratio: 1, dress: {}, margin: { x: 0, y: 0 } }, {})] }
    const oNew = reuse(oDoc, [{ picture: 'b', ratio: 4 / 3, w: 4000, h: 3000 }])
    expect([oNew.w, oNew.h]).toEqual([4000, 3000])
    expect(oNew.layers.map(({ kind: sKind }) => sKind)).toEqual(['photo', 'text'])
    expect(oNew.layers[0]).toMatchObject({ picture: 'b', locked: true, recipe: { warmth: 30 }, filter: { id: 'iron' }, place: { w: 1 } })
    // What was hidden by hand was hidden behind something that is no longer there
    expect(oNew.layers[1].mask).toBeUndefined()
    // The text has the same size against the short side of the page
    const fWas = 0.5 * 3000
    const fIs = (oNew.layers[1] as typeof oText).place.w * 4000
    expect(fIs).toBeCloseTo(fWas, 5)
  })

  it('keeps the shape of a page that had been cropped, and the area of the photos on top', () => {
    const oOld = newDoc('a', 4000, 3000)
    const oDoc: Doc = { ...oOld, w: 1080, h: 1920, layers: [{ ...oOld.layers[0], place: { ...(oOld.layers[0] as never as { place: object }).place, w: 2.4 } } as never, photoLayer('Foto 2', 'd', 1, { w: 0.4 })] }
    const oNew = reuse(oDoc, [{ picture: 'b', ratio: 0.5, w: 1000, h: 2000 }, { picture: 'e', ratio: 4 }])
    expect(aspectOf(oNew)).toBeCloseTo(1080 / 1920)
    expect((oNew.layers[0] as { place: { w: number } }).place.w).toBeGreaterThanOrEqual(1)
    const { w } = (oNew.layers[1] as { place: { w: number } }).place
    expect((w * w) / 4).toBeCloseTo(0.16, 5)
  })

  it('fills the cells of a collage in order, leaves what is not changed and grows if there are more', () => {
    const oDoc = { ...newCollage([1, 0.75, 1.3].map((fRatio, i) => ({ picture: `p${i}`, ratio: fRatio }))), back: { kind: 'soft' as const, picture: 'p0', blur: 50 } }
    expect(slotsOf(oDoc).length).toBe(3)
    const oTwo = reuse(oDoc, [{ picture: 'x', ratio: 1 }, { picture: 'y', ratio: 1 }])
    expect(slotsOf(oTwo).map(({ picture: sPicture }) => sPicture)).toEqual(['x', 'y', 'p2'])
    expect(oTwo.back).toMatchObject({ picture: 'x' })
    expect(oTwo.grid).toEqual(oDoc.grid)
    const oFive = reuse(oDoc, ['x', 'y', 'z', 'v', 'w'].map((sPicture) => ({ picture: sPicture, ratio: 1 })))
    expect(celled(oFive).length).toBe(5)
  })
})
