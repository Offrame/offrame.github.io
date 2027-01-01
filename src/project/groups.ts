/* Layers that go together. The pile is still one list from back to front: a group is a run of layers with the same mark,
   and what is done to it (hiding it, holding it still, fading it) is kept apart from what each of them has of its own. */

import { CORNERS, follow, ontoDoc, type Box, type Spot } from '../engine/recipe'
import type { Faded } from '../engine/renderer'
import { moveMask } from './crop'
import { aspectOf, copyOf, cornersOf, isPlaced, lookOf, masksPage, newId, tidy, type Doc, type Group, type Layer, type PhotoLayer, type Place } from './model'

export const groupOf = (oDoc: Doc, sGroup?: string): Group | undefined => (sGroup ? oDoc.groups?.find(({ id: sId }) => sId === sGroup) : undefined)
export const membersOf = (oDoc: Doc, sGroup: string): Layer[] => oDoc.layers.filter((oLayer) => oLayer.group === sGroup)
/** Held still by itself or by its group. */
export const isStill = (oDoc: Doc, oLayer: Layer): boolean => oLayer.locked || !!groupOf(oDoc, oLayer.group)?.locked
export const isOut = (oDoc: Doc, oLayer: Layer): boolean => oLayer.hidden || !!groupOf(oDoc, oLayer.group)?.hidden

/** What its group leaves of it, when it is not all. */
export function fadedOf(oDoc: Doc, oLayer?: Layer): Faded | undefined {
  const oGroup = groupOf(oDoc, oLayer?.group)
  return oGroup && oGroup.opacity < 100 ? { id: oGroup.id, share: oGroup.opacity / 100 } : undefined
}
const mSeen = new WeakMap<Doc, Doc>()
/** The same document with what a hidden group hides marked as hidden, for whoever only wants to paint it. */
export function asSeen(oDoc: Doc): Doc {
  if (!oDoc.groups?.some(({ hidden: bHidden }) => bHidden)) return oDoc
  const oKnown = mSeen.get(oDoc)
  if (oKnown) return oKnown
  const oNew = { ...oDoc, layers: oDoc.layers.map((oLayer) => (!oLayer.hidden && isOut(oDoc, oLayer) ? { ...oLayer, hidden: true } : oLayer)) }
  mSeen.set(oDoc, oNew)
  return oNew
}

export const changeGroup = (oDoc: Doc, sGroup: string, oChange: Partial<Omit<Group, 'id'>>): Doc => ({ ...oDoc, groups: oDoc.groups?.map((oOne) => (oOne.id === sGroup ? { ...oOne, ...oChange } : oOne)) })
const without = (oLayer: Layer): Layer => {
  const { group: _, ...oRest } = oLayer
  return oRest as Layer
}
const inGroup = (oLayer: Layer, sGroup?: string): Layer => (oLayer.group === sGroup ? oLayer : sGroup ? { ...oLayer, group: sGroup } : without(oLayer))

export function freeGroupName(oDoc: Doc): string {
  const aTaken = new Set(oDoc.groups?.map(({ name: sName }) => sName))
  let iNumber = 1
  while (aTaken.has(iNumber > 1 ? `Grupo ${iNumber}` : 'Grupo')) iNumber++
  return iNumber > 1 ? `Grupo ${iNumber}` : 'Grupo'
}
/** A photo of a collage belongs to its cell, and goes with the page. */
export const canJoin = (oLayer: Layer): boolean => !(oLayer.kind === 'photo' && oLayer.cell)

