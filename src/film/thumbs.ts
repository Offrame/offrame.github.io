/* The small pictures of the line of time, and how loud each sound is as it goes by. They are asked for while drawing: what there
   is not yet is got ready one after another, and whoever draws is told when there is something new. */

import { MovingClip, Track } from '../movie/clips'
import { openClip } from '../project/clips'
import { openPhoto } from '../project/photos'
import type { Clip } from '../project/model'

/** In dots. On the screen they are half as high or less. */
const HIGH = 112
/** Between one picture of a video and the next, in seconds of it. */
const STEPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32]
const MOST = 700
/** How many times a second it is measured how loud a sound is. */
export const PEAKS = 20

/** What a piece is a picture of. */
interface Piece {
  picture: string
  clip?: Clip
}
type Small = OffscreenCanvas
export class Thumbs {
  private mVideos = new Map<string, Map<number, Small>>()
  private mPhotos = new Map<string, Small | null>()
  private mWaves = new Map<string, Float32Array>()
  private aWanted: { clip: Clip; at: number; key: string }[] = []
  private oOpen?: { name: string; clip: MovingClip }
  private bWorking = false
  private bClosed = false
  constructor(private ready: () => void) {}

  /** What a piece shows at an instant of its video or, until it is ready, the nearest thing that there is. `fApart` is how many
      seconds of it there are between this picture and the next. */
  at({ picture: sPicture, clip: oClip }: Piece, fTime: number, fApart: number): Small | undefined {
    if (!oClip) return this.photo(sPicture)
    const [sName] = oClip.parts
    const fStep = STEPS.findLast((fOne) => fOne <= fApart) ?? STEPS[0]
    const fAt = Math.min(Math.floor(fTime / fStep) * fStep, Math.max(0, oClip.seconds - 0.05))
    let mOwn = this.mVideos.get(sName)
    if (!mOwn) this.mVideos.set(sName, (mOwn = new Map()))
    const oHas = mOwn.get(fAt)
    if (oHas) return oHas
    const sKey = `${sName} ${fAt}`
    if (!this.aWanted.some(({ key: sOne }) => sOne === sKey)) this.aWanted.push({ clip: oClip, at: fAt, key: sKey })
    void this.work()
    let [oNear, fFar]: [Small | undefined, number] = [undefined, Infinity]
    for (const [fOther, oSmall] of mOwn) if (Math.abs(fOther - fAt) < fFar) [oNear, fFar] = [oSmall, Math.abs(fOther - fAt)]
    return oNear
  }
  private photo(sPicture: string): Small | undefined {
    if (!this.mPhotos.has(sPicture)) {
      this.mPhotos.set(sPicture, null)
      void openPhoto(sPicture).then((oBitmap) => {
        this.mPhotos.set(sPicture, smallOf(oBitmap.width / oBitmap.height, (oPen, w, h) => oPen.drawImage(oBitmap, 0, 0, w, h)))
        oBitmap.close()
        if (!this.bClosed) this.ready()
      }, () => {})
    }
    return this.mPhotos.get(sPicture) ?? undefined
  }
  /** What was asked for last is what is being looked at now. */
  private async work(): Promise<void> {
    if (this.bWorking) return
    this.bWorking = true
    try {
      while (this.aWanted.length && !this.bClosed) {
        const { clip: oClip, at: fAt } = this.aWanted.pop()!
        if (this.aWanted.length > 60) this.aWanted.splice(0, this.aWanted.length - 60)
        const [sName] = oClip.parts
        if (this.oOpen?.name !== sName) {
          this.oOpen?.clip.close()
          this.oOpen = undefined
          this.oOpen = { name: sName, clip: await MovingClip.open(openClip(oClip), oClip.seconds) }
        }
        const fWhole = await this.oOpen.clip.wholeBefore(fAt)
        for await (const oFrame of this.oOpen.clip.frames([fWhole])) {
          if (!oFrame) continue
          const mOwn = this.mVideos.get(sName)!
          mOwn.set(fAt, smallOf(oFrame.displayWidth / oFrame.displayHeight, (oPen, w, h) => oFrame.draw(oPen, 0, 0, w, h)))
          oFrame.close()
          if (mOwn.size > MOST) mOwn.delete(mOwn.keys().next().value!)
        }
        if (!this.bClosed) this.ready()
      }
    } catch {
      // Without its small pictures, a film can be edited all the same
      this.aWanted = []
    } finally {
      this.bWorking = false
      if (!this.aWanted.length) this.rest()
    }
  }
  /** A video that is open and that nobody asks for takes up memory. */
  private rest(): void {
    this.oOpen?.clip.close()
    this.oOpen = undefined
  }
  /** From 0 to 1, how loud a sound is at each twentieth of a second. */
  wave(oClip: Clip): Float32Array | undefined {
    const [sName] = oClip.parts
    const aKnown = this.mWaves.get(sName)
    if (aKnown) return aKnown
    const aPeaks = new Float32Array(Math.ceil(oClip.seconds * PEAKS) + 1)
    this.mWaves.set(sName, aPeaks)
    void (async () => {
      const oTrack = await Track.open(openClip(oClip), oClip.seconds)
      if (!oTrack) return
      try {
        let iSome = 0
        for await (const { buffer: oBuffer, at: fAt } of oTrack.stretch(0, oClip.seconds)) {
          if (this.bClosed) return
          const aSound = oBuffer.getChannelData(0)
          for (let i = 0; i < aSound.length; i += 8) {
            const iPeak = Math.floor((fAt + i / oBuffer.sampleRate) * PEAKS)
            if (iPeak >= 0 && iPeak < aPeaks.length) aPeaks[iPeak] = Math.max(aPeaks[iPeak], Math.abs(aSound[i]))
          }
          if (!(++iSome % 40)) this.ready()
        }
        this.ready()
      } finally {
        oTrack.close()
      }
    })().catch(() => {})
    return aPeaks
  }
  close(): void {
    this.bClosed = true
    this.aWanted = []
    if (!this.bWorking) this.rest()
  }
}
function smallOf(fRatio: number, paint: (oPen: OffscreenCanvasRenderingContext2D, w: number, h: number) => void): Small {
  const oSmall = new OffscreenCanvas(Math.max(1, Math.round(HIGH * Math.min(4, fRatio))), HIGH)
  const oPen = oSmall.getContext('2d', { alpha: false })!
  oPen.imageSmoothingQuality = 'high'
  paint(oPen, oSmall.width, oSmall.height)
  return oSmall
}
