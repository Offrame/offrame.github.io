/* How a page is shared out between photos. A cell is a shape with straight sides and no dents, with its corners in
   fractions of the page and in the order of a clock. All of them together fill the page; what separates them is taken
   off afterwards, so that it can be changed without moving anything. */

import type { Box, Spot } from '../engine/recipe'

export interface Cell {
  id: string
  /** x and y of each corner, one after another. */
  points: number[]
}
export interface Grid {
  cells: Cell[]
  /** From 0 to 100: between the cells, around all of them, and how round their corners are. */
  gap: number
  edge: number
  round: number
}
const NEAR = 1e-4
const same = (a: number, b: number): boolean => Math.abs(a - b) < NEAR

export const rect = (x: number, y: number, w: number, h: number): number[] => [x, y, x + w, y, x + w, y + h, x, y + h]
export function boxOf(aPoints: number[]): Box {
  const aX = aPoints.filter((_, i) => !(i % 2))
  const aY = aPoints.filter((_, i) => i % 2)
  const [x, y] = [Math.min(...aX), Math.min(...aY)]
  return { x, y, w: Math.max(...aX) - x, h: Math.max(...aY) - y }
}
export const spotsOf = (aPoints: number[]): Spot[] => Array.from({ length: aPoints.length / 2 }, (_, i) => ({ x: aPoints[i * 2], y: aPoints[i * 2 + 1] }))
export const areaOf = (aPoints: number[]): number => spotsOf(aPoints).reduce((fSum, oSpot, i, aSpots) => fSum + oSpot.x * aSpots[(i + 1) % aSpots.length].y - aSpots[(i + 1) % aSpots.length].x * oSpot.y, 0) / 2
export const middleOf = (aPoints: number[]): Spot => {
  const aSpots = spotsOf(aPoints)
  return { x: aSpots.reduce((fSum, oSpot) => fSum + oSpot.x, 0) / aSpots.length, y: aSpots.reduce((fSum, oSpot) => fSum + oSpot.y, 0) / aSpots.length }
}
export const isInside = (aPoints: number[], { x, y }: Spot): boolean => spotsOf(aPoints).every((oA, i, aSpots) => {
  const oB = aSpots[(i + 1) % aSpots.length]
  return (oB.x - oA.x) * (y - oA.y) - (oB.y - oA.y) * (x - oA.x) >= -1e-9
})

// ---- Shapes ------------------------------------------------------------------------------------

