/* A collage is a project like any other whose photos live in cells. Each photo is still a layer of its own, with its light,
   its filter and everything else; the cell only says what part of it is seen. */

import { WHOLE, type Box, type Spot } from '../engine/recipe'
import type { Look } from '../engine/renderer'
import { addLayer, aspectOf, freeName, lookOf, newId, photoLayer, type Clip, type Doc, type Layer, type PhotoLayer, type Place } from '../project/model'
import { areaOf, boxOf, dropCell, MOST_CELLS, shapesOf, templatesFor, type Cell, type Grid, type Shape, type Template } from './grid'

/** A photo that is in the device, ready to be put somewhere. */
export interface Ready {
  picture: string
  ratio: number
  lively?: boolean
  /** It is a video, and the picture is its first instant. */
  clip?: Clip
  w?: number
  h?: number
}
export interface PageShape {
  id: string
  name: string
  ratio: number
}
export const PAGES: PageShape[] = [
  { id: '4:5', name: '4:5', ratio: 4 / 5 },
  { id: '1:1', name: '1:1', ratio: 1 },
  { id: '9:16', name: '9:16', ratio: 9 / 16 },
  { id: '3:4', name: '3:4', ratio: 3 / 4 },
  { id: '2:3', name: '2:3', ratio: 2 / 3 },
  { id: '4:3', name: '4:3', ratio: 4 / 3 },
  { id: '3:2', name: '3:2', ratio: 3 / 2 },
  { id: '16:9', name: '16:9', ratio: 16 / 9 },
]
const PAGE_SIDE = 4096
export const pageSize = (fRatio: number): { w: number; h: number } => (fRatio < 1 ? { w: Math.round((PAGE_SIDE * fRatio) / 2) * 2, h: PAGE_SIDE } : { w: PAGE_SIDE, h: Math.round(PAGE_SIDE / fRatio / 2) * 2 })

const mShapes = new WeakMap<Grid, { aspect: number; shapes: Map<string, Shape> }>()
export function shapesIn(oDoc: Doc): Map<string, Shape> {
  if (!oDoc.grid) return new Map()
  const fAspect = aspectOf(oDoc)
  const oKnown = mShapes.get(oDoc.grid)
  if (oKnown && oKnown.aspect === fAspect) return oKnown.shapes
  const mNew = shapesOf(oDoc.grid, fAspect)
  mShapes.set(oDoc.grid, { aspect: fAspect, shapes: mNew })
  return mNew
}
export const shapeOf = (oDoc: Doc, oLayer: { kind: string; cell?: string }): Shape | undefined => (oLayer.kind === 'photo' && oLayer.cell ? shapesIn(oDoc).get(oLayer.cell) : undefined)
/** How a layer is seen in its project, cell included. */
export function lookIn(oDoc: Doc, oLayer: Layer): Look {
  const oClip = shapeOf(oDoc, oLayer as PhotoLayer)
  const oLook = lookOf(oLayer, aspectOf(oDoc))
  return oClip ? { ...oLook, clip: oClip } : oLook
}
/** The piece of the page that a look can be seen in. */
export function roomOf({ clip: oClip }: Look, fAspect: number): Box {
  if (!oClip) return WHOLE
  const { x, y, w, h } = boxOf(oClip.points)
  return { x: x / fAspect, y, w: w / fAspect, h }
}
/** The same, in whole dots of a page of that size. */
export function clipArea({ points: aPoints }: Shape, iWide: number, iHigh: number): { left: number; top: number; right: number; bottom: number } {
  const { x, y, w, h } = boxOf(aPoints)
  return { left: Math.max(0, Math.floor(x * iHigh) - 1), top: Math.max(0, Math.floor(y * iHigh) - 1), right: Math.min(iWide, Math.ceil((x + w) * iHigh) + 1), bottom: Math.min(iHigh, Math.ceil((y + h) * iHigh) + 1) }
}
export const photoAt = (oDoc: Doc, sCell: string): PhotoLayer | undefined => oDoc.layers.find((oLayer): oLayer is PhotoLayer => oLayer.kind === 'photo' && oLayer.cell === sCell)
export const celled = (oDoc: Doc): PhotoLayer[] => oDoc.layers.filter((oLayer): oLayer is PhotoLayer => oLayer.kind === 'photo' && !!oLayer.cell)

// ---- A photo in its cell -----------------------------------------------------------------------

