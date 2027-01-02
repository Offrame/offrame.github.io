/* An open project: its document, what was done to it and the work of keeping it safe. Nothing has to be saved
   by hand: iOS may close the page at any moment without asking. */

import { computed, ref, shallowRef } from 'vue'
import { cueChanged, spread } from '../film/cues'
import { lastInstant, seenAt, slotAt, weave } from '../film/strip'
import { groupOf } from './groups'
import { History, type PackedHistory } from './history'
import { findLayer, newDoc, newId, picturesOf, renamePictures, renameShared, type Doc, type Group, type Layer } from './model'
import { allKept, type FreshPicture } from './photos'
import { allCards, dropPictures, getPicture, getProject, pictureIds, putPicture, putProject } from './vault'

export interface Card {
  id: string
  name: string
  created: number
  changed: number
  w: number
  h: number
  layers: number
  thumb: string
  /** How many photos can be changed in it, if it is a template and not a project. */
  slots?: number
}
export interface SavedProject {
  version: 1
  name: string
  created: number
  selected?: string
  history: PackedHistory
}
const SAVE_AFTER = 500

export class Session {
  /** What is being edited. In a film, only what there is at the instant that is being looked at: for whoever edits it, there is no time. */
  readonly doc = shallowRef<Doc>({ w: 1, h: 1, layers: [] })
  /** All of it. Without time, the same as the other. */
  readonly whole = shallowRef<Doc>({ w: 1, h: 1, layers: [] })
  /** The second of the film that is being looked at. */
  readonly time = shallowRef(0)
  readonly name = ref('')
  readonly selected = ref('')
  readonly state = ref<'saved' | 'saving' | 'failed'>('saved')
  /** Why it could not be kept, in the words of the browser. */
  readonly why = ref('')
  readonly canUndo = ref(false)
  readonly canRedo = ref(false)
  readonly layer = computed<Layer | undefined>(() => findLayer(this.doc.value, this.selected.value))
  /** What is in hand may be a whole group, and then there is no layer. */
  readonly group = computed<Group | undefined>(() => groupOf(this.doc.value, this.selected.value))
  /** Gives the small picture of the list. Whoever draws the project provides it. */
  snap: (() => string) | null = null
  private oHistory: History
  /** The subtitle that is being changed, and how that change is called: the others will look like it. */
  private oCue: { id: string; label: string; join: string } | null = null
  private sThumb: string
  private iTimer = 0
  private iTries = 0
  private oWorks = new Set<Promise<unknown>>()
  private bClosed = false
  private bHeld = false
  /** It was going to be kept, and a finger was there. */
  private bLate = false
  private oSaving: Promise<void> = Promise.resolve()

  private constructor(readonly id: string, sName: string, private iCreated: number, oHistory: History, sSelected?: string, sThumb = '') {
    this.name.value = sName
    this.oHistory = oHistory
    this.sThumb = sThumb
    this.show()
    this.selected.value = sSelected && (findLayer(this.doc.value, sSelected) || groupOf(this.doc.value, sSelected)) ? sSelected : (this.doc.value.layers[0]?.id ?? '')
    this.follow()
  }

  static start(sId: string, sName: string, oPicture: FreshPicture): Session {
    // Without this, the browser may make room by deleting what is not used often
    void navigator.storage?.persist?.()
    const oDoc = newDoc(oPicture.id, oPicture.note.w, oPicture.note.h, oPicture.note.lively)
    const oSession = new Session(sId, sName, Date.now(), new History([{ doc: oDoc, label: 'Abrir la foto' }]))
    oSession.saveSoon()
    return oSession
  }
  /** One that begins with its page already made. */
  static startWith(sId: string, sName: string, oDoc: Doc, sLabel: string): Session {
    void navigator.storage?.persist?.()
    const oSession = new Session(sId, sName, Date.now(), new History([{ doc: oDoc, label: sLabel }]))
    oSession.saveSoon()
    return oSession
  }
  static async open(sId: string): Promise<Session> {
    const oSaved = await getProject<SavedProject>(sId)
    if (!oSaved) throw new Error('Este proyecto ya no está en el dispositivo.')
    const oHistory = History.unpack(oSaved.history)
    const oCard = (await allCards<Card>()).find((oOne) => oOne.id === sId)
    // Photos that were added and then undone, once nothing leads back to them
    const aUsed = picturesOf(oHistory.docs)
    const aLeft = (await pictureIds(sId)).filter((sPicture) => !aUsed.has(sPicture))
    if (aLeft.length) void dropPictures(aLeft)
    return new Session(sId, oSaved.name, oSaved.created, oHistory, oSaved.selected, oCard?.thumb)
  }

