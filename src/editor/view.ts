/* The arithmetic of looking at a document: where it is on the screen, and where on it a finger is. */

import type { Box } from '../engine/recipe'
import { heightOf, type PhotoLayer, type Place } from '../project/model'

export interface Spot {
  x: number
  y: number
}
/** Where the document is on the stage: its corner, and how many points each of its pixels takes. */
export interface Camera extends Spot {
  zoom: number
}
export interface Size {
  w: number
  h: number
}

/** The whole document, centred and as large as it goes. */
export function fitCamera(oDoc: Size, oStage: Size, fAir = 0): Camera {
  const fZoom = Math.min((oStage.w - fAir * 2) / oDoc.w, (oStage.h - fAir * 2) / oDoc.h)
  return { zoom: fZoom, x: (oStage.w - oDoc.w * fZoom) / 2, y: (oStage.h - oDoc.h * fZoom) / 2 }
}
/** The piece of the document that the stage shows. */
export const viewOf = ({ x, y, zoom: fZoom }: Camera, oDoc: Size, oStage: Size): Box => ({ x: -x / (oDoc.w * fZoom), y: -y / (oDoc.h * fZoom), w: oStage.w / (oDoc.w * fZoom), h: oStage.h / (oDoc.h * fZoom) })
export const toDoc = ({ x, y, zoom: fZoom }: Camera, oDoc: Size, oSpot: Spot): Spot => ({ x: (oSpot.x - x) / (oDoc.w * fZoom), y: (oSpot.y - y) / (oDoc.h * fZoom) })
export const toStage = ({ x, y, zoom: fZoom }: Camera, oDoc: Size, oSpot: Spot): Spot => ({ x: x + oSpot.x * oDoc.w * fZoom, y: y + oSpot.y * oDoc.h * fZoom })

const MOST_ZOOM = 8
/** Moves and enlarges around a point, without losing sight of the document. */
export function moveCamera(oCamera: Camera, oDoc: Size, oStage: Size, oFrom: Spot, oTo: Spot, fTimes = 1): Camera {
  const fFit = fitCamera(oDoc, oStage).zoom
  const fZoom = Math.max(fFit * 0.6, Math.min(Math.max(MOST_ZOOM / devicePixelRatio, fFit * 4), oCamera.zoom * fTimes))
  const fReal = fZoom / oCamera.zoom
  return keepInSight({ zoom: fZoom, x: oTo.x - (oFrom.x - oCamera.x) * fReal, y: oTo.y - (oFrom.y - oCamera.y) * fReal }, oDoc, oStage)
}
function keepInSight(oCamera: Camera, oDoc: Size, oStage: Size): Camera {
  const hold = (fStart: number, fLength: number, fRoom: number): number => {
    const fSeen = Math.min(fLength, fRoom) * 0.35
    return Math.min(fRoom - fSeen, Math.max(fSeen - fLength, fStart))
  }
  return { ...oCamera, x: hold(oCamera.x, oDoc.w * oCamera.zoom, oStage.w), y: hold(oCamera.y, oDoc.h * oCamera.zoom, oStage.h) }
}

// ---- Moving layers -----------------------------------------------------------------------------

const QUARTER = Math.PI / 2
/** Turn between -180 and 180 degrees. */
export const tidyTurn = (fTurn: number): number => Math.atan2(Math.sin(fTurn), Math.cos(fTurn))
/** Close to straight, or to a quarter of a turn, it stays there. */
export function snapTurn(fTurn: number, fReach = 0.05): number {
  const fNearest = Math.round(fTurn / QUARTER) * QUARTER
  return tidyTurn(Math.abs(fTurn - fNearest) < fReach ? fNearest : fTurn)
}

/** The size and the turn that two fingers ask for, around the point between them. All in points of the stage. */
export function pinchPlace(oPlace: Place, oDoc: Size, fZoom: number, oFrom: [Spot, Spot], oTo: [Spot, Spot]): Place {
  const spread = ([oOne, oOther]: [Spot, Spot]) => ({ x: oOther.x - oOne.x, y: oOther.y - oOne.y })
  const middle = ([oOne, oOther]: [Spot, Spot]): Spot => ({ x: (oOne.x + oOther.x) / 2, y: (oOne.y + oOther.y) / 2 })
  const oWas = spread(oFrom)
  const oIs = spread(oTo)
  const fTimes = Math.hypot(oIs.x, oIs.y) / Math.max(1, Math.hypot(oWas.x, oWas.y))
  const fWide = Math.max(0.03, Math.min(12, oPlace.w * fTimes))
  const fReal = fWide / oPlace.w
  const fAsked = Math.atan2(oIs.y, oIs.x) - Math.atan2(oWas.y, oWas.x)
  const fTurn = snapTurn(oPlace.turn + fAsked)
  const fTurned = fTurn - oPlace.turn
  const oStart = middle(oFrom)
  const oEnd = middle(oTo)
  // What was under the fingers stays under them
  const fX = oPlace.x * oDoc.w * fZoom - oStart.x
  const fY = oPlace.y * oDoc.h * fZoom - oStart.y
  const fCos = Math.cos(fTurned) * fReal
  const fSin = Math.sin(fTurned) * fReal
  return { ...oPlace, w: fWide, turn: fTurn, x: (oEnd.x + fX * fCos - fY * fSin) / (oDoc.w * fZoom), y: (oEnd.y + fX * fSin + fY * fCos) / (oDoc.h * fZoom) }
}

export interface Guides {
  x?: number
  y?: number
}
/** Brings the centre or the edges of a layer to those of the document when they are almost there. */
export function snapPlace(oLayer: PhotoLayer, oPlace: Place, oDoc: Size, fReach: number): { place: Place; guides: Guides } {
  const fHigh = heightOf({ ...oLayer, place: oPlace }, oDoc.w / oDoc.h)
  const bStraight = Math.abs(Math.sin(oPlace.turn * 2)) < 1e-6
  const bLying = bStraight && Math.abs(Math.sin(oPlace.turn)) > 0.5
  const fHalfX = bLying ? (fHigh * oDoc.h) / oDoc.w / 2 : oPlace.w / 2
  const fHalfY = bLying ? (oPlace.w * oDoc.w) / oDoc.h / 2 : fHigh / 2
  const pull = (fAt: number, fHalf: number, fNear: number): { at: number; guide?: number } => {
    const aGoals = [{ at: 0.5, guide: 0.5 }, ...(bStraight ? [{ at: fHalf, guide: 0 }, { at: 1 - fHalf, guide: 1 }] : [])]
    const oBest = aGoals.reduce((oOne, oOther) => (Math.abs(oOther.at - fAt) < Math.abs(oOne.at - fAt) ? oOther : oOne))
    return Math.abs(oBest.at - fAt) < fNear ? oBest : { at: fAt }
  }
  const oX = pull(oPlace.x, fHalfX, fReach / oDoc.w)
  const oY = pull(oPlace.y, fHalfY, fReach / oDoc.h)
  return { place: { ...oPlace, x: oX.at, y: oY.at }, guides: { x: oX.guide, y: oY.guide } }
}