/** Brings each side inwards by what is asked for it. Without room for that, nothing is left. */
export function inset(aPoints: number[], howMuch: (oA: Spot, oB: Spot) => number): number[] | null {
  const aSpots = spotsOf(aPoints)
  // Each side as the line that it is on, already moved
  const aLines = aSpots.map((oA, i) => {
    const oB = aSpots[(i + 1) % aSpots.length]
    const fLong = Math.hypot(oB.x - oA.x, oB.y - oA.y) || 1
    const [fX, fY] = [(oB.x - oA.x) / fLong, (oB.y - oA.y) / fLong]
    const fBy = howMuch(oA, oB)
    return { x: oA.x - fY * fBy, y: oA.y + fX * fBy, fX, fY }
  })
  const aNew = aLines.flatMap((oLine, i) => {
    const oBefore = aLines[(i + aLines.length - 1) % aLines.length]
    const fCross = oBefore.fX * oLine.fY - oBefore.fY * oLine.fX
    if (Math.abs(fCross) < 1e-9) return [oLine.x, oLine.y]
    const fAlong = ((oLine.x - oBefore.x) * oLine.fY - (oLine.y - oBefore.y) * oLine.fX) / fCross
    return [oBefore.x + oBefore.fX * fAlong, oBefore.y + oBefore.fY * fAlong]
  })
  // A side that has turned round means that there was no room
  const bTurned = spotsOf(aNew).some((oA, i, aAll) => {
    const oB = aAll[(i + 1) % aAll.length]
    return (oB.x - oA.x) * aLines[i].fX + (oB.y - oA.y) * aLines[i].fY < -1e-9
  })
  return bTurned || areaOf(aNew) <= 0 ? null : aNew
}
/** A cell as it is seen: what is left of it, in heights of the page, before its corners are rounded. */
export interface Shape {
  points: number[]
  round: number
}
const MOST_GAP = 0.09
/** Without a gap, two photos that touch overlap a hair, or the background would show between them as a line. */
const HAIR = -0.0007
const onRim = (oA: Spot, oB: Spot, fWide: number): boolean => (same(oA.x, 0) && same(oB.x, 0)) || (same(oA.x, fWide) && same(oB.x, fWide)) || (same(oA.y, 0) && same(oB.y, 0)) || (same(oA.y, 1) && same(oB.y, 1))
const shortOf = (aPoints: number[]): number => {
  const { w, h } = boxOf(aPoints)
  return Math.min(w, h)
}
export function shapesOf({ cells: aCells, gap: iGap, edge: iEdge, round: iRound }: Grid, fAspect: number): Map<string, Shape> {
  const fShort = Math.min(1, fAspect)
  const fGap = iGap ? ((iGap / 100) * MOST_GAP * fShort) / 2 : HAIR
  const fEdge = (iEdge / 100) * MOST_GAP * fShort
  const aLeft = aCells.map(({ points: aPoints }) => {
    const aReal = aPoints.map((fValue, i) => (i % 2 ? fValue : fValue * fAspect))
    let fShare = 1
    for (;;) {
      const aIn = inset(aReal, (oA, oB) => (onRim(oA, oB, fAspect) ? fEdge : fGap) * fShare)
      if (aIn || fShare < 0.05) return aIn ?? aReal
      fShare *= 0.8
    }
  })
  // The same roundness for all of them: the one that fits the smallest
  const fRound = (iRound / 100) * 0.5 * Math.min(...aLeft.map(shortOf))
  return new Map(
    aCells.map(({ id: sId }, i) => {
      let fOwn = fRound
      while (fOwn > 1e-3 && !inset(aLeft[i], () => fOwn)) fOwn *= 0.9
      return [sId, { points: aLeft[i], round: fOwn > 1e-3 ? fOwn : 0 }]
    }),
  )
}
/** The outline of a shape with its corners already round, for drawing it. */
export function pathOf({ points: aPoints, round: fRound }: Shape, fScale = 1): string {
  const aSpots = spotsOf(aPoints)
  const put = ({ x, y }: Spot): string => `${(x * fScale).toFixed(2)} ${(y * fScale).toFixed(2)}`
  const aBits = aSpots.map((oAt, i) => {
    const oBefore = aSpots[(i + aSpots.length - 1) % aSpots.length]
    const oAfter = aSpots[(i + 1) % aSpots.length]
    const toward = (oTo: Spot): { spot: Spot; x: number; y: number } => {
      const fLong = Math.hypot(oTo.x - oAt.x, oTo.y - oAt.y) || 1
      return { spot: oAt, x: (oTo.x - oAt.x) / fLong, y: (oTo.y - oAt.y) / fLong }
    }
    const [oOne, oOther] = [toward(oBefore), toward(oAfter)]
    const fHalf = Math.acos(Math.max(-1, Math.min(1, oOne.x * oOther.x + oOne.y * oOther.y))) / 2
    const fCut = fRound / Math.max(0.05, Math.tan(fHalf))
    return `${i ? 'L' : 'M'}${put({ x: oAt.x + oOne.x * fCut, y: oAt.y + oOne.y * fCut })}${fRound ? `A${(fRound * fScale).toFixed(2)} ${(fRound * fScale).toFixed(2)} 0 0 1 ${put({ x: oAt.x + oOther.x * fCut, y: oAt.y + oOther.y * fCut })}` : ''}`
  })
  return `${aBits.join('')}Z`
}

// ---- Borders -----------------------------------------------------------------------------------

