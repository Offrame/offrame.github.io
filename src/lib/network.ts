/* Counts what the page asks from anywhere that is not itself. It should always say zero. */

import { reactive } from 'vue'
import { closeCalls } from './calls'

export const network = reactive({ outside: 0, blocked: 0 })

export const isOutside = (sAddress: string, sHome: string): boolean => {
  if (/^(blob|data):/.test(sAddress)) return false
  try {
    return new URL(sAddress, sHome).origin !== new URL(sHome).origin
  } catch {
    return true
  }
}

export function watchNetwork(): void {
  const count = (aEntries: PerformanceEntryList): void => {
    for (const oEntry of aEntries) if (isOutside(oEntry.name, location.href)) network.outside++
  }
  new PerformanceObserver((oList) => count(oList.getEntries())).observe({ type: 'resource', buffered: true })
  closeDoors()
  // What the security policy stops never leaves the device, but it is worth knowing that something tried
  document.addEventListener('securitypolicyviolation', () => network.blocked++)
}

/** The security policy stops everything a page asks for, but not that it goes to another address, and
    an address can carry data. Nothing in the app leads anywhere else, so that is stopped too. */
function closeDoors(): void {
  const oNavigation = (window as { navigation?: EventTarget }).navigation
  oNavigation?.addEventListener('navigate', (oEvent) => {
    const { destination: oWhere } = oEvent as Event & { destination: { url: string } }
    if (!isOutside(oWhere.url, location.href)) return
    network.blocked++
    oEvent.preventDefault()
  })
  window.open = () => {
    network.blocked++
    return null
  }
  closeCalls(window)
}
