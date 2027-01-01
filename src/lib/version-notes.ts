/* Two notes that the app and its keeper leave for each other: which version is accepted and which one is waiting. */
export const NOTES = 'offrame-versions'
export const APPROVED = '/approved'
export const OFFERED = '/offered'
export interface Offer {
  version: string
  name: string
  what: string[]
}
export async function readNote<T>(sName: string): Promise<T | null> {
  const oNote = await (await caches.open(NOTES)).match(sName)
  return oNote ? ((await oNote.json()) as T) : null
}
export async function writeNote(sName: string, oNote: unknown): Promise<void> {
  await (await caches.open(NOTES)).put(sName, new Response(JSON.stringify(oNote)))
}