/** What is shared by the cells at both sides of it, and moves for all of them at once. */
export interface Border {
  a: Spot
  b: Spot
  /** Which way it is dragged. */
  axis: 'x' | 'y'
  /** The corners that go with it: which cell, and which of its corners. */
  corners: [number, number][]
}
export function bordersOf(aCells: Cell[]): Border[] {
  interface Side {
    cell: number
    from: number
    to: number
    a: Spot
    b: Spot
  }
  const aSides: Side[] = aCells.flatMap(({ points: aPoints }, iCell) =>
    spotsOf(aPoints).flatMap((oA, i, aSpots) => {
      const iNext = (i + 1) % aSpots.length
      return onRim(oA, aSpots[iNext], 1) ? [] : [{ cell: iCell, from: i, to: iNext, a: oA, b: aSpots[iNext] }]
    }),
  )
  const touches = (oOne: Side, oOther: Side): boolean => {
    const fX = oOne.b.x - oOne.a.x
    const fY = oOne.b.y - oOne.a.y
    const fLong = Math.hypot(fX, fY)
    const off = (oSpot: Spot): number => Math.abs((oSpot.x - oOne.a.x) * fY - (oSpot.y - oOne.a.y) * fX) / fLong
    if (off(oOther.a) > NEAR || off(oOther.b) > NEAR) return false
    const along = (oSpot: Spot): number => ((oSpot.x - oOne.a.x) * fX + (oSpot.y - oOne.a.y) * fY) / fLong
    const [fA, fB] = [along(oOther.a), along(oOther.b)]
    return Math.min(fLong, Math.max(fA, fB)) - Math.max(0, Math.min(fA, fB)) > NEAR * 10
  }
  const aLeft = new Set(aSides)
  const aBorders: Border[] = []
  for (const oSeed of aSides) {
    if (!aLeft.delete(oSeed)) continue
    const aChain = [oSeed]
    for (let i = 0; i < aChain.length; i++) for (const oOne of [...aLeft]) if (touches(aChain[i], oOne) && aLeft.delete(oOne)) aChain.push(oOne)
    const bUpright = Math.abs(oSeed.b.y - oSeed.a.y) >= Math.abs(oSeed.b.x - oSeed.a.x)
    const aEnds = aChain.flatMap(({ a, b }) => [a, b]).sort((oA, oB) => (bUpright ? oA.y - oB.y : oA.x - oB.x))
    aBorders.push({ a: aEnds[0], b: aEnds.at(-1)!, axis: bUpright ? 'x' : 'y', corners: aChain.flatMap(({ cell: iCell, from: iFrom, to: iTo }): [number, number][] => [[iCell, iFrom], [iCell, iTo]]) })
  }
  return aBorders
}
/** What nobody would want a photo to be smaller than. */
const LEAST = 0.07
/** Moves a border, as far as it goes without leaving a cell too narrow. */
export function slide(aCells: Cell[], { axis: sAxis, corners: aCorners }: Border, fBy: number): Cell[] {
  const iAxis = sAxis === 'x' ? 0 : 1
  const mMoves = new Map<number, Set<number>>()
  for (const [iCell, iCorner] of aCorners) mMoves.set(iCell, (mMoves.get(iCell) ?? new Set()).add(iCorner))
  const moved = (fReal: number): Cell[] => aCells.map((oCell, iCell) => (mMoves.has(iCell) ? { ...oCell, points: oCell.points.map((fValue, i) => (i % 2 === iAxis && mMoves.get(iCell)!.has(i >> 1) ? fValue + fReal : fValue)) } : oCell))
  const isGood = (aNew: Cell[]): boolean => [...mMoves.keys()].every((iCell) => {
    const { points: aPoints } = aNew[iCell]
    const oBox = boxOf(aPoints)
    return aPoints.every((fValue) => fValue > -1e-9 && fValue < 1 + 1e-9) && spotsOf(aPoints).every((oA, i, aSpots) => Math.hypot(aSpots[(i + 1) % aSpots.length].x - oA.x, aSpots[(i + 1) % aSpots.length].y - oA.y) > 0.02) && oBox.w >= Math.min(LEAST, boxOf(aCells[iCell].points).w) - NEAR && oBox.h >= Math.min(LEAST, boxOf(aCells[iCell].points).h) - NEAR && areaOf(aPoints) > LEAST * LEAST * 0.8 && inset(aPoints, () => 0) !== null
  })
  if (isGood(moved(fBy))) return moved(fBy)
  let [fGood, fBad] = [0, fBy]
  for (let i = 0; i < 14; i++) {
    const fTry = (fGood + fBad) / 2
    if (isGood(moved(fTry))) fGood = fTry
    else fBad = fTry
  }
  return fGood ? moved(fGood) : aCells
}

// ---- Dividing and joining ----------------------------------------------------------------------