/** Where the one in front of some layers would go without them: never in the middle of a group that is left behind. */
function spotFor(oDoc: Doc, aIds: string[]): { rest: Layer[]; at: number } {
  const aRest = oDoc.layers.filter(({ id: sId }) => !aIds.includes(sId))
  const iFront = oDoc.layers.findLastIndex(({ id: sId }) => aIds.includes(sId))
  let iAt = oDoc.layers.slice(0, iFront).filter(({ id: sId }) => !aIds.includes(sId)).length
  while (iAt > 0 && iAt < aRest.length && aRest[iAt].group && aRest[iAt].group === aRest[iAt - 1].group) iAt++
  return { rest: aRest, at: iAt }
}
export function gather(oDoc: Doc, aIds: string[], sName = freeGroupName(oDoc)): { doc: Doc; group: Group } {
  const oGroup: Group = { id: newId(), name: sName, hidden: false, locked: false, opacity: 100 }
  const { rest: aRest, at: iAt } = spotFor(oDoc, aIds)
  const aOwn = oDoc.layers.filter(({ id: sId }) => aIds.includes(sId)).map((oLayer) => inGroup(oLayer, oGroup.id))
  return { doc: tidy({ ...oDoc, groups: [...(oDoc.groups ?? []), oGroup], layers: [...aRest.slice(0, iAt), ...aOwn, ...aRest.slice(iAt)] }), group: oGroup }
}
/** Each one goes on its own, with what the group had done to it. */
export function scatter(oDoc: Doc, sGroup: string): Doc {
  const oGroup = groupOf(oDoc, sGroup)
  if (!oGroup) return oDoc
  return tidy({ ...oDoc, layers: oDoc.layers.map((oLayer) => (oLayer.group === sGroup ? { ...without(oLayer), hidden: oLayer.hidden || oGroup.hidden, locked: oLayer.locked || oGroup.locked, opacity: Math.round((oLayer.opacity * oGroup.opacity) / 100) } : oLayer)) })
}
export const removeGroup = (oDoc: Doc, sGroup: string): Doc => tidy({ ...oDoc, layers: oDoc.layers.filter((oLayer) => oLayer.group !== sGroup) })
export function copyGroup(oDoc: Doc, sGroup: string): { doc: Doc; group: Group } | null {
  const oWas = groupOf(oDoc, sGroup)
  if (!oWas) return null
  const oGroup: Group = { ...oWas, id: newId(), name: `${oWas.name.replace(/ copia( \d+)?$/, '')} copia`, locked: false }
  const iFront = oDoc.layers.findLastIndex((oLayer) => oLayer.group === sGroup)
  // All of them a little to one side, and not each from the next
  const aCopies = membersOf(oDoc, sGroup).map((oLayer) => ({ ...copyOf(oLayer), name: oLayer.name, group: oGroup.id, ...(isPlaced(oLayer) && { place: oLayer.place }) }) as Layer)
  const oNew: Doc = { ...oDoc, groups: [...oDoc.groups!, oGroup], layers: [...oDoc.layers.slice(0, iFront + 1), ...aCopies, ...oDoc.layers.slice(iFront + 1)] }
  return { doc: shiftGroup(oNew, oGroup.id, { from: { x: 0, y: 0 }, to: { x: 0.03, y: 0.03 }, times: 1, turn: 0 }), group: oGroup }
}
/** Puts one layer where some others were. */
export function replaceLayers(oDoc: Doc, aIds: string[], oNew: Layer): Doc {
  const aGroups = new Set(oDoc.layers.filter(({ id: sId }) => aIds.includes(sId)).map(({ group: sGroup }) => sGroup))
  const [sGroup] = aGroups
  // If some are left in their group, the new one stays with them
  const bStays = aGroups.size === 1 && !!sGroup && membersOf(oDoc, sGroup).some(({ id: sId }) => !aIds.includes(sId))
  const aRest = oDoc.layers.filter(({ id: sId }) => !aIds.includes(sId))
  const iFront = oDoc.layers.findLastIndex(({ id: sId }) => aIds.includes(sId))
  const iAt = bStays ? oDoc.layers.slice(0, iFront).filter(({ id: sId }) => !aIds.includes(sId)).length : spotFor(oDoc, aIds).at
  return tidy({ ...oDoc, layers: [...aRest.slice(0, iAt), inGroup(oNew, bStays ? sGroup : undefined), ...aRest.slice(iAt)] })
}

// ---- Moving all of them --------------------------------------------------------------------------

