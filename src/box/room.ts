/* The room where the artificial intelligence lives. It is a page with no address of its own, no way out and
   no view of the one that opened it: neither the projects nor the site. All it has is the line that it is given.

   This same code is used twice: as the page, and as what thinks inside it, in its own corner so that the screen
   does not wait for it. That way, the mark that the policy asks for covers all of it. */

import { closeCalls } from '../lib/calls'
import { think } from './mind'

/** Whether this is the room of the graphics chip. */
declare const GRAPHICS: boolean

// The policy of the room already stops all of them: this way they are not even there
function closeAll(oWhere: object, aNames: string[]): void {
  closeCalls(oWhere)
  for (const sName of aNames) if (sName in oWhere) Object.defineProperty(oWhere, sName, { value: undefined, writable: false, configurable: false })
}
const WAYS_OUT = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel']

if ('document' in globalThis) {
  const sOwn = document.currentScript!.textContent
  closeAll(window, WAYS_OUT)
  const oAddress = URL.createObjectURL(new Blob([sOwn], { type: 'text/javascript' }))
  const oMind = new Worker(oAddress)
  const oReady = new Promise<{ graphics: boolean }>((fnDone) => (oMind.onmessage = ({ data: oSaid }) => fnDone(oSaid)))
  oMind.onerror = (oEvent) => parent.postMessage({ fell: oEvent.message || 'no ha podido empezar' }, '*')
  addEventListener(
    'message',
    async ({ source: oFrom, ports: [oLine] }) => {
      if (oFrom !== parent || !oLine) return
      const { graphics: bThere } = await oReady
      // Chrome does not let it use the graphics chip from its corner: then it thinks here
      if (GRAPHICS && !bThere && 'gpu' in navigator) {
        oMind.terminate()
        think(oLine)
      } else oMind.postMessage(null, [oLine])
    },
    { once: true },
  )
} else {
  closeAll(self, [...WAYS_OUT, 'Worker'])
  addEventListener('message', ({ ports: [oLine] }) => think(oLine), { once: true })
  postMessage({ graphics: 'gpu' in navigator })
}
