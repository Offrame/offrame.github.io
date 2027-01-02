/* How what is on top of a film comes in, goes away and moves while it is there. It is only seen while the film runs: to work on
   something, it is better that it stays still. */

import type { Gesture, GestureId, Layer, LoopId } from '../project/model'

export const GESTURES: { id: GestureId; name: string }[] = [
  { id: 'fade', name: 'Fundido' }, { id: 'pop', name: 'Saltar' }, { id: 'grow', name: 'Crecer' }, { id: 'rise', name: 'Subir' }, { id: 'fall', name: 'Bajar' },
  { id: 'left', name: 'Izquierda' }, { id: 'right', name: 'Derecha' }, { id: 'spin', name: 'Girar' },
]
export const LOOPS: { id: LoopId; name: string }[] = [{ id: 'beat', name: 'Latir' }, { id: 'float', name: 'Flotar' }, { id: 'swing', name: 'Balancear' }]
export const USUAL = 0.4
/** What each thing that is always moving takes to do it once. */
const TURN: Record<LoopId, number> = { beat: 0.9, float: 2.4, swing: 1.8 }

interface Act {
  /** In widths and heights of the page. */
  x: number
  y: number
  size: number
  turn: number
  /** From 0 to 1. */
  seen: number
}
const AT_REST: Act = { x: 0, y: 0, size: 1, turn: 0, seen: 1 }
const slow = (f: number): number => 1 - (1 - f) ** 3
/** It goes a little too far and comes back. */
const springy = (f: number): number => 1 + 2.3 * (f - 1) ** 3 + 1.3 * (f - 1) ** 2
/** With that much of it done, where 1 is that it is already there. */
export function actOf(sKind: GestureId, fDone: number): Act {
  const f = Math.max(0, Math.min(1, fDone))
  const fLeft = 1 - slow(f)
  const oSoft = { ...AT_REST, seen: Math.min(1, f * 1.8) }
  switch (sKind) {
    case 'fade': return { ...AT_REST, seen: f }
    case 'pop': return { ...oSoft, size: Math.max(0.05, springy(f)), seen: Math.min(1, f * 4) }
    case 'grow': return { ...oSoft, size: 1 - fLeft * 0.7 }
    case 'rise': return { ...oSoft, y: fLeft * 0.12 }
    case 'fall': return { ...oSoft, y: -fLeft * 0.12 }
    case 'left': return { ...oSoft, x: fLeft * 0.4 }
    case 'right': return { ...oSoft, x: -fLeft * 0.4 }
    case 'spin': return { ...oSoft, turn: -fLeft * Math.PI * 0.75, size: 1 - fLeft * 0.6 }
  }
}
function loopOf(sKind: LoopId, fTime: number): Act {
  const fWave = Math.sin((fTime / TURN[sKind]) * Math.PI * 2)
  return sKind === 'beat' ? { ...AT_REST, size: 1 + 0.045 * (fWave + 1) } : sKind === 'float' ? { ...AT_REST, y: 0.011 * fWave } : { ...AT_REST, turn: 0.07 * fWave }
}
const shareOf = ({ seconds: fSeconds }: Gesture, fLong: number): number => Math.max(0.01, Math.min(fSeconds, fLong / 2))
/** Something as it is seen that long after it begins, when it is there for `fLong`. */
export function gestured<T extends Layer>(oLayer: T, fTime: number, fLong: number): T {
  const { enter: oEnter, leave: oLeave, loop: sLoop } = oLayer
  if (!oEnter && !oLeave && !sLoop) return oLayer
  const aActs: Act[] = []
  if (oEnter && fTime < shareOf(oEnter, fLong)) aActs.push(actOf(oEnter.kind, fTime / shareOf(oEnter, fLong)))
  if (oLeave && fLong - fTime < shareOf(oLeave, fLong)) {
    // The name says where it goes: what came in by going up, goes on going up
    const oAct = actOf(oLeave.kind, (fLong - fTime) / shareOf(oLeave, fLong))
    aActs.push({ ...oAct, x: -oAct.x, y: -oAct.y, turn: -oAct.turn })
  }
  if (sLoop) aActs.push(loopOf(sLoop, fTime))
  if (!aActs.length) return oLayer
  const oAll = aActs.reduce((oOne, oOther) => ({ x: oOne.x + oOther.x, y: oOne.y + oOther.y, size: oOne.size * oOther.size, turn: oOne.turn + oOther.turn, seen: oOne.seen * oOther.seen }))
  const oSeen = { ...oLayer, opacity: oLayer.opacity * oAll.seen }
  if (!('place' in oLayer)) return oSeen
  const { place: oPlace } = oLayer
  return { ...oSeen, place: { ...oPlace, x: oPlace.x + oAll.x, y: oPlace.y + oAll.y, w: oPlace.w * oAll.size, turn: oPlace.turn + oAll.turn } }
}
