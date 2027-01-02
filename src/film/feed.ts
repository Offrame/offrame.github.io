/* The frames of a film in order: of each video only what is used of it, opened a little before its turn and closed after it. */

import type { VideoSample } from 'mediabunny'
import { MovingClip } from '../movie/clips'
import { openClip } from '../project/clips'
import { isMoving, type Clip, type Doc, type Take } from '../project/model'
import { SHAPE } from './shape'
import { RATE, sourceAt, spanOf, SURE } from './strip'

/** Something that moves, and when it is seen. */
export interface Shot {
  id: string
  clip: Clip
  take: Take
  from: number
  to: number
}
/** Past the very instant at which each of its frames begins, so that it is never the one before. */
const PAST = 0.012
export const shotsOf = (oDoc: Doc): Shot[] => oDoc.layers.flatMap((oLayer): Shot[] => {
  if (!isMoving(oLayer) || !oLayer.take || oLayer.hidden) return []
  const { id: sId, clip: oClip, take: oTake, figure: oFigure } = oLayer
  const oSpan = spanOf(oDoc, oLayer)
  return [{ id: sId, clip: oClip, take: oTake, ...oSpan }, ...(oFigure?.alone ? [{ id: sId + SHAPE, clip: oFigure.clip, take: { ...oTake, from: oTake.from - oFigure.from + PAST }, ...oSpan }] : [])]
})
/** Whether what is done to each of those frames is the same. */
export function isSameMend(oOne: Doc, oOther: Doc): boolean {
  const mendsOf = (oDoc: Doc) => oDoc.layers.flatMap((oLayer) => (oLayer.kind === 'photo' && oLayer.clip && oLayer.take ? [oLayer.take.steady, oLayer.take.calm, oLayer.shake, oLayer.figure?.near, oLayer.figure?.track] : []))
  const [aOne, aOther] = [mendsOf(oOne), mendsOf(oOther)]
  return aOne.length === aOther.length && aOne.every((oWhat, i) => oWhat === aOther[i])
}
/** Whether two films would ask for the same frames at the same instants. */
export function isSameFeed(oOne: Doc, oOther: Doc): boolean {
  const [aOne, aOther] = [shotsOf(oOne), shotsOf(oOther)]
  return aOne.length === aOther.length && aOne.every((oShot, i) => ['id', 'from', 'to'].every((sKey) => oShot[sKey as 'id'] === aOther[i][sKey as 'id']) && oShot.clip === aOther[i].clip && oShot.take.from === aOther[i].take.from && oShot.take.speed === aOther[i].take.speed)
}

const HAIR = 1e-3
/** Instants before its turn at which a video is opened. */
const EARLY = Math.round(RATE * 0.8)
type Frames = Map<string, VideoSample>

/** The frames of one video at those instants of it. The first one is asked for at once. */
class Stream {
  private oClip?: MovingClip
  private oFrames?: AsyncGenerator<VideoSample | null, void, unknown>
  private oNext: Promise<VideoSample | null>
  constructor(oShot: Shot, aTimes: number[]) {
    this.oNext = (async () => {
      this.oClip = await MovingClip.open(openClip(oShot.clip), oShot.clip.seconds)
      this.oFrames = this.oClip.frames(aTimes.map((fTime) => Math.max(0, Math.min(oShot.clip.seconds - HAIR, sourceAt(oShot.take, fTime - oShot.from) + SURE))))
      return (await this.oFrames.next()).value ?? null
    })()
    // Whoever asks for it will know; until then, nobody is listening
    this.oNext.catch(() => {})
  }
  async next(): Promise<VideoSample | null> {
    const oFrame = await this.oNext
    this.oNext = this.oFrames!.next().then(({ value: oValue }) => oValue ?? null)
    this.oNext.catch(() => {})
    return oFrame
  }
  async close(): Promise<void> {
    ;(await this.oNext.catch(() => null))?.close()
    await this.oFrames?.return().catch(() => {})
    this.oClip?.close()
  }
}
/** What moves at each of those instants. They are closed as soon as the next ones are asked for. */
export async function* framesOf(oDoc: Doc, aTimes: number[]): AsyncGenerator<Frames, void, unknown> {
  const aShots = shotsOf(oDoc).flatMap((oShot) => {
    const iFirst = aTimes.findIndex((fTime) => fTime >= oShot.from - HAIR)
    const iLast = aTimes.findLastIndex((fTime) => fTime < oShot.to - HAIR)
    return iFirst < 0 || iLast < iFirst ? [] : [{ shot: oShot, first: iFirst, last: iLast }]
  })
  const mStreams = new Map<string, Stream>()
  const aClosing: Promise<void>[] = []
  try {
    for (let i = 0; i < aTimes.length; i++) {
      for (const { shot: oShot, first: iFirst, last: iLast } of aShots)
        if (!mStreams.has(oShot.id) && i >= iFirst - EARLY && i <= iLast) mStreams.set(oShot.id, new Stream(oShot, aTimes.slice(Math.max(i, iFirst), iLast + 1)))
      const aNow = aShots.filter(({ first: iFirst, last: iLast }) => i >= iFirst && i <= iLast)
      // If one of them fails, the frames of the others have to be given back all the same
      const aSteps = await Promise.allSettled(aNow.map(({ shot: { id: sId } }) => mStreams.get(sId)!.next()))
      const mFrames: Frames = new Map()
      aSteps.forEach((oStep, iStep) => oStep.status === 'fulfilled' && oStep.value && mFrames.set(aNow[iStep].shot.id, oStep.value))
      try {
        for (const oStep of aSteps) if (oStep.status === 'rejected') throw oStep.reason
        yield mFrames
      } finally {
        for (const oFrame of mFrames.values()) oFrame.close()
      }
      for (const { shot: { id: sId } } of aNow.filter(({ last: iLast }) => iLast === i)) {
        aClosing.push(mStreams.get(sId)!.close())
        mStreams.delete(sId)
      }
    }
  } finally {
    await Promise.allSettled([...aClosing, ...[...mStreams.values()].map((oStream) => oStream.close())])
  }
}
