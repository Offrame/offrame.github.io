import { describe, expect, it } from 'vitest'
import { areaOf, bordersOf, boxOf, dropCell, isInside, isLike, joinCells, MOST_CELLS, shapesOf, slide, splitCell, templatesFor, type Cell } from './grid'

const cellsOf = (aShapes: number[][]): Cell[] => aShapes.map((aPoints, i) => ({ id: String.fromCharCode(97 + i), points: aPoints }))
const whole = (aCells: Cell[]): number => aCells.reduce((fSum, { points: aPoints }) => fSum + areaOf(aPoints), 0)
/** Every point of the page belongs to exactly one cell. */
function check(aCells: Cell[], sName: string): void {
  expect(whole(aCells), sName).toBeCloseTo(1, 5)
  for (let i = 0; i < 400; i++) {
    const oSpot = { x: ((i * 0.6180339) % 1) * 0.996 + 0.0017, y: (i + 0.37) / 400.7 }
    const iOwners = aCells.filter(({ points: aPoints }) => isInside(aPoints, oSpot)).length
    expect(iOwners, `${sName} at ${oSpot.x}, ${oSpot.y}`).toBeGreaterThan(0)
    expect(iOwners, `${sName} at ${oSpot.x}, ${oSpot.y}`).toBeLessThan(3)
  }
}

describe('sharing out a page', () => {
  it('has templates that fill it for every number of photos, and no two alike', () => {
    for (let iCount = 1; iCount <= MOST_CELLS; iCount++) {
      const aAll = templatesFor(iCount)
      if (iCount > 1) expect(aAll.length, String(iCount)).toBeGreaterThan(5)
      for (const oOne of aAll) {
        expect(oOne.cells.length, oOne.id).toBe(iCount)
        check(cellsOf(oOne.cells), oOne.id)
        expect(aAll.filter((oOther) => isLike(cellsOf(oOne.cells), oOther)).length, oOne.id).toBe(1)
      }
    }
  })

  it('moves a border for everything that touches it, and the page stays full', () => {
    for (let iCount = 2; iCount <= 9; iCount++)
      for (const oOne of templatesFor(iCount)) {
        const aCells = cellsOf(oOne.cells)
        const aBorders = bordersOf(aCells)
        expect(aBorders.length, oOne.id).toBeGreaterThan(0)
        aBorders.forEach((oBorder, i) => {
          check(slide(aCells, oBorder, 0.05), `${oOne.id} border ${i}`)
          const aFar = slide(aCells, oBorder, -2)
          check(aFar, `${oOne.id} border ${i} to the end`)
          expect(Math.min(...aFar.map(({ points: aPoints }) => Math.min(boxOf(aPoints).w, boxOf(aPoints).h)))).toBeGreaterThan(0.065)
        })
      }
    // In four equal ones, each half of a line goes on its own
    expect(bordersOf(cellsOf(templatesFor(4)[0].cells)).length).toBe(4)
  })

  it('takes off what separates the cells, and with nothing between them leaves no line', () => {
    const aCells = cellsOf(templatesFor(2)[0].cells)
    const oOpen = shapesOf({ cells: aCells, gap: 50, edge: 100, round: 0 }, 1).get('a')!
    expect(boxOf(oOpen.points)).toMatchObject({ x: expect.closeTo(0.09, 5), y: expect.closeTo(0.09, 5) })
    expect(boxOf(oOpen.points).w).toBeCloseTo(0.5 - 0.09 - 0.0225, 5)
    const oShut = shapesOf({ cells: aCells, gap: 0, edge: 0, round: 0 }, 1).get('a')!
    expect(boxOf(oShut.points).w).toBeGreaterThan(0.5)
    expect(boxOf(oShut.points).x).toBeCloseTo(0, 6)
    const oPill = shapesOf({ cells: aCells, gap: 20, edge: 20, round: 100 }, 0.8).get('b')!
    expect(oPill.round).toBeGreaterThan(0.1)
    // However much is asked for, every cell of every template still has a shape
    for (let iCount = 1; iCount <= MOST_CELLS; iCount++) for (const oOne of templatesFor(iCount)) for (const oShape of shapesOf({ cells: cellsOf(oOne.cells), gap: 100, edge: 100, round: 100 }, 0.5625).values()) expect(areaOf(oShape.points), oOne.id).toBeGreaterThan(0)
  })

  it('divides, joins and takes cells away', () => {
    const aTwo = splitCell(cellsOf([[0, 0, 1, 0, 1, 1, 0, 1]]), 'a', true, 'b')
    expect(aTwo.map(({ id: sId }) => sId)).toEqual(['a', 'b'])
    check(aTwo, 'divided')
    const aThree = splitCell(aTwo, 'b', false, 'c')
    check(aThree, 'divided twice')
    expect(joinCells(aThree, 'a', 'b')).toBe(aThree)
    expect(joinCells(aThree, 'b', 'c').length).toBe(2)
    check(joinCells(aThree, 'b', 'c'), 'joined')
    check(dropCell(aThree, 'a')!, 'without the large one')
    check(dropCell(aThree, 'c')!, 'without a small one')
    // A slanted one can also be divided
    check(splitCell(cellsOf(templatesFor(2)[6].cells), 'a', false, 'c'), 'slanted')
    // In a pinwheel, the one in the middle has nobody to leave its room to
    const aWheel = cellsOf(templatesFor(5)[2].cells)
    expect(dropCell(aWheel, 'e')).toBeNull()
  })
})
