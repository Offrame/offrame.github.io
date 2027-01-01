import { describe, expect, it } from 'vitest'
import { aspectOf, textLayer } from '../project/model'
import { boxOf, templatesFor } from './grid'
import { addPhotos, celled, coverOf, hold, newCollage, photoAt, putPhoto, regrid, removeCell, pageSize, settled, shapesIn, shuffle, swapCells, wearTemplate, wholeOf } from './collage'

const photos = (...aRatios: number[]) => aRatios.map((fRatio, i) => ({ picture: `p${i}`, ratio: fRatio }))
/** Every photo covers the whole of its cell, whatever has been done to the page. */
function covers(oDoc: ReturnType<typeof newCollage>): void {
  const fAspect = aspectOf(oDoc)
  for (const oLayer of celled(oDoc)) {
    const oBox = boxOf(shapesIn(oDoc).get(oLayer.cell!)!.points)
    const fWide = oLayer.place.w * fAspect
    expect(oLayer.place.x * fAspect - fWide / 2).toBeLessThan(oBox.x + 1e-6)
    expect(oLayer.place.x * fAspect + fWide / 2).toBeGreaterThan(oBox.x + oBox.w - 1e-6)
    expect(oLayer.place.y - fWide / oLayer.ratio / 2).toBeLessThan(oBox.y + 1e-6)
    expect(oLayer.place.y + fWide / oLayer.ratio / 2).toBeGreaterThan(oBox.y + oBox.h - 1e-6)
  }
}

describe('a collage', () => {
  it('begins with a photo in each cell, and with the template that cuts the least off them', () => {
    const oWide = newCollage(photos(1.5, 1.5), 1)
    expect(boxOf(oWide.grid!.cells[0].points)).toMatchObject({ w: 1, h: 0.5 })
    const oTall = newCollage(photos(0.66, 0.66), 1)
    expect(boxOf(oTall.grid!.cells[0].points)).toMatchObject({ w: 0.5, h: 1 })
    for (let iCount = 1; iCount <= 12; iCount++) {
      const oDoc = newCollage(photos(...Array.from({ length: iCount }, (_, i) => [0.75, 1.33, 1][i % 3])))
      expect(celled(oDoc).length).toBe(iCount)
      covers(oDoc)
    }
  })

  it('keeps the framing of a photo when its cell or the page changes', () => {
    let oDoc = newCollage(photos(1.5, 0.75, 1))
    const oFirst = photoAt(oDoc, oDoc.grid!.cells[0].id)!
    const oBox = boxOf(shapesIn(oDoc).get(oFirst.cell!)!.points)
    // Enlarged twice, and looking at its left
    const fAspect = aspectOf(oDoc)
    const oPlace = hold({ ...oFirst.place, w: oFirst.place.w * 2, x: 5 }, oFirst.ratio, oBox, fAspect)
    oDoc = { ...oDoc, layers: oDoc.layers.map((oLayer) => (oLayer.id === oFirst.id ? { ...oFirst, place: oPlace } : oLayer)) }
    covers(oDoc)
    const there = regrid(oDoc, { ...oDoc.grid!, gap: 60, edge: 40, round: 50 }, pageSize(16 / 9))
    covers(there)
    const back = regrid(there, oDoc.grid!, pageSize(4 / 5))
    const oEnd = photoAt(back, oFirst.cell!)!
    expect(oEnd.place.w).toBeCloseTo(oPlace.w, 2)
    covers(wearTemplate(oDoc, templatesFor(3)[10]))
    // One that is seen whole goes on being so
    const oWhole = { ...oFirst, place: settled(oFirst.place, oFirst.ratio, oBox, fAspect, true) }
    const oSmall = regrid({ ...oDoc, layers: oDoc.layers.map((oLayer) => (oLayer.id === oFirst.id ? oWhole : oLayer)) }, oDoc.grid!, pageSize(1))
    const oNow = boxOf(shapesIn(oSmall).get(oFirst.cell!)!.points)
    expect(photoAt(oSmall, oFirst.cell!)!.place.w * aspectOf(oSmall)).toBeCloseTo(wholeOf(oNow, oFirst.ratio), 5)
  })

  it('covers its cell also when it is turned', () => {
    const oBox = { x: 0.1, y: 0.2, w: 0.3, h: 0.5 }
    for (const fTurn of [0, 0.3, Math.PI / 2, -2.2]) {
      const fWide = coverOf(oBox, 1.5, fTurn)
      const oPlace = hold({ x: 9, y: -9, w: fWide * 1.3, turn: fTurn, flipX: false, flipY: false }, 1.5, oBox, 1)
      for (const [fX, fY] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const [dx, dy] = [oBox.x + fX * oBox.w - oPlace.x, oBox.y + fY * oBox.h - oPlace.y]
        expect(Math.abs(dx * Math.cos(fTurn) + dy * Math.sin(fTurn))).toBeLessThan(oPlace.w / 2 + 1e-6)
        expect(Math.abs(-dx * Math.sin(fTurn) + dy * Math.cos(fTurn))).toBeLessThan(oPlace.w / 1.5 / 2 + 1e-6)
      }
    }
  })

  it('takes photos in and out, and changes them round', () => {
    let oDoc = newCollage(photos(1, 0.75))
    const oText = textLayer('Texto', { text: { words: 'Hola' } as never, ratio: 2, wide: 2, margin: { x: 0, y: 0 } }, { w: 0.5 })
    oDoc = { ...oDoc, layers: [...oDoc.layers, oText] }
    const oMore = addPhotos(oDoc, [{ picture: 'n1', ratio: 1 }, { picture: 'n2', ratio: 2 }])
    expect(oMore.grid!.cells.length).toBe(4)
    expect(celled(oMore).map(({ picture }) => picture).sort()).toEqual(['n1', 'n2', 'p0', 'p1'])
    // What is written stays on top of the new photos
    expect(oMore.layers.at(-1)!.kind).toBe('text')
    covers(oMore)
    const [sA, sB] = oMore.grid!.cells.map(({ id }) => id)
    const oSwapped = swapCells(oMore, sA, sB)
    expect(photoAt(oSwapped, sA)!.id).toBe(photoAt(oMore, sB)!.id)
    covers(oSwapped)
    const oLess = removeCell(oSwapped, sB)
    expect(oLess.grid!.cells.length).toBe(3)
    expect(celled(oLess).length).toBe(3)
    covers(oLess)
    const oOther = putPhoto({ ...oLess, layers: oLess.layers.map((oLayer) => ({ ...oLayer, recipe: { ...oLayer.recipe, brightness: 40 } })) }, sA, { picture: 'z', ratio: 3 })
    expect(photoAt(oOther, sA)).toMatchObject({ picture: 'z', recipe: { brightness: 40 } })
    expect(oOther.layers.length).toBe(oLess.layers.length)
    covers(shuffle(oMore))
    expect(oMore.grid!.cells.some(({ id }) => photoAt(shuffle(oMore, () => 0.999), id)!.id !== photoAt(oMore, id)!.id)).toBe(true)
  })
})
