/* The layers as they are laid out in the panel, in a row on the phone and in a list on a wide screen: what each one
   shows, which are in hand, and how they are taken to another place with a finger. */

import { computed, onBeforeUnmount, reactive, ref, useTemplateRef, watch } from 'vue'
import { filterById } from '../engine/filters'
import { isPlain } from '../engine/recipe'
import { canJoin, docFrom, moveTile, tilesOf, type Tile } from '../project/groups'
import { BLEND_TEXT, faceOf, isMoving, KIND_TEXT, type Layer } from '../project/model'
import type { IconName } from '../ui/icons'
import { useDesk, usePreview, useSession } from './desk'

/** What is particular about a layer. When there is nothing, what kind it is. */
export function detailOf(oOne: Layer): string {
  const sKind = oOne.kind === 'adjust' && oOne.cover ? 'Censura' : isMoving(oOne) ? 'Vídeo' : KIND_TEXT[oOne.kind]
  const aWords = [oOne.blend !== 'normal' && BLEND_TEXT[oOne.blend], oOne.opacity < 100 && `${oOne.opacity} %`, oOne.filter && (oOne.filter.own?.name ?? filterById(oOne.filter.id)?.name), oOne.mask && !(oOne.kind === 'adjust' && oOne.cover) && 'con máscara', (oOne.kind === 'photo' || oOne.kind === 'sticker') && !isPlain(oOne.recipe) && 'ajustada'].filter(Boolean)
  return aWords.length ? aWords.join(', ') : oOne.name.startsWith(sKind) ? '' : sKind
}
export const iconOf = (oOne: Layer): IconName => (oOne.kind === 'adjust' && oOne.cover ? 'cover' : oOne.kind)
/** How long a finger has to stay for what is under it to be lifted, so that the row can also be slid. */
const HOLD = 230
const SPRING = 450

