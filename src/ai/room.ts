/* The door of the room, from the side of the app. What goes in is handed over, and only what was asked for comes out. */

import type { Answer, Skill, Skills } from '../box/talk'
import { take } from './shelf'

export type Engine = 'processor' | 'graphics'
/** The engine for the graphics chip needs the browser to know how to wait for it (Safari 27, Chrome 137). */
export const canUseGraphics = (): boolean => 'gpu' in navigator && 'Suspending' in WebAssembly

interface Waiting {
  fnDone: (oOut: never) => void
  fnFail: (oError: Error) => void
  onProgress?: (fDone: number) => void
}
export class Room {
  private mWaiting = new Map<number, Waiting>()
  private iLast = 0
  private oFallen: Error | null = null
  /** Whether it works with the graphics chip, and if it does not, why. */
  graphics = false
  why = ''
  private constructor(private oFrame: HTMLIFrameElement, private oLine: MessagePort) {
    oLine.onmessage = ({ data: oAnswer }: MessageEvent<Answer>) => {
      const oWaiting = this.mWaiting.get(oAnswer.id)
      if (!oWaiting) return
      if ('going' in oAnswer) return oWaiting.onProgress?.(oAnswer.going)
      this.mWaiting.delete(oAnswer.id)
      if ('failed' in oAnswer) oWaiting.fnFail(new Error(oAnswer.failed))
      else oWaiting.fnDone(oAnswer.done as never)
    }
    addEventListener('message', this.onFall)
  }
  static async open(sEngine: Engine, bModels = true): Promise<Room> {
    const { default: sPage } = sEngine === 'graphics' ? await import('virtual:room/graphics') : await import('virtual:room/processor')
    const oFrame = document.createElement('iframe')
    // It may run its code and nothing else: for the browser, it is a stranger to this site
    oFrame.sandbox.add('allow-scripts')
    oFrame.hidden = true
    oFrame.title = 'Inteligencia artificial, sin conexión'
    oFrame.srcdoc = sPage
    const { port1: oOwn, port2: oIts } = new MessageChannel()
    await new Promise<void>((fnDone) => {
      oFrame.onload = () => fnDone()
      document.body.append(oFrame)
    })
    const oRoom = new Room(oFrame, oOwn)
    oFrame.contentWindow!.postMessage(null, '*', [oIts])
    try {
      const oFile = bModels ? (await take(sEngine))[0] : null
      const { graphics: bChip, halves: bHalves, why: sWhy } = await oRoom.ask('start', { engine: oFile, graphics: sEngine === 'graphics' }, oFile ? [oFile.buffer] : [])
      // The models are made of half numbers
      const bGraphics = bModels ? bHalves : bChip
      return Object.assign(oRoom, { graphics: bGraphics, why: bGraphics ? '' : sWhy })
    } catch (oError) {
      oRoom.close()
      throw oError
    }
  }

  /** With the graphics chip if it can be, and if not without it. */
  static async openBest(): Promise<Room> {
    let sWhy = 'el navegador no sabe esperarlo'
    if (canUseGraphics()) {
      try {
        const oRoom = await Room.open('graphics')
        if (oRoom.graphics) return oRoom
        oRoom.close()
        sWhy = oRoom.why
      } catch (oError) {
        sWhy = oError instanceof Error ? oError.message : String(oError)
      }
    }
    return Object.assign(await Room.open('processor'), { why: sWhy })
  }
  /** For what talks to the graphics chip on its own, without an engine, and cannot do without it. */
  static async openChip(): Promise<Room> {
    const oRoom = await Room.open('graphics', false)
    if (oRoom.graphics) return oRoom
    oRoom.close()
    throw new Error(`Esto necesita el chip gráfico, y ${oRoom.why}.`)
  }
  get engine(): string {
    return this.graphics ? 'chip gráfico' : `procesador (${this.why})`
  }

  /** What is in the last list is not copied: it stops being here. */
  ask<S extends Skill>(sWhat: S, oHow: Skills[S]['in'], aGiven: Transferable[] = [], onProgress?: (fDone: number) => void): Promise<Skills[S]['out']> {
    return new Promise((fnDone, fnFail) => {
      if (this.oFallen) return fnFail(this.oFallen)
      const id = ++this.iLast
      this.mWaiting.set(id, { fnDone, fnFail, onProgress })
      this.oLine.postMessage({ id, what: sWhat, how: oHow }, aGiven)
    })
  }
  private onFall = ({ source: oFrom, data: oSaid }: MessageEvent): void => {
    if (oFrom !== this.oFrame.contentWindow || typeof oSaid?.fell !== 'string') return
    this.oFallen = new Error(oSaid.fell)
    for (const { fnFail } of this.mWaiting.values()) fnFail(this.oFallen)
    this.mWaiting.clear()
  }
  /** With the room goes everything that it had in memory. */
  close(): void {
    removeEventListener('message', this.onFall)
    this.oLine.close()
    this.oFrame.remove()
    for (const { fnFail } of this.mWaiting.values()) fnFail(new DOMException('Se ha dejado a medias', 'AbortError'))
    this.mWaiting.clear()
  }
}
