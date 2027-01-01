/* A new version is offered, never imposed. */
import { reactive } from 'vue'
import { APPROVED, OFFERED, readNote, writeNote, type Offer } from './version-notes'

export const version = reactive<{ offer: Offer | null; busy: boolean }>({ offer: null, busy: false })
let oKeeper: ServiceWorkerRegistration | undefined

const refresh = async (): Promise<void> => void (version.offer = await readNote<Offer>(OFFERED).catch(() => null))

export async function watchVersions(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  await refresh()
  oKeeper = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(() => undefined)
  oKeeper?.addEventListener('updatefound', () => {
    const oNew = oKeeper?.installing
    oNew?.addEventListener('statechange', () => {
      if (oNew.state !== 'redundant') return
      // It has refused to go in, or could not: either way, the one that was there goes on
      version.busy = false
      void refresh()
    })
  })
}
/** Looks for a newer one. Nothing about the person or their photos goes with the question. */
export async function lookForVersion(): Promise<boolean> {
  await oKeeper?.update().catch(() => undefined)
  await new Promise((fnDone) => setTimeout(fnDone, 600))
  await refresh()
  return !!version.offer
}
export async function acceptVersion(): Promise<void> {
  if (!version.offer || !oKeeper) return
  version.busy = true
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  await writeNote(APPROVED, { version: version.offer.version })
  await oKeeper.update().catch(() => (version.busy = false))
}
