/* Moves a film in the editor: it goes to an instant of it, or lets it run with its sound. The sound sets the pace, as in a
   collage: an instant that is late is not shown, and if they go too far apart it goes on from where the sound is. */

import { ref, shallowRef, watch, type ShallowRef } from 'vue'
import type { Preview } from '../editor/preview'
import { pause } from '../movie/speaker'
import { isMoving, type Doc, type PhotoLayer } from '../project/model'
import type { Session } from '../project/session'
import { Mixer } from './mixer'
import { filmSeconds, lastInstant, onGrid, RATE, seenAt, slotsOf } from './strip'
import { framesOf, isSameFeed, isSameMend } from './feed'
import { voicesOf } from './voices'

const LATE = 0.07
const LOST = 0.8
const same = (oOne: unknown, oOther: unknown): boolean => JSON.stringify(oOne) === JSON.stringify(oOther)

export class Deck {
  /** Where the line is, which while it runs goes ahead of what is being edited. */
  readonly time = shallowRef(0)
  readonly playing = ref(false)
  private oMixer?: Mixer
  private iRun = 0
  private fWanted = -1
  private bSeeking = false
  private bClosed = false
  private fUntil = Infinity
  private aStops: (() => void)[] = []
  constructor(private oSession: Session, private oPreview: ShallowRef<Preview | null>, private failed: (oError: unknown) => void) {
    this.time.value = oSession.time.value
    // A stage that is new has nothing to show yet, and neither has a film in which the frames are others
    this.aStops.push(watch(oPreview, (oNew) => oNew && void this.refresh()))
    this.aStops.push(watch(oSession.whole, (oIs, oWas) => this.changed(oIs, oWas), { flush: 'sync' }))
  }
  private changed(oIs: Doc, oWas: Doc): void {
    const bSound = !same(voicesOf(oIs), voicesOf(oWas))
    const bFrames = !isSameFeed(oIs, oWas) || filmSeconds(oIs) !== filmSeconds(oWas)
    if (this.playing.value && (bSound || bFrames)) void this.play(this.fUntil)
    else if (!this.playing.value && bFrames) {
      this.time.value = this.oSession.time.value
      void this.refresh()
    } else if (!this.playing.value && !isSameMend(oIs, oWas)) void this.refresh()
  }

  /** Goes to an instant. The finger goes faster than the videos can be opened: only where it is now matters. */
  seek(fTime: number): void {
    this.pause()
    const fHeld = Math.max(0, Math.min(lastInstant(this.oSession.whole.value), fTime))
    this.time.value = fHeld
    this.oSession.look(onGrid(fHeld))
    void this.refresh()
  }
  /** Brings the frames of the instant that is being looked at. */
  async refresh(): Promise<void> {
    this.fWanted = this.oSession.time.value
    if (this.bSeeking) return
    this.bSeeking = true
    try {
      while (this.fWanted >= 0 && !this.bClosed && !this.playing.value) {
        const fNow = this.fWanted
        this.fWanted = -1
        const { value: oDoc } = this.oSession.whole
        for await (const mFrames of framesOf(oDoc, [fNow])) {
          // What has been edited while they came is what is shown
          const oSeen = seenAt(this.oSession.whole.value, this.oSession.time.value)
          if (!this.playing.value) this.oPreview.value?.showFrame(oSeen, mFrames)
        }
      }
    } catch (oError) {
      if (!this.bClosed) this.failed(oError)
    } finally {
      this.bSeeking = false
    }
  }

  toggle(): void {
    if (this.playing.value) this.stop()
    else void this.play()
  }
  /** Right after a touch, so that the phone lets it be heard. */
  async play(fUntil = Infinity): Promise<void> {
    const iRun = ++this.iRun
    this.oMixer?.hush()
    const oDoc = this.oSession.whole.value
    const fEnd = filmSeconds(oDoc)
    this.fUntil = fUntil
    // At the end, it begins again
    const fFrom = this.time.value >= lastInstant(oDoc) - 1e-3 ? 0 : onGrid(this.time.value)
    this.playing.value = true
    const aVoices = voicesOf(oDoc)
    try {
      if (aVoices.length) this.oMixer ??= new Mixer()
      const oMixer = aVoices.length && (await this.oMixer?.wake()) ? this.oMixer : undefined
      const now = oMixer ? oMixer.now : () => performance.now() / 1000
      if (iRun !== this.iRun) return
      const iLast = Math.round(Math.min(fEnd, fUntil) * RATE)
      const aTimes = Array.from({ length: Math.max(1, iLast - Math.round(fFrom * RATE)) }, (_, i) => onGrid(fFrom + i / RATE))
      let fStart = 0
      let iShown = 0
      let iSkipped = 0
      for await (const mFrames of framesOf(oDoc, aTimes)) {
        if (iRun !== this.iRun) return
        const fTime = aTimes[iShown]
        // What is edited while it runs is seen at once
        const show = (): void => this.oPreview.value?.showFrame(seenAt(this.oSession.whole.value, fTime, true), mFrames)
        if (!iShown) {
          show()
          fStart = oMixer ? oMixer.soon() : now()
          oMixer?.play(aVoices, fFrom, fStart, this.failed)
        }
        if (!(iShown % RATE)) this.warm(oDoc, fTime)
        const fDue = fStart + iShown / RATE
        // The chip shows it when the screen is next painted: until then there is nothing to do
        while (fDue - now() > 0.004 && iRun === this.iRun) await pause(Math.max(0.001, fDue - now() - 0.003))
        if (iRun !== this.iRun) return
        const fLate = now() - fDue
        if (fLate < LATE || iSkipped > 3) {
          if (iShown) show()
          iSkipped = 0
        } else iSkipped++
        this.time.value = fTime
        iShown++
        if (fLate > LOST) {
          this.time.value = Math.min(lastInstant(oDoc), onGrid(fFrom + now() - fStart + 0.3))
          return void this.play(fUntil)
        }
      }
      if (iRun === this.iRun) this.stop()
    } catch (oError) {
      if (iRun !== this.iRun || this.bClosed) return
      this.stop()
      this.failed(oError)
    }
  }
  /** The photos that are going to be seen in the next seconds. */
  private warm(oDoc: Doc, fTime: number): void {
    for (const { piece: oPiece, from: fFrom } of slotsOf(oDoc)) if (!isMoving(oPiece) && fFrom > fTime && fFrom < fTime + 3) this.oPreview.value?.warm(oPiece as PhotoLayer)
  }
  /** Without going back to what is being edited. */
  private pause(): void {
    this.iRun++
    this.playing.value = false
    this.oMixer?.hush()
  }
  /** It stays at the instant at which it was. */
  stop(): void {
    if (!this.playing.value) return
    this.pause()
    this.oSession.look(onGrid(this.time.value))
    this.time.value = this.oSession.time.value
    void this.refresh()
  }
  close(): void {
    this.bClosed = true
    this.pause()
    this.aStops.forEach((stop) => stop())
    this.oMixer?.close()
  }
}