/** What is at `from` goes to `to`, and everything around it grows and turns. In fractions of the page. */
export interface Shift {
  from: Spot
  to: Spot
  times: number
  turn: number
}
export function shiftGroup(oDoc: Doc, sGroup: string, { from: oFrom, to: oTo, times: fTimes, turn: fTurn }: Shift): Doc {
  const fAspect = aspectOf(oDoc)
  const fCos = Math.cos(fTurn) * fTimes
  const fSin = Math.sin(fTurn) * fTimes
  const move = (x: number, y: number): Spot => {
    const fX = (x - oFrom.x) * fAspect
    const fY = y - oFrom.y
    return { x: oTo.x + (fX * fCos - fY * fSin) / fAspect, y: oTo.y + fX * fSin + fY * fCos }
  }
  const moved = (oLayer: Layer): Layer => {
    if (oLayer.group !== sGroup) return oLayer
    // What hides it is part of what is moved: nothing changes between the ones that go together
    const oMask = oLayer.mask && masksPage(oLayer) ? { mask: moveMask(oLayer.mask, move, fTimes) } : {}
    if (!isPlaced(oLayer)) return { ...oLayer, ...oMask }
    const { place: oWas } = oLayer
    return { ...oLayer, ...oMask, place: { ...oWas, ...move(oWas.x, oWas.y), w: oWas.w * fTimes, turn: Math.atan2(Math.sin(oWas.turn + fTurn), Math.cos(oWas.turn + fTurn)) } }
  }
  return { ...oDoc, layers: oDoc.layers.map(moved) }
}
export const shiftBetween = (oWas: Place, oIs: Place): Shift => ({ from: { x: oWas.x, y: oWas.y }, to: { x: oIs.x, y: oIs.y }, times: oIs.w / oWas.w, turn: oIs.turn - oWas.turn })
/** The box that holds some layers, in fractions of the page. With `bAll`, also what sticks out of their frames, such as a shadow. */
export function boxAround(oDoc: Doc, aLayers: Layer[], bAll = false): Box | null {
  const fAspect = aspectOf(oDoc)
  const aSpots = aLayers.filter(isPlaced).flatMap((oLayer) => {
    if (!bAll) return cornersOf(oLayer, fAspect)
    const oPath = ontoDoc(lookOf(oLayer, fAspect), fAspect)
    return CORNERS.map(([fX, fY]) => follow(oPath, fX, fY))
  })
  if (!aSpots.length) return null
  const aX = aSpots.map(({ x }) => x)
  const aY = aSpots.map(({ y }) => y)
  const [x, y] = [Math.min(...aX), Math.min(...aY)]
  return { x, y, w: Math.max(...aX) - x, h: Math.max(...aY) - y }
}
/** A group as if it were one picture, so that it is held, moved and turned with the same hands as any other. */
export function handleOf(oDoc: Doc, sGroup: string): PhotoLayer | null {
  const oGroup = groupOf(oDoc, sGroup)
  const oBox = oGroup && boxAround(oDoc, membersOf(oDoc, sGroup).filter((oLayer) => !isOut(oDoc, oLayer)))
  if (!oGroup || !oBox || !oBox.w || !oBox.h) return null
  const { id: sId, name: sName, hidden: bHidden, locked: bLocked, opacity: iOpacity } = oGroup
  return { id: sId, name: sName, hidden: bHidden, locked: bLocked, opacity: iOpacity, kind: 'photo', picture: '', blend: 'normal', recipe: {} as PhotoLayer['recipe'], ratio: (oBox.w * aspectOf(oDoc)) / oBox.h, place: { x: oBox.x + oBox.w / 2, y: oBox.y + oBox.h / 2, w: oBox.w, turn: 0, flipX: false, flipY: false } }
}

// ---- As they are laid out ------------------------------------------------------------------------

/** What is seen in the panel, from front to back. Of a group that is open, each of its layers and where it ends. */
export type Tile = { kind: 'layer'; key: string; layer: Layer; inside?: string } | { kind: 'group'; key: string; group: Group; layers: Layer[]; open: boolean } | { kind: 'end'; key: string; group: Group }
export function tilesOf(oDoc: Doc, sOpen = ''): Tile[] {
  const aTiles: Tile[] = []
  const aFront = [...oDoc.layers].reverse()
  aFront.forEach((oLayer, i) => {
    const oGroup = groupOf(oDoc, oLayer.group)
    if (!oGroup) return aTiles.push({ kind: 'layer', key: oLayer.id, layer: oLayer })
    const bOpen = oGroup.id === sOpen
    if (aFront[i - 1]?.group !== oGroup.id) aTiles.push({ kind: 'group', key: oGroup.id, group: oGroup, layers: membersOf(oDoc, oGroup.id).reverse(), open: bOpen })
    if (!bOpen) return
    aTiles.push({ kind: 'layer', key: oLayer.id, layer: oLayer, inside: oGroup.id })
    if (aFront[i + 1]?.group !== oGroup.id) aTiles.push({ kind: 'end', key: `end ${oGroup.id}`, group: oGroup })
  })
  return aTiles
}
/** The document with its layers as they have been left in the panel. */
export function docFrom(oDoc: Doc, aTiles: Tile[]): Doc {
  const aFront: Layer[] = []
  let sInside: string | undefined
  for (const oTile of aTiles) {
    if (oTile.kind === 'group') {
      if (oTile.open) sInside = oTile.group.id
      else aFront.push(...oTile.layers)
    } else if (oTile.kind === 'end') sInside = undefined
    else aFront.push(inGroup(oTile.layer, canJoin(oTile.layer) ? sInside : undefined))
  }
  const aLayers = aFront.reverse()
  return aLayers.every((oLayer, i) => oLayer === oDoc.layers[i]) ? oDoc : tidy({ ...oDoc, layers: aLayers })
}
/** Takes one out and puts it in the gap `iGap` of the others. A group does not go into another. */
export function moveTile(aTiles: Tile[], sKey: string, iGap: number): Tile[] {
  const oHeld = aTiles.find(({ key: sOwn }) => sOwn === sKey)
  if (!oHeld || oHeld.kind === 'end') return aTiles
  const aRest = aTiles.filter((oTile) => oTile !== oHeld)
  let iAt = Math.max(0, Math.min(aRest.length, iGap))
  const bWhole = oHeld.kind === 'group' || !canJoin(oHeld.layer)
  while (bWhole && iAt < aRest.length && ((aRest[iAt].kind === 'layer' && (aRest[iAt] as { inside?: string }).inside) || aRest[iAt].kind === 'end')) iAt++
  return [...aRest.slice(0, iAt), oHeld, ...aRest.slice(iAt)]
}