/** What a turned photo needs to cover a box, and to fit in it whole. Everything in heights of the page. */
function reachOf({ w, h }: Box, fRatio: number, fTurn: number): { halfX: number; halfY: number; cover: number; whole: number } {
  const fCos = Math.abs(Math.cos(fTurn))
  const fSin = Math.abs(Math.sin(fTurn))
  const fHalfX = (fCos * w + fSin * h) / 2
  const fHalfY = (fSin * w + fCos * h) / 2
  return { halfX: fHalfX, halfY: fHalfY, cover: Math.max(fHalfX * 2, fHalfY * 2 * fRatio), whole: Math.min(w / (fCos + fSin / fRatio), h / (fSin + fCos / fRatio)) }
}
export const coverOf = (oBox: Box, fRatio: number, fTurn = 0): number => reachOf(oBox, fRatio, fTurn).cover
export const wholeOf = (oBox: Box, fRatio: number, fTurn = 0): number => reachOf(oBox, fRatio, fTurn).whole
/** How far the middle of the photo is from the middle of its cell, as the photo sees it. */
function offsetOf(oPlace: Place, oBox: Box, fAspect: number): Spot {
  const fX = oPlace.x * fAspect - oBox.x - oBox.w / 2
  const fY = oPlace.y - oBox.y - oBox.h / 2
  const [fCos, fSin] = [Math.cos(oPlace.turn), Math.sin(oPlace.turn)]
  return { x: fX * fCos + fY * fSin, y: -fX * fSin + fY * fCos }
}
/** Nowhere is left empty that the photo could fill: it is brought back until it covers its cell or, if it is smaller, stays inside. */
export function hold(oPlace: Place, fRatio: number, oBox: Box, fAspect: number): Place {
  const { halfX: fHalfX, halfY: fHalfY, whole: fWhole } = reachOf(oBox, fRatio, oPlace.turn)
  const fWide = Math.max(oPlace.w * fAspect, fWhole)
  const { x: fX, y: fY } = offsetOf(oPlace, oBox, fAspect)
  const limit = (fValue: number, fMost: number): number => Math.max(-fMost, Math.min(fMost, fValue))
  const fU = limit(fX, Math.abs(fWide / 2 - fHalfX))
  const fV = limit(fY, Math.abs(fWide / fRatio / 2 - fHalfY))
  const [fCos, fSin] = [Math.cos(oPlace.turn), Math.sin(oPlace.turn)]
  return { ...oPlace, w: fWide / fAspect, x: (oBox.x + oBox.w / 2 + fU * fCos - fV * fSin) / fAspect, y: oBox.y + oBox.h / 2 + fU * fSin + fV * fCos }
}
/** In the middle, and as large as its cell asks for. */
export const settled = (oPlace: Place, fRatio: number, oBox: Box, fAspect: number, bWhole = false): Place => ({ ...oPlace, w: reachOf(oBox, fRatio, oPlace.turn)[bWhole ? 'whole' : 'cover'] / fAspect, x: (oBox.x + oBox.w / 2) / fAspect, y: oBox.y + oBox.h / 2 })
/** The same framing in another cell: what was in the middle stays there, and it is as enlarged as it was. */
export function reframe(oPlace: Place, fRatio: number, oWas: Box, fAspectWas: number, oNow: Box, fAspect: number): Place {
  const oBefore = reachOf(oWas, fRatio, oPlace.turn)
  const oAfter = reachOf(oNow, fRatio, oPlace.turn)
  const fWide = oPlace.w * fAspectWas
  const fNew = fWide >= oBefore.cover * 0.9995 ? (fWide / oBefore.cover) * oAfter.cover : Math.min(oAfter.cover, (fWide / oBefore.whole) * oAfter.whole)
  const oOff = offsetOf(oPlace, oWas, fAspectWas)
  const [fU, fV] = [(oOff.x / fWide) * fNew, (oOff.y / fWide) * fNew]
  const [fCos, fSin] = [Math.cos(oPlace.turn), Math.sin(oPlace.turn)]
  return hold({ ...oPlace, w: fNew / fAspect, x: (oNow.x + oNow.w / 2 + fU * fCos - fV * fSin) / fAspect, y: oNow.y + oNow.h / 2 + fU * fSin + fV * fCos }, fRatio, oNow, fAspect)
}

// ---- The whole page ----------------------------------------------------------------------------

