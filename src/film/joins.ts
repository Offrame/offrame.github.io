/* How a piece of a film takes the place of the one before. Each way says what happens to the page of each of them, with what
   is behind included, when a share of the change has gone by. */

import { rect, type Shape } from '../collage/grid'
import { WHOLE, type Box } from '../engine/recipe'
import type { Cover, Drawn, Look } from '../engine/renderer'
import { SILENT } from '../engine/tone'
import type { JoinId } from '../project/model'

export const JOINS: { id: JoinId; name: string }[] = [
  { id: 'fade', name: 'Fundido' }, { id: 'black', name: 'A negro' }, { id: 'white', name: 'A blanco' }, { id: 'blur', name: 'Desenfoque' }, { id: 'left', name: 'Empujar' }, { id: 'right', name: 'Atrás' },
  { id: 'up', name: 'Subir' }, { id: 'down', name: 'Bajar' }, { id: 'cover', name: 'Tapar' }, { id: 'wipe', name: 'Cortinilla' }, { id: 'circle', name: 'Círculo' }, { id: 'zoom', name: 'Acercar' }, { id: 'spin', name: 'Giro' }, { id: 'mosaic', name: 'Mosaico' },
]

/** What is done to a whole page. Distances are in pages, and the size and the turn are around its middle. */
export interface Act {
  /** How much of it is seen, from 0 to 1. */
  share: number
  x: number
  y: number
  size: number
  turn: number
  clip?: Shape
}
const STILL: Act = { share: 1, x: 0, y: 0, size: 1, turn: 0 }
const act = (oOwn: Partial<Act>): Act => ({ ...STILL, ...oOwn })
const hold = (fShare: number): number => Math.max(0, Math.min(1, fShare))
/** Slow at both ends, as something that weighs. */
const ease = (fShare: number): number => (fShare < 0.5 ? 4 * fShare ** 3 : 1 - (-2 * fShare + 2) ** 3 / 2)
const shape = (aPoints: number[], fRound = 0): Shape => ({ points: aPoints, round: fRound })

export interface Acts {
  was: Act
  is: Act
  /** A page of one colour under them. */
  paper?: '#000000' | '#ffffff'
  /** What is done to everything at once. */
  over?: Cover
}
export function actsOf(sKind: JoinId, fShare: number, fAspect: number): Acts {
  const fEased = ease(fShare)
  // There and back: nothing at the ends and all of it in the middle
  const fPeak = Math.sin(fShare * Math.PI)
  const fLate = hold((fShare - 0.3) / 0.4)
  switch (sKind) {
    case 'black':
    case 'white':
      return { was: act({ share: hold(1 - fShare * 2) }), is: act({ share: hold(fShare * 2 - 1) }), paper: sKind === 'black' ? '#000000' : '#ffffff' }
    case 'left':
      return { was: act({ x: -fEased }), is: act({ x: 1 - fEased }) }
    case 'right':
      return { was: act({ x: fEased }), is: act({ x: fEased - 1 }) }
    case 'up':
      return { was: act({ y: -fEased }), is: act({ y: 1 - fEased }) }
    case 'down':
      return { was: act({ y: fEased }), is: act({ y: fEased - 1 }) }
    case 'cover':
      return { was: act({ x: -0.25 * fEased }), is: act({ x: 1 - fEased }) }
    case 'wipe':
      return { was: STILL, is: act({ clip: shape(rect((1 - fEased) * fAspect, -0.1, fAspect * fEased + 0.1, 1.2)) }) }
    case 'circle': {
      const fRound = Math.max(0.001, (Math.hypot(fAspect, 1) / 2) * 1.02 * fEased)
      return { was: STILL, is: act({ clip: shape(rect(fAspect / 2 - fRound - 0.002, 0.498 - fRound, fRound * 2 + 0.004, fRound * 2 + 0.004), fRound) }) }
    }
    case 'zoom':
      return { was: act({ size: 1 + 0.9 * fEased }), is: act({ share: fLate, size: 1 + 0.5 * (1 - fEased) * (1 - fEased) }) }
    case 'spin':
      return { was: act({ turn: 1.1 * fEased, size: 1 + 0.7 * fEased }), is: act({ share: fLate, turn: -1.1 * (1 - fEased), size: 1 + 0.7 * (1 - fEased) }) }
    case 'blur':
      return { was: STILL, is: act({ share: fLate }), over: { kind: 'blur', size: 130 * fPeak, colour: '#000000' } }
    case 'mosaic':
      return { was: STILL, is: act({ share: hold((fShare - 0.4) / 0.2) }), over: { kind: 'mosaic', size: 120 * fPeak - 10, colour: '#000000' } }
    default:
      return { was: STILL, is: act({ share: fShare }) }
  }
}

