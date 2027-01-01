/* Shows a project in movement with its sound. The sound sets the pace: an instant that is late is not shown, and if they
   go too far apart it goes on from where the sound is. */

import { openClip } from '../project/clips'
import type { Clip } from '../project/model'
import type { Track } from './clips'
import { RATE } from './pace'
import type { Scene } from './scene'

const LATE = 0.07
const LOST = 0.8
/** How much sound is got ready, in seconds. */
const AHEAD = 1.5
const pause = (fSeconds: number): Promise<void> => new Promise((fnDone) => setTimeout(fnDone, fSeconds * 1000))

/** What is heard, tied to the clock of the sound card. It has to be made right after a touch, or the phone keeps it silent. */
class Voice {
  private oContext = new AudioContext()
  private aSources = new Set<AudioBufferSourceNode>()
  private iRun = 0
  constructor() {
    // Without this, an iPhone with the silent switch on plays nothing
    const oSession = (navigator as { audioSession?: { type: string } }).audioSession
    if (oSession) oSession.type = 'playback'
  }
  async wake(): Promise<boolean> {
    await Promise.race([this.oContext.resume(), pause(0.4)])
    return this.oContext.state === 'running'
  }
  /** What is being heard now, which with wireless earphones is not what has just been sent. */
  now = (): number => this.oContext.currentTime - (this.oContext.outputLatency || 0)
  /** The first instant at which something that is sent now can begin. */
  soon = (): number => this.oContext.currentTime + 0.06
  async play(oTrack: Track, fStart: number, fFrom: number, fTotal: number): Promise<void> {
    const iRun = ++this.iRun
    try {
      await this.feed(iRun, oTrack, fStart, fFrom, fTotal)
    } catch (oError) {
      // One that was told to be quiet has nothing to say
      if (iRun === this.iRun) throw oError
    }
  }
  private async feed(iRun: number, oTrack: Track, fStart: number, fFrom: number, fTotal: number): Promise<void> {
    for (let fPass = 0; ; fPass += fTotal)
      for await (const { buffer: oBuffer, at: fAt } of oTrack.play(fPass ? 0 : fFrom, fTotal)) {
        if (iRun !== this.iRun) return
        const fWhen = fStart + fPass + fAt - fFrom
        const fLate = this.oContext.currentTime - fWhen
        if (fLate >= oBuffer.duration) continue
        const oSource = new AudioBufferSourceNode(this.oContext, { buffer: oBuffer })
        oSource.connect(this.oContext.destination)
        oSource.onended = () => this.aSources.delete(oSource)
        oSource.start(Math.max(0, fWhen), Math.max(0, fLate), Math.max(0, fPass + fTotal - fFrom - (fWhen - fStart)))
        this.aSources.add(oSource)
        while (iRun === this.iRun && fWhen - this.oContext.currentTime > AHEAD) await pause(0.2)
        if (iRun !== this.iRun) return
      }
  }
  hush(): void {
    this.iRun++
    for (const oSource of this.aSources) oSource.stop()
    this.aSources.clear()
  }
  close(): void {
    this.hush()
    void this.oContext.close()
    const oSession = (navigator as { audioSession?: { type: string } }).audioSession
    if (oSession) oSession.type = 'auto'
  }
}

export interface Telling {
  at: (fSeconds: number) => void
  failed: (oError: unknown) => void
}
export class Player {
  private oVoice?: Voice
  private oTrack: Track | null = null
  private iFrame = 0
  private iRun = 0
  private bClosed = false
  private bSeeking = false
  /** The instant that is to be shown next, if any. */
  private iWanted = -1
  private oScene?: Scene
  /** What is still going through the scene, which cannot go away before it ends. */
  private oGoing = new Set<Promise<void>>()
  tell: Telling = { at: () => {}, failed: () => {} }
  constructor(private iFrames: number) {}