/** How many times larger what is on top has to be, as a fraction of the width, to look the same on a page of another shape. */
const keepFor = (fWas: number, fNow: number): number => (fNow === fWas ? 1 : (fWas / fNow) * (Math.min(1, fNow) / Math.min(1, fWas)))
/** The same things on a page of another shape. */
export function resized(oDoc: Doc, oSize: { w: number; h: number }): Doc {
  const fKeep = keepFor(aspectOf(oDoc), oSize.w / oSize.h)
  return { ...oDoc, ...oSize, layers: oDoc.layers.map((oLayer) => (oLayer.kind === 'adjust' ? oLayer : { ...oLayer, place: { ...oLayer.place, w: oLayer.place.w * fKeep } })) }
}
/** Shares the page out in another way, and each photo goes along with its cell. What is on top keeps its size. */
export function regrid(oDoc: Doc, oGrid: Grid, oSize: { w: number; h: number } = oDoc): Doc {
  const fWas = aspectOf(oDoc)
  const fAspect = oSize.w / oSize.h
  const mBefore = shapesIn(oDoc)
  const oNew: Doc = { ...oDoc, w: oSize.w, h: oSize.h, grid: oGrid }
  const mAfter = shapesIn(oNew)
  const fKeep = keepFor(fWas, fAspect)
  return {
    ...oNew,
    layers: oDoc.layers.map((oLayer) => {
      if (oLayer.kind === 'adjust') return oLayer
      const oWas = oLayer.kind === 'photo' && oLayer.cell ? mBefore.get(oLayer.cell) : undefined
      const oNow = oLayer.kind === 'photo' && oLayer.cell ? mAfter.get(oLayer.cell) : undefined
      if (oLayer.kind === 'photo' && oNow) return { ...oLayer, place: oWas ? reframe(oLayer.place, oLayer.ratio, boxOf(oWas.points), fWas, boxOf(oNow.points), fAspect) : settled(oLayer.place, oLayer.ratio, boxOf(oNow.points), fAspect) }
      return fKeep === 1 ? oLayer : { ...oLayer, place: { ...oLayer.place, w: oLayer.place.w * fKeep } }
    }),
  }
}
/** How badly photos fit in cells, by how much of them would be cut off. */
const misfit = (aRatios: number[], oOne: Template, fAspect: number): number =>
  oOne.cells.reduce((fSum, aPoints, i) => {
    const { w, h } = boxOf(aPoints)
    // One with slanted sides is for whoever looks for it
    return fSum + Math.abs(Math.log((w * fAspect) / h / (aRatios[i] ?? 1))) ** 1.5 + (Math.abs(areaOf(aPoints) - w * h) > 1e-3 ? 1 : 0)
  }, 0)
/** The template that cuts the least off those photos, in that order. The first ones are preferred: they are the ones most used. */
export const bestFor = (aRatios: number[], fAspect: number): Template => templatesFor(aRatios.length).reduce((oBest, oOne, i, aAll) => (misfit(aRatios, oOne, fAspect) + i * 0.03 < misfit(aRatios, oBest, fAspect) + aAll.indexOf(oBest) * 0.03 ? oOne : oBest))
const shareOut = (aCells: Cell[], { cells: aShapes }: Template): Cell[] => aShapes.map((aPoints, i) => ({ id: aCells[i]?.id ?? newId(), points: aPoints }))
export const wearTemplate = (oDoc: Doc, oTemplate: Template): Doc => (oDoc.grid ? regrid(oDoc, { ...oDoc.grid, cells: shareOut(oDoc.grid.cells, oTemplate) }) : oDoc)