// ---- The pile ----------------------------------------------------------------------------------

/** The look of something on a page to which that is done. */
function acted(oLook: Look, { x: fX, y: fY, size: fSize, turn: fTurn, clip: oClip }: Act, fAspect: number): Look {
  if (!fX && !fY && fSize === 1 && !fTurn && !oClip) return oLook
  const { x, y, w, h }: Box = oLook.box
  // Around the middle of the page, in heights of it, so that turning does not pull it out of shape
  const [fAway, fDown] = [(x + w / 2 - 0.5) * fAspect, y + h / 2 - 0.5]
  const fMiddleX = 0.5 + fX + ((fAway * Math.cos(fTurn) - fDown * Math.sin(fTurn)) * fSize) / fAspect
  const fMiddleY = 0.5 + fY + (fAway * Math.sin(fTurn) + fDown * Math.cos(fTurn)) * fSize
  return { ...oLook, box: { x: fMiddleX - (w * fSize) / 2, y: fMiddleY - (h * fSize) / 2, w: w * fSize, h: h * fSize }, turn: (oLook.turn ?? 0) + fTurn, ...(oLook.deep && { deep: oLook.deep * fSize }), ...(oClip && { clip: oClip }) }
}
const plain = (oBox: Box = WHOLE): Look => ({ box: oBox, opacity: 1, blend: 'normal', tone: SILENT })
const covering = (oCover: Cover): Drawn => ({ look: { ...plain(), cover: oCover } })

export interface PageOf {
  drawn: Drawn
  /** Its size on the page, to put it behind itself. */
  ratio: number
}
export interface Back {
  texture?: WebGLTexture
  /** Each piece is behind itself, out of focus: how much. */
  self?: number
}
/** From back to front, what there is under everything that goes on top: the pieces that are seen, each on its page, and the
    change that there may be from one to the other. */
export function pileUp(aPages: PageOf[], oBack: Back, fAspect: number, oNow: { kind: JoinId; share: number } | undefined, paper: (sColour: string) => WebGLTexture): Drawn[] {
  const pageOf = ({ drawn: oDrawn, ratio: fRatio }: PageOf): Drawn[] => {
    const aBehind: Drawn[] = oBack.texture ? [{ texture: oBack.texture, look: plain() }] : []
    if (oBack.self === undefined || !oDrawn.texture) return [...aBehind, oDrawn]
    const fWide = Math.max(1, fRatio / fAspect) * 1.06
    const fHigh = (fWide * fAspect) / fRatio
    return [...aBehind, { texture: oDrawn.texture, around: oDrawn.around, look: { ...plain({ x: 0.5 - fWide / 2, y: 0.5 - fHigh / 2, w: fWide, h: fHigh }), tone: oDrawn.look.tone } }, covering({ kind: 'blur', size: oBack.self, colour: '#000000' }), oDrawn]
  }
  if (!oNow || aPages.length < 2) return aPages.flatMap(pageOf)
  const { was: oWas, is: oIs, paper: sPaper, over: oOver } = actsOf(oNow.kind, oNow.share, fAspect)
  const done = (oPage: PageOf, oAct: Act, sId: string): Drawn[] => (oAct.share ? pageOf(oPage).map((oDrawn) => ({ ...oDrawn, look: acted(oDrawn.look, oAct, fAspect), ...(oAct.share < 1 && { faded: { id: sId, share: oAct.share } }) })) : [])
  return [...(sPaper ? [{ texture: paper(sPaper), look: plain() }] : []), ...done(aPages[0], oWas, 'was'), ...done(aPages[1], oIs, 'is'), ...(oOver && oOver.size > 1 ? [covering(oOver)] : [])]
}
