/* A file that is being written and may be larger than what a page can have in memory: each part that is finished is handed over to
   the browser, which keeps it wherever it thinks best. It never gets to be a file that anyone can find. */

import { StreamTarget } from 'mediabunny'

const PART = 4 << 20
interface Part {
  at: number
  size: number
  /** The first one is kept at hand, because what is known only at the end is written in it. */
  held: Uint8Array<ArrayBuffer> | Blob
}

export class Bundle {
  private aParts: Part[] = []
  private iEnd = 0
  readonly target = new StreamTarget(new WritableStream({ write: ({ data: aBytes, position: iAt }) => this.put(aBytes, iAt) }), { chunked: true, chunkSize: PART })

  private async put(aBytes: Uint8Array<ArrayBuffer>, iAt: number): Promise<void> {
    if (iAt > this.iEnd) throw new Error('el archivo ha quedado con un hueco')
    // What was already written and is now known better
    for (const oPart of this.aParts) {
      const [iFrom, iTo] = [Math.max(iAt, oPart.at), Math.min(iAt + aBytes.length, oPart.at + oPart.size)]
      if (iFrom >= iTo) continue
      const bBlob = oPart.held instanceof Blob
      const aHeld = oPart.held instanceof Blob ? new Uint8Array(await oPart.held.arrayBuffer()) : oPart.held
      aHeld.set(aBytes.subarray(iFrom - iAt, iTo - iAt), iFrom - oPart.at)
      if (bBlob) oPart.held = new Blob([aHeld])
    }
    const aNew = aBytes.slice(Math.max(0, this.iEnd - iAt))
    if (!aNew.length) return
    this.aParts.push({ at: this.iEnd, size: aNew.length, held: this.aParts.length ? new Blob([aNew]) : aNew })
    this.iEnd += aNew.length
  }
  /** All of it, once it is finished. */
  file(sType: string): Blob {
    if (!this.iEnd) throw new Error('ha salido vacío')
    return new Blob(this.aParts.map(({ held: oHeld }) => oHeld), { type: sType })
  }
}
