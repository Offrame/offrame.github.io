/* The way out of the sound, and the clock that everything that is played follows. It has to be made right after a touch, or the
   phone keeps it silent. */

export const pause = (fSeconds: number): Promise<void> => new Promise((fnDone) => setTimeout(fnDone, fSeconds * 1000))
type Session = { audioSession?: { type: string } }

export class Speaker {
  protected oContext = new AudioContext()
  constructor() {
    // Without this, an iPhone with the silent switch on plays nothing
    const { audioSession: oSession } = navigator as Session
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
  close(): void {
    void this.oContext.close()
    const { audioSession: oSession } = navigator as Session
    if (oSession) oSession.type = 'auto'
  }
}