export function newCollage(aPhotos: Ready[], fRatio = 4 / 5): Doc {
  const aSome = aPhotos.slice(0, MOST_CELLS)
  const oTemplate = bestFor(aSome.map(({ ratio }) => ratio), fRatio)
  const oGrid: Grid = { cells: shareOut([], oTemplate), gap: 18, edge: 18, round: 0 }
  const oEmpty: Doc = { ...pageSize(fRatio), ...(aSome.some(({ lively: bLively }) => bLively) && { wide: true }), back: { kind: 'colour', colour: '#ffffff' }, grid: oGrid, layers: [] }
  return aSome.reduce((oDoc, oPhoto, i) => putPhoto(oDoc, oGrid.cells[i].id, oPhoto), oEmpty)
}
/** Puts a photo in a cell. If there was one, the new one takes its light and its filter, and nothing of what was done to its picture. */
export function putPhoto(oDoc: Doc, sCell: string, { picture: sPicture, ratio: fRatio, clip: oClip }: Ready): Doc {
  const oShape = shapesIn(oDoc).get(sCell)
  if (!oShape) return oDoc
  const fAspect = aspectOf(oDoc)
  const oWas = photoAt(oDoc, sCell)
  const sName = oWas && !oWas.clip === !oClip ? oWas.name : freeName(oDoc, oClip ? 'Vídeo' : 'Foto')
  const oNew = { ...photoLayer(sName, sPicture, fRatio), ...(oClip && { clip: oClip }) }
  const oPlace = settled(oNew.place, fRatio, boxOf(oShape.points), fAspect)
  if (oWas) return { ...oDoc, layers: oDoc.layers.map((oLayer) => (oLayer === oWas ? { ...oWas, name: sName, picture: sPicture, clip: oClip, ratio: fRatio, place: oPlace, fixes: undefined, mask: undefined, recipe: { ...oWas.recipe, fix: 0, scan: undefined } } : oLayer)) }
  // With the other photos, under what is on top of all of them
  const sAbove = celled(oDoc).at(-1)?.id
  const oLayer = { ...oNew, cell: sCell, place: oPlace }
  return sAbove ? addLayer(oDoc, oLayer, sAbove) : { ...oDoc, layers: [oLayer, ...oDoc.layers] }
}
/** First into the cells that are empty. If there are not enough, the page is shared out again between all of them. */
export function addPhotos(oDoc: Doc, aPhotos: Ready[]): Doc {
  if (!oDoc.grid) return oDoc
  const aFree = oDoc.grid.cells.filter(({ id: sId }) => !photoAt(oDoc, sId))
  const iMore = Math.min(MOST_CELLS - oDoc.grid.cells.length, Math.max(0, aPhotos.length - aFree.length))
  let oNew = oDoc
  if (iMore) {
    const aRatios = [...oDoc.grid.cells.map(({ id: sId }) => photoAt(oDoc, sId)?.ratio), ...aPhotos.slice(aFree.length).map(({ ratio }) => ratio)].slice(0, oDoc.grid.cells.length + iMore).map((fRatio) => fRatio ?? 1)
    const oTemplate = bestFor(aRatios, aspectOf(oDoc))
    const aCells = shareOut(oDoc.grid.cells, oTemplate)
    oNew = regrid(oDoc, { ...oDoc.grid, cells: aCells })
  }
  const aEmpty = oNew.grid!.cells.filter(({ id: sId }) => !photoAt(oNew, sId))
  return aPhotos.slice(0, aEmpty.length).reduce((oSoFar, oPhoto, i) => putPhoto(oSoFar, aEmpty[i].id, oPhoto), oNew)
}
/** Takes a cell away with its photo. The ones next to it grow or, if they cannot, the page is shared out again. */
export function removeCell(oDoc: Doc, sCell: string): Doc {
  if (!oDoc.grid || oDoc.grid.cells.length < 2) return oDoc
  const oBare = { ...oDoc, layers: oDoc.layers.filter((oLayer) => !(oLayer.kind === 'photo' && oLayer.cell === sCell)) }
  const aLeft = oDoc.grid.cells.filter(({ id: sId }) => sId !== sCell)
  return regrid(oBare, { ...oDoc.grid, cells: dropCell(oDoc.grid.cells, sCell) ?? shareOut(aLeft, bestFor(aLeft.map(({ id: sId }) => photoAt(oDoc, sId)?.ratio ?? 1), aspectOf(oDoc))) })
}
/** The photos of two cells change places. One of them may be empty. */
export function swapCells(oDoc: Doc, sOne: string, sOther: string): Doc {
  const mShapesNow = shapesIn(oDoc)
  const fAspect = aspectOf(oDoc)
  return {
    ...oDoc,
    layers: oDoc.layers.map((oLayer) => {
      if (oLayer.kind !== 'photo' || (oLayer.cell !== sOne && oLayer.cell !== sOther)) return oLayer
      const sTo = oLayer.cell === sOne ? sOther : sOne
      return { ...oLayer, cell: sTo, place: reframe(oLayer.place, oLayer.ratio, boxOf(mShapesNow.get(oLayer.cell)!.points), fAspect, boxOf(mShapesNow.get(sTo)!.points), fAspect) }
    }),
  }
}
export function shuffle(oDoc: Doc, chance: () => number = Math.random): Doc {
  const aCells = (oDoc.grid?.cells ?? []).map(({ id: sId }) => sId)
  let oNew = oDoc
  for (let i = aCells.length - 1; i > 0; i--) {
    const j = Math.floor(chance() * (i + 1))
    if (i !== j) oNew = swapCells(oNew, aCells[i], aCells[j])
  }
  // A page that comes out as it was looks as if nothing had been pressed
  return aCells.length > 1 && aCells.every((sId) => photoAt(oNew, sId)?.id === photoAt(oDoc, sId)?.id) ? swapCells(oNew, aCells[0], aCells[1]) : oNew
}