  /** Something that takes a while and ends in the project: closing it waits for it. */
  during<T>(oWork: Promise<T>): Promise<T> {
    this.oWorks.add(oWork)
    return oWork.finally(() => this.oWorks.delete(oWork))
  }
  /** Everything is kept and, from here on, nothing changes: what came later would lead to pictures that are gone. */
  async close(): Promise<void> {
    await Promise.race([Promise.allSettled(this.oWorks), new Promise((fnDone) => setTimeout(fnDone, 12_000))])
    this.bClosed = true
    await this.flush()
    await this.sweep().catch(() => {})
  }
  edit(oDoc: Doc, sLabel: string, sJoin = ''): void {
    if (oDoc === this.doc.value) return
    const { value: oWhole } = this.whole
    if (!oWhole.film) return this.editWhole(oDoc, sLabel, sJoin)
    const oNew = weave(oWhole, this.doc.value, oDoc, this.time.value)
    const sCue = cueChanged(oWhole, oNew)
    this.editWhole(sCue && !sJoin ? spread(oNew, sCue) : oNew, sLabel, sJoin)
    // While a finger goes on changing it, the others wait: there may be hundreds
    this.oCue = sCue && sJoin ? { id: sCue, label: sLabel, join: sJoin } : null
  }
  /** For what has to do with time. */
  editWhole(oDoc: Doc, sLabel: string, sJoin = ''): void {
    if (oDoc === this.whole.value || this.bClosed) return
    this.oHistory.add(oDoc, sLabel, sJoin)
    this.show()
    this.saveSoon()
  }
  /** Goes to another instant of the film. What is in hand is always something that is seen. */
  look(fTime: number): void {
    this.time.value = Math.max(0, Math.min(lastInstant(this.whole.value), fTime))
    this.showSeen()
    this.follow()
  }
  private follow(): void {
    if (!this.whole.value.film || this.layer.value || this.group.value) return
    this.selected.value = slotAt(this.whole.value, this.time.value)?.piece.id ?? ''
  }
  private showSeen(): void {
    const { value: oWhole } = this.whole
    const oSeen = seenAt(oWhole, this.time.value)
    const { value: oWas } = this.doc
    // The same things in the same way are the same document: nobody has to look at it again
    const bSame = (Object.keys({ ...oSeen, ...oWas }) as (keyof Doc)[]).every((sKey) => sKey === 'layers' || oSeen[sKey] === oWas[sKey]) && oSeen.layers.length === oWas.layers.length && oSeen.layers.every((oLayer, i) => oLayer === oWas.layers[i])
    if (!bSame) this.doc.value = oSeen
  }
  settle(): void {
    const { oCue } = this
    this.oCue = null
    if (oCue) this.editWhole(spread(this.whole.value, oCue.id), oCue.label, oCue.join)
    this.oHistory.settle()
  }
  undo(): string | null {
    this.oCue = null
    return this.step(this.oHistory.undo())
  }
  redo(): string | null {
    return this.step(this.oHistory.redo())
  }
  /** Photos that nothing leads to any more, not even going back. */
  async sweep(): Promise<void> {
    const aUsed = picturesOf(this.oHistory.docs)
    const aLeft = (await pictureIds(this.id)).filter((sPicture) => !aUsed.has(sPicture))
    if (aLeft.length) await dropPictures(aLeft)
  }
  rename(sName: string): void {
    if (!sName.trim()) return
    this.name.value = sName.trim().slice(0, 60)
    this.saveSoon()
  }
  private step(sLabel: string | null): string | null {
    if (sLabel === null) return null
    const { layers: aWas, groups: aGroupsWas = [] } = this.whole.value
    this.show()
    if (this.whole.value.film) {
      this.follow()
      this.saveSoon()
      return sLabel
    }
    if (!this.layer.value && !this.group.value) {
      // What was in hand is no longer there: what has come back in its place is taken
      const { layers: aNow, groups: aGroups = [] } = this.doc.value
      const isNew = (aOld: { id: string }[]) => ({ id: sId }: { id: string }): boolean => !aOld.some(({ id: sOld }) => sOld === sId)
      this.selected.value = (aGroups.find(isNew(aGroupsWas)) ?? aNow.findLast(isNew(aWas)) ?? aNow.at(-1))?.id ?? ''
    }
    this.saveSoon()
    return sLabel
  }
  private show(): void {
    this.whole.value = this.oHistory.now
    if (this.whole.value.film) {
      this.time.value = Math.min(this.time.value, lastInstant(this.whole.value))
      this.showSeen()
    } else this.doc.value = this.whole.value
    this.canUndo.value = this.oHistory.canUndo
    this.canRedo.value = this.oHistory.canRedo
  }