const keepSide = (aPoints: number[], iAxis: 0 | 1, fAt: number, iSign: 1 | -1): number[] => {
  const aNew: number[] = []
  const aSpots = spotsOf(aPoints)
  const off = (oSpot: Spot): number => ((iAxis ? oSpot.y : oSpot.x) - fAt) * iSign
  aSpots.forEach((oA, i) => {
    const oB = aSpots[(i + 1) % aSpots.length]
    const [fA, fB] = [off(oA), off(oB)]
    if (fA <= 1e-9) aNew.push(oA.x, oA.y)
    if ((fA < -1e-9 && fB > 1e-9) || (fA > 1e-9 && fB < -1e-9)) aNew.push(oA.x + ((oB.x - oA.x) * fA) / (fA - fB), oA.y + ((oB.y - oA.y) * fA) / (fA - fB))
  })
  return aNew
}
/** Divides a cell in two, side by side or one above the other. The first half keeps its name, and its photo. */
export function splitCell(aCells: Cell[], sId: string, bAcross: boolean, sNew: string): Cell[] {
  return aCells.flatMap((oCell) => {
    if (oCell.id !== sId) return [oCell]
    const oBox = boxOf(oCell.points)
    if ((bAcross ? oBox.w : oBox.h) < LEAST * 2) return [oCell]
    const fAt = bAcross ? oBox.x + oBox.w / 2 : oBox.y + oBox.h / 2
    const iAxis = bAcross ? 0 : 1
    return [{ ...oCell, points: keepSide(oCell.points, iAxis, fAt, 1) }, { id: sNew, points: keepSide(oCell.points, iAxis, fAt, -1) }]
  })
}
/** The smallest shape without dents that holds all those points. */
function hullOf(aSpots: Spot[]): number[] {
  const aSorted = [...aSpots].sort((oA, oB) => oA.x - oB.x || oA.y - oB.y)
  const half = (aOnes: Spot[]): Spot[] => {
    const aHull: Spot[] = []
    for (const oOne of aOnes) {
      while (aHull.length > 1) {
        const [oA, oB] = [aHull.at(-2)!, aHull.at(-1)!]
        if ((oB.x - oA.x) * (oOne.y - oA.y) - (oB.y - oA.y) * (oOne.x - oA.x) > 1e-7) break
        aHull.pop()
      }
      aHull.push(oOne)
    }
    return aHull.slice(0, -1)
  }
  return [...half(aSorted), ...half(aSorted.reverse())].flatMap(({ x, y }) => [x, y])
}
/** What two cells would be together, if that has no dents. */
export function joined(oOne: Cell, oOther: Cell): number[] | null {
  const aHull = hullOf([...spotsOf(oOne.points), ...spotsOf(oOther.points)])
  return Math.abs(areaOf(aHull) - areaOf(oOne.points) - areaOf(oOther.points)) < 1e-3 ? aHull : null
}
export const joinCells = (aCells: Cell[], sId: string, sOther: string): Cell[] => {
  const [oOne, oOther] = [aCells.find((oCell) => oCell.id === sId), aCells.find((oCell) => oCell.id === sOther)]
  const aNew = oOne && oOther && joined(oOne, oOther)
  return aNew ? aCells.flatMap((oCell) => (oCell === oOther ? [] : oCell === oOne ? [{ ...oCell, points: aNew }] : [oCell])) : aCells
}
/** Takes a cell away and gives its room to the ones next to it. Nothing, if they cannot share it out. */
export function dropCell(aCells: Cell[], sId: string): Cell[] | null {
  const oGone = aCells.find((oCell) => oCell.id === sId)
  if (!oGone || aCells.length < 2) return null
  const aRest = aCells.filter((oCell) => oCell !== oGone)
  for (const oOne of aRest) {
    const aNew = joined(oOne, oGone)
    if (aNew) return aRest.map((oCell) => (oCell === oOne ? { ...oCell, points: aNew } : oCell))
  }
  const { x, y, w, h } = boxOf(oGone.points)
  const isRect = (aPoints: number[]): boolean => same(areaOf(aPoints), boxOf(aPoints).w * boxOf(aPoints).h)
  if (!isRect(oGone.points)) return null
  // Several that fill one of its sides between them, each one growing over its own part
  for (const sSide of ['left', 'right', 'top', 'bottom'] as const) {
    const bUpright = sSide === 'left' || sSide === 'right'
    const aNext = aRest.filter(({ points: aPoints }) => {
      const oBox = boxOf(aPoints)
      const bTouches = sSide === 'left' ? same(oBox.x + oBox.w, x) : sSide === 'right' ? same(oBox.x, x + w) : sSide === 'top' ? same(oBox.y + oBox.h, y) : same(oBox.y, y + h)
      return isRect(aPoints) && bTouches && (bUpright ? oBox.y > y - NEAR && oBox.y + oBox.h < y + h + NEAR : oBox.x > x - NEAR && oBox.x + oBox.w < x + w + NEAR)
    })
    const fSum = aNext.reduce((fAll, { points: aPoints }) => fAll + (bUpright ? boxOf(aPoints).h : boxOf(aPoints).w), 0)
    if (!aNext.length || !same(fSum, bUpright ? h : w)) continue
    return aRest.map((oCell) => {
      if (!aNext.includes(oCell)) return oCell
      const oBox = boxOf(oCell.points)
      const oNew = bUpright ? { ...oBox, x: Math.min(oBox.x, x), w: oBox.w + w } : { ...oBox, y: Math.min(oBox.y, y), h: oBox.h + h }
      return { ...oCell, points: rect(oNew.x, oNew.y, oNew.w, oNew.h) }
    })
  }
  return null
}