export function useShelf(bAcross: boolean) {
  const oSession = useSession()
  const oDesk = useDesk()
  const oPreview = usePreview()
  /** Whoever uses this has to call it so. */
  const oShelf = useTemplateRef<HTMLElement>('shelf')
  const doc = computed(() => oSession.doc.value)
  const aTiles = computed(() => tilesOf(doc.value, oDesk.unfolded))

  // ---- What they show --------------------------------------------------------------------------

  /** Each picture with what it was made for: when that changes, it is made again. */
  const mFaces = reactive(new Map<string, { of: unknown; url: string }>())
  const urlOf = (oTile: Tile): string | undefined => mFaces.get(oTile.key)?.url || undefined
  const subjectOf = (oTile: Tile): unknown => (oTile.kind === 'group' ? oTile.layers.map((oLayer) => oLayer.id + JSON.stringify(oLayer.kind === 'adjust' ? 0 : oLayer.place)).join() : oTile.kind === 'end' ? '' : oTile.layer.kind === 'photo' ? faceOf(oTile.layer) : oTile.layer.kind === 'sticker' ? oTile.layer.cut : oTile.layer.kind === 'text' ? oTile.layer.text : oTile.layer.kind === 'draw' ? oTile.layer.marks : 'icon')
  async function show(oTile: Tile): Promise<void> {
    const oSubject = subjectOf(oTile)
    if (oTile.kind === 'end' || oSubject === 'icon' || mFaces.get(oTile.key)?.of === oSubject) return
    const oView = oPreview.value
    if (!oView) return
    const oLayer = oTile.kind === 'layer' ? oTile.layer : null
    const sUrl = await (!oLayer ? oView.faceOfAll((oTile as Tile & { kind: 'group' }).layers) : oLayer.kind === 'photo' ? oView.thumbOf(oLayer) : oLayer.kind === 'sticker' ? oView.stickerThumb(oLayer) : oLayer.kind === 'text' ? oView.faceOfText(oLayer) : oView.faceOfAll([oLayer])).catch(() => '')
    // While the one of a photo that has just been put right is being made, the one of the photo as it was
    if (sUrl) mFaces.set(oTile.key, { of: oSubject, url: sUrl })
  }
  let iSoon = 0
  // Not with each stroke nor with each letter: when the hand stops
  const showSoon = (fWait = 300): void => {
    clearTimeout(iSoon)
    iSoon = window.setTimeout(() => aTiles.value.forEach((oTile) => void show(oTile)), fWait)
  }
  watch(aTiles, () => showSoon())
  watch(oPreview, () => showSoon(60), { immediate: true })

  // ---- Which are in hand -----------------------------------------------------------------------

  /** The layers that a tile stands for. */
  const idsOf = (oTile: Tile): string[] => (oTile.kind === 'layer' ? [oTile.key] : oTile.kind === 'group' ? oTile.layers.map(({ id: sId }) => sId) : [])
  const isChosen = (oTile: Tile): boolean => !!oDesk.gather && idsOf(oTile).every((sId) => oDesk.gather!.includes(sId))
  const isFree = (oTile: Tile): boolean => oTile.kind !== 'layer' || canJoin(oTile.layer)
  let bDropped = false
  function touch(oTile: Tile): void {
    if (bDropped || oTile.kind === 'end') return
    if (oDesk.gather) {
      const aIds = idsOf(oTile)
      oDesk.gather = isChosen(oTile) ? oDesk.gather.filter((sId) => !aIds.includes(sId)) : isFree(oTile) ? [...new Set([...oDesk.gather, ...aIds])] : oDesk.gather
      return
    }
    // A group that is already in hand is opened, and closed
    if (oTile.kind === 'group' && oSession.selected.value === oTile.key) oDesk.unfolded = oTile.open ? '' : oTile.key
    oSession.selected.value = oTile.key
  }
  // The one in hand can always be seen
  watch(
    () => oSession.layer.value?.group,
    (sGroup) => {
      if (sGroup) oDesk.unfolded = sGroup
    },
    { immediate: true },
  )

  // ---- Taking them to another place ------------------------------------------------------------

  const sHeld = ref('')
  const oGhost = reactive({ x: 0, y: 0 })
  let oPress: { id: number; x: number; y: number; timer: number } | null = null
  let iRolling = 0
  let oOver = { key: '', since: 0 }

  function lift(oTile: Tile, oAt: { x: number; y: number }, iPointer: number): void {
    oShelf.value?.setPointerCapture(iPointer)
    Object.assign(oGhost, oAt)
    sHeld.value = oSession.selected.value = oTile.key
    if (oTile.kind === 'group') oDesk.unfolded = ''
    roll()
  }
  /** On the row: the finger has to stay for a moment. */
  function press(oEvent: PointerEvent, oTile: Tile): void {
    letGo()
    if (oEvent.button || oDesk.gather || oTile.kind === 'end') return
    const oAt = { x: oEvent.clientX, y: oEvent.clientY }
    oPress = { id: oEvent.pointerId, ...oAt, timer: window.setTimeout(() => lift(oTile, oAt, oEvent.pointerId), HOLD) }
  }
  /** On the list: there is a place to take it from. */
  function grab(oEvent: PointerEvent, oTile: Tile): void {
    if (oEvent.button) return
    oPress = { id: oEvent.pointerId, x: oEvent.clientX, y: oEvent.clientY, timer: 0 }
    lift(oTile, { x: oEvent.clientX, y: oEvent.clientY }, oEvent.pointerId)
  }
  function move(oEvent: PointerEvent): void {
    if (!oPress || oEvent.pointerId !== oPress.id) return
    if (!sHeld.value) {
      if (Math.hypot(oEvent.clientX - oPress.x, oEvent.clientY - oPress.y) > 8) letGo()
      return
    }
    Object.assign(oGhost, { x: oEvent.clientX, y: oEvent.clientY })
    settleAt()
  }
  /** Where each one is, without what is still moving: it is their place that counts. */
  function settleAt(): void {
    const oRoot = oShelf.value
    if (!oRoot || !sHeld.value) return
    const oEdge = oRoot.getBoundingClientRect()
    const fAt = bAcross ? oGhost.x - oEdge.left + oRoot.scrollLeft : oGhost.y - oEdge.top + oRoot.scrollTop
    const aOthers = [...oRoot.querySelectorAll<HTMLElement>('[data-tile]')].filter((oOne) => oOne.dataset.tile !== sHeld.value)
    const startOf = (oOne: HTMLElement): number => (bAcross ? oOne.offsetLeft : oOne.offsetTop)
    const longOf = (oOne: HTMLElement): number => (bAcross ? oOne.offsetWidth : oOne.offsetHeight)
    const iGap = aOthers.filter((oOne) => startOf(oOne) + longOf(oOne) / 2 < fAt).length
    const oNew = docFrom(doc.value, moveTile(aTiles.value, sHeld.value, iGap))
    if (oNew !== doc.value) oSession.edit(oNew, 'Cambiar el orden', `order ${sHeld.value}`)
    // Waiting on a closed group opens it
    const sOver = aOthers.find((oOne) => fAt >= startOf(oOne) && fAt <= startOf(oOne) + longOf(oOne))?.dataset.tile ?? ''
    if (sOver !== oOver.key) oOver = { key: sOver, since: performance.now() }
    const oGroup = aTiles.value.find(({ key: sKey }) => sKey === sOver)
    const oOwn = aTiles.value.find(({ key: sKey }) => sKey === sHeld.value)
    if (oGroup?.kind === 'group' && !oGroup.open && oOwn?.kind === 'layer' && canJoin(oOwn.layer) && performance.now() - oOver.since > SPRING) oDesk.unfolded = oGroup.key
  }
  /** Near one end, what does not fit comes into sight. */
  function roll(): void {
    cancelAnimationFrame(iRolling)
    if (!sHeld.value) return
    const oRoot = oShelf.value
    if (oRoot) {
      const { left: fLeft, right: fRight, top: fTop, bottom: fBottom } = oRoot.getBoundingClientRect()
      const [fAt, fStart, fEnd] = bAcross ? [oGhost.x, fLeft, fRight] : [oGhost.y, fTop, fBottom]
      const fPush = fAt < fStart + 34 ? fAt - fStart - 34 : fAt > fEnd - 34 ? fAt - fEnd + 34 : 0
      if (fPush) oRoot.scrollBy(bAcross ? { left: fPush * 0.25 } : { top: fPush * 0.25 })
      settleAt()
    }
    iRolling = requestAnimationFrame(roll)
  }
  function letGo(): void {
    if (oPress) clearTimeout(oPress.timer)
    oPress = null
    if (!sHeld.value) return
    sHeld.value = ''
    cancelAnimationFrame(iRolling)
    oSession.settle()
    // The click that comes after is the end of this, and not a touch
    bDropped = true
    setTimeout(() => (bDropped = false), 60)
  }
  /** Once it is lifted the row does not slide, and the phone only takes that from here. */
  const still = (oEvent: TouchEvent): void => {
    if (sHeld.value && oEvent.cancelable) oEvent.preventDefault()
  }
  watch(oShelf, (oNow, oWas) => {
    oWas?.removeEventListener('touchmove', still)
    oNow?.addEventListener('touchmove', still, { passive: false })
  })
  onBeforeUnmount(() => {
    clearTimeout(iSoon)
    letGo()
    oShelf.value?.removeEventListener('touchmove', still)
  })

  return { shelf: oShelf, tiles: aTiles, urlOf, touch, isChosen, isFree, held: sHeld, ghost: oGhost, press, grab, move, letGo }
}
/** What is said of each one for whoever does not see it. */
export function sayOf(oTile: Tile): string {
  if (oTile.kind === 'end') return ''
  const { name: sName, hidden: bHidden, locked: bLocked } = oTile.kind === 'group' ? oTile.group : oTile.layer
  return [sName, oTile.kind === 'group' ? `grupo de ${oTile.layers.length}` : detailOf(oTile.layer), bHidden && 'oculta', bLocked && 'bloqueada'].filter(Boolean).join(', ')
}