  get seconds(): number {
    return this.iFrames / RATE
  }
  setScene(oScene: Scene): void {
    if (this.bClosed) oScene.close()
    else this.oScene = oScene
  }
  /** Right after a touch, so that the phone lets it be heard. */
  ready(): void {
    this.oVoice ??= new Voice()
    void this.oVoice.wake()
  }
  async setSound(oClip?: Clip): Promise<void> {
    const oNew = oClip ? await (await import('./clips')).Track.open(openClip(oClip), oClip.seconds) : null
    if (this.bClosed) return oNew?.close()
    this.oVoice?.hush()
    this.oTrack?.close()
    this.oTrack = oNew && (await oNew.canPlay()) ? oNew : null
  }
  play = (): Promise<void> => this.go(() => this.playOn())
  private async go(work: () => Promise<void>): Promise<void> {
    if (!this.oScene || this.bClosed) return
    const oWork = work().finally(() => this.oGoing.delete(oWork))
    this.oGoing.add(oWork)
    return oWork
  }
  private async playOn(): Promise<void> {
    const iRun = ++this.iRun
    this.iWanted = -1
    this.oVoice?.hush()
    const { iFrames, oTrack } = this
    const oScene = this.oScene!
    // Without a touch the phone may not let it sound: then it is seen all the same
    const oVoice = oTrack && (await this.oVoice?.wake()) ? this.oVoice : undefined
    const now = oVoice ? oVoice.now : () => performance.now() / 1000
    if (iRun !== this.iRun) return
    const iFrom = this.iFrame
    function* times(): Generator<number> {
      for (let i = iFrom; ; i++) yield (i % iFrames) / RATE
    }
    let fStart = 0
    let iShown = 0
    let iSkipped = 0
    try {
      for await (const show of oScene.run(times)) {
        if (iRun !== this.iRun) return
        if (!iShown) {
          show()
          fStart = oVoice ? oVoice.soon() : now()
          if (oVoice) void oVoice.play(oTrack!, fStart, iFrom / RATE, this.seconds).catch((oError) => iRun === this.iRun && this.tell.failed(oError))
        }
        const fDue = fStart + iShown / RATE
        // The chip shows it when the screen is next painted: until then there is nothing to do
        while (fDue - now() > 0.004 && iRun === this.iRun) await pause(Math.max(0.001, fDue - now() - 0.003))
        if (iRun !== this.iRun) return
        const fLate = now() - fDue
        if (fLate < LATE || iSkipped > 3) {
          if (iShown) show()
          iSkipped = 0
        } else iSkipped++
        this.iFrame = (iFrom + iShown) % iFrames
        this.tell.at(this.iFrame / RATE)
        iShown++
        if (fLate > LOST) {
          this.iFrame = (iFrom + Math.round((now() - fStart + 0.3) * RATE)) % iFrames
          return void this.play()
        }
      }
    } catch (oError) {
      if (iRun === this.iRun && !this.bClosed) this.tell.failed(oError)
    }
  }
  pause(): void {
    this.iRun++
    this.oVoice?.hush()
  }
  /** Only that instant, still. */
  seek = (fSeconds: number): Promise<void> => this.go(() => this.seekTo(fSeconds))
  private async seekTo(fSeconds: number): Promise<void> {
    this.pause()
    this.iFrame = Math.max(0, Math.min(this.iFrames - 1, Math.round(fSeconds * RATE)))
    this.tell.at(this.iFrame / RATE)
    // The finger goes faster than the videos can be opened: only where it is now matters
    this.iWanted = this.iFrame
    if (this.bSeeking) return
    this.bSeeking = true
    const iRun = this.iRun
    try {
      while (this.iWanted >= 0 && !this.bClosed) {
        const iNow = this.iWanted
        this.iWanted = -1
        for await (const show of this.oScene!.run(() => [iNow / RATE])) show()
      }
    } catch (oError) {
      if (iRun === this.iRun && !this.bClosed) this.tell.failed(oError)
    } finally {
      this.bSeeking = false
    }
  }
  close(): void {
    this.bClosed = true
    this.pause()
    const { oScene, oTrack } = this
    void Promise.allSettled(this.oGoing).then(() => {
      oScene?.close()
      oTrack?.close()
    })
    this.oVoice?.close()
  }
}
