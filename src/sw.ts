/// <reference lib="webworker" />
/* Keeps the app on the device, so that it opens with no connection, and guards the door to new versions:
   one that the person has not accepted refuses to be installed, and the one they have goes on working. */

import { MODEL_SHELF } from './ai/shelf-name'
import { CHANGES, since } from './changes'
import { APPROVED, NOTES, OFFERED, readNote, writeNote, type Offer } from './lib/version-notes'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] }

const FILES = self.__WB_MANIFEST
/** What is inside gives the version its name: two that are the same are called the same. */
const VERSION = FILES.map(({ url: sUrl, revision: sRevision }) => `${sUrl}${sRevision ?? ''}`)
  .join()
  .split('')
  .reduce((iSum, sLetter) => Math.imul(iSum ^ sLetter.charCodeAt(0), 16777619), 2166136261)
  .toString(36)
const SHELF = `offrame-files-${VERSION}`

self.addEventListener('install', (oEvent) => {
  const install = async (): Promise<void> => {
    const oApproved = await readNote<{ version: string; name?: string }>(APPROVED)
    if (self.registration.active && oApproved && oApproved.version !== VERSION) {
      // The ones from before this did not say their name: the last of them was 0.3.1
      await writeNote(OFFERED, { version: VERSION, name: CHANGES[0].name, what: since(oApproved.name ?? '0.3.1') } satisfies Offer)
      throw new Error('This version waits for permission')
    }
    const oShelf = await caches.open(SHELF)
    await Promise.all(
      FILES.map(async ({ url: sUrl }) => {
        // Straight from the site: the browser may be holding an older copy
        const oAnswer = await fetch(new Request(sUrl, { cache: 'reload' }))
        if (!oAnswer.ok) throw new Error(`${sUrl}: ${oAnswer.status}`)
        await oShelf.put(sUrl, oAnswer)
      }),
    )
    if (oApproved) await self.skipWaiting()
  }
  oEvent.waitUntil(install())
})

self.addEventListener('activate', (oEvent) => {
  const activate = async (): Promise<void> => {
    await writeNote(APPROVED, { version: VERSION, name: CHANGES[0].name })
    await (await caches.open(NOTES)).delete(OFFERED)
    for (const sName of await caches.keys()) if (sName !== SHELF && sName !== NOTES && sName !== MODEL_SHELF) await caches.delete(sName)
    await self.clients.claim()
  }
  oEvent.waitUntil(activate())
})

self.addEventListener('fetch', (oEvent) => {
  const { request: oRequest } = oEvent
  // A second lock on the same door that the security policy of the page already closes
  if (new URL(oRequest.url).origin !== self.location.origin) return oEvent.respondWith(Response.error())
  if (oRequest.method !== 'GET') return
  const answer = async (): Promise<Response> => {
    const oShelf = await caches.open(SHELF)
    const oKept = await oShelf.match(oRequest.mode === 'navigate' ? 'index.html' : oRequest, { ignoreSearch: true, ignoreVary: true })
    if (oKept) return oKept
    const oAnswer = await fetch(oRequest)
    // What only some devices need is not fetched with the rest: it is kept when it is asked for
    if (oAnswer.ok && oRequest.url.endsWith('.wasm') && !oRequest.url.includes('/ai/')) await oShelf.put(oRequest, oAnswer.clone())
    return oAnswer
  }
  oEvent.respondWith(answer())
})