// ---- Templates ---------------------------------------------------------------------------------

/** A page drawn with letters: each letter is a cell, and the more it is repeated, the larger it is. */
function readMap(sMap: string): number[][] {
  const aRows = sMap.split('/')
  const aSeen = [...new Set(aRows.join(''))].sort()
  return aSeen.map((sLetter) => {
    const aAt = aRows.flatMap((sRow, iRow) => [...sRow].flatMap((sOne, iColumn) => (sOne === sLetter ? [{ iRow, iColumn }] : [])))
    const [iTop, iBottom] = [aAt[0].iRow, aAt.at(-1)!.iRow + 1]
    const [iLeft, iRight] = [Math.min(...aAt.map((oAt) => oAt.iColumn)), Math.max(...aAt.map((oAt) => oAt.iColumn)) + 1]
    return rect(iLeft / aRows[0].length, iTop / aRows.length, (iRight - iLeft) / aRows[0].length, (iBottom - iTop) / aRows.length)
  })
}
/** Rows, or columns, with that many cells each. */
function readRows(aCounts: number[], bColumns = false): number[][] {
  return aCounts.flatMap((iCount, iRow) => Array.from({ length: iCount }, (_, i) => (bColumns ? rect(iRow / aCounts.length, i / iCount, 1 / aCounts.length, 1 / iCount) : rect(i / iCount, iRow / aCounts.length, 1 / iCount, 1 / aCounts.length))))
}
const MAPS: Record<number, (string | number[][])[]> = {
  1: ['a'],
  2: ['ab', 'a/b', 'aab', 'abb', 'a/a/b', 'a/b/b', [[0, 0, 0.62, 0, 0.38, 1, 0, 1], [0.62, 0, 1, 0, 1, 1, 0.38, 1]], [[0, 0, 1, 0, 1, 0.42, 0, 0.58], [0, 0.58, 1, 0.42, 1, 1, 0, 1]]],
  3: ['aab/aac', 'baa/caa', 'aa/aa/bc', 'bc/aa/aa', 'abc', 'a/b/c', 'aa/bc', 'bc/aa', 'abbc', 'a/b/b/c', [[0, 0, 0.42, 0, 0.26, 1, 0, 1], [0.42, 0, 0.74, 0, 0.58, 1, 0.26, 1], [0.74, 0, 1, 0, 1, 1, 0.58, 1]], [[0, 0, 1, 0, 1, 0.27, 0, 0.4], [0, 0.4, 1, 0.27, 1, 0.6, 0, 0.73], [0, 0.73, 1, 0.6, 1, 1, 0, 1]]],
  4: ['ab/cd', 'aaab/aaac/aaad', 'baaa/caaa/daaa', 'aaa/aaa/bcd', 'bcd/aaa/aaa', 'aab/cdd', 'abb/ccd', 'aab/aac/ddc', 'abcd', 'a/b/c/d', 'ab/ab/cd', 'aa/bc/dd', 'abd/acd', [[0, 0, 0.6, 0, 0.4, 0.5, 0, 0.5], [0.6, 0, 1, 0, 1, 0.5, 0.4, 0.5], [0, 0.5, 0.6, 0.5, 0.4, 1, 0, 1], [0.6, 0.5, 1, 0.5, 1, 1, 0.4, 1]]],
  5: ['aaabbb/ccddee', 'aabbcc/dddeee', 'aab/ceb/cdd', 'aabb/aacc/ddee', 'ddee/aabb/aacc', 'aaaa/aaaa/bcde', 'aaab/aaac/aaad/aaae', 'abb/acc/add/aee', 'ab/ac/dc/de', 'abc/ddd/eee', 'abde/acde', 'aa/bc/bc/de'],
  6: ['abc/def', 'ab/cd/ef', 'aab/aac/def', 'baa/caa/def', 'def/aab/aac', 'abb/acc/dde/ffe', 'aabbb/aaccc/dddee/fffee', 'aaabbb/ccddee/ffffff', 'aaabbb/aaabbb/ccdeff', 'ab/cb/cd/ed/ef', 'aabc/aadc/eeff', 'abcc/abdd/eeff'],
  7: ['aaabbb/ccddee/fffggg', 'aabbcc/dddddd/dddddd/eeffgg', 'aabc/aade/fgge', 'aabbcc/dddeee/fffggg', 'aaabbb/cccddd/eeffgg', 'abcd/eeee/eeee/ffgg', 'aaab/aaac/aaad/efgg', 'aab/aac/def/dgg', 'ab/cb/cd/ed/ef/gf'],
  8: ['aabbcc/dddeee/ffgghh', 'aabb/cdef/gghh', 'ab/cd/ef/gh', 'abcd/efgh', 'aaab/aaac/aaad/efgh', 'abc/dde/fgh', 'aabc/aade/ffge/hhge', 'abb/cde/cfe/ggh'],
  9: ['abc/def/ghi', 'abbc/deef/deef/ghhi', 'aabc/aade/fghi', 'abcd/eeee/eeee/fghi', 'aabb/cdef/cdef/ghhi', 'aabbcc/ddeeff/ggghhh/iiiiii', 'abc/abd/efd/egh/igh'],
}
const ROWS: Record<number, number[][]> = { 10: [[3, 4, 3], [2, 3, 2, 3], [5, 5], [4, 2, 4]], 11: [[4, 3, 4], [3, 2, 3, 3], [3, 5, 3]], 12: [[3, 3, 3, 3], [4, 4, 4], [2, 3, 2, 3, 2], [3, 2, 2, 2, 3]] }
export const MOST_CELLS = 12
export interface Template {
  id: string
  cells: number[][]
}
const named = (aShapes: number[][], sName: string): Template => ({ id: sName, cells: aShapes })
const mTemplates = new Map<number, Template[]>()
export function templatesFor(iCount: number): Template[] {
  let aReady = mTemplates.get(iCount)
  if (!aReady) {
    const aMaps = (MAPS[iCount] ?? []).map((aOne) => (typeof aOne === 'string' ? readMap(aOne) : aOne))
    const aRows = (ROWS[iCount] ?? []).flatMap((aCounts) => [readRows(aCounts), readRows(aCounts, true)])
    const aAll = [...aMaps, ...aRows].map((aShapes, i) => named(aShapes, `${iCount}-${i}`))
    // Four rows of three are also three columns of four
    aReady = aAll.filter((oOne, i) => !aAll.slice(0, i).some((oOther) => isLike(oOne.cells.map((aPoints) => ({ id: '', points: aPoints })), oOther)))
    mTemplates.set(iCount, aReady)
  }
  return aReady
}
/** Whether a page is shared out as a template says. */
export const isLike = (aCells: Cell[], { cells: aShapes }: Template): boolean =>
  aCells.length === aShapes.length && aShapes.every((aShape) => aCells.some(({ points: aPoints }) => aPoints.length === aShape.length && aPoints.every((fValue, i) => Math.abs(fValue - aShape[i]) < 2e-3)))