  saveSoon(): void {
    this.state.value = 'saving'
    clearTimeout(this.iTimer)
    this.iTimer = window.setTimeout(() => (this.bHeld ? (this.bLate = true) : void this.save()), SAVE_AFTER)
  }
  /** While a finger is on the screen nothing is kept, because the work of it would be felt under the finger. */
  hold(bHeld: boolean): void {
    this.bHeld = bHeld
    if (bHeld || !this.bLate) return
    this.bLate = false
    if (this.iTimer) this.saveSoon()
  }
  /** One at a time and in order; the last one always wins. */
  save(): Promise<void> {
    clearTimeout(this.iTimer)
    this.iTimer = 0
    return (this.oSaving = this.oSaving.then(async () => {
      const { w, h, layers: aLayers } = this.whole.value
      this.sThumb = this.snap?.() || this.sThumb
      const oBody: SavedProject = { version: 1, name: this.name.value, created: this.iCreated, selected: this.selected.value, history: this.oHistory.pack() }
      const oCard: Card = { id: this.id, name: this.name.value, created: this.iCreated, changed: Date.now(), w, h, layers: aLayers.length, thumb: this.sThumb }
      try {
        // A project never leads to a photo that is not kept yet: the phone may close the page in between
        await allKept()
        await putProject(this.id, oBody, oCard)
        if (!this.iTimer) this.state.value = 'saved'
        // The photos were still being opened: in the list it would have no picture
        if (!this.iTimer && !this.sThumb && this.snap && this.iTries++ < 30) this.iTimer = window.setTimeout(() => void this.save(), SAVE_AFTER)
      } catch (oError) {
        this.why.value = oError instanceof Error ? oError.message || oError.name : String(oError)
        this.state.value = 'failed'
      }
    }))
  }
  /** Before the app goes to the background, or the project is left. */
  async flush(): Promise<void> {
    if (this.iTimer || this.state.value === 'failed') await this.save()
    else await this.oSaving
  }
}

export const listProjects = async (): Promise<Card[]> => (await allCards<Card>()).filter(({ slots: iSlots }) => iSlots === undefined).sort((oOne, oOther) => oOther.changed - oOne.changed)

export async function renameProject(oCard: Card, sName: string): Promise<void> {
  const oSaved = await getProject<SavedProject>(oCard.id)
  const sTidy = sName.trim().slice(0, 60)
  if (oSaved && sTidy) await putProject(oCard.id, { ...oSaved, name: sTidy }, { ...oCard, name: sTidy })
}
/** A project of its own, with its own copies of the photos: deleting one never touches the other. */
export async function copyProject(oCard: Card): Promise<void> {
  const oSaved = await getProject<SavedProject>(oCard.id)
  if (!oSaved) throw new Error('Este proyecto ya no está en el dispositivo.')
  const sId = newId()
  const mNames = new Map<string, string>()
  for (const sPicture of await pictureIds(oCard.id)) {
    const oKept = await getPicture(sPicture)
    if (!oKept) continue
    mNames.set(sPicture, newId())
    await putPicture(mNames.get(sPicture)!, sId, oKept.note, oKept.bytes.slice().buffer)
  }
  const sName = `${oCard.name} copia`
  const renamed = (sPicture: string): string => mNames.get(sPicture) ?? sPicture
  const oHistory = { ...oSaved.history, pool: oSaved.history.pool.map((oLayer) => renamePictures(oLayer, renamed)), steps: oSaved.history.steps.map((oStep) => renameShared(oStep, renamed)) }
  await putProject(sId, { ...oSaved, name: sName, created: Date.now(), history: oHistory }, { ...oCard, id: sId, name: sName, created: Date.now(), changed: Date.now() })
}
