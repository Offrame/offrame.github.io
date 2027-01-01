/* Each layer of a project as a layer of Photoshop. What a photo has done to its light goes with it, already done: the
   other program would not know how to do it in the same way. Its opacity, its mixing and what hides it stay as such. */

import { clipArea } from '../collage/collage'
import { penOf } from './colour'
import { composePhoto, fadeBack, pageAgain, release, type SourceLayer } from './export-photo'
import { edgeOf, isArea, onlyNew, planesOf, profileOf, writePsd, type Area, type PsdLayer } from './psd'
import { CORNERS, follow, ontoDoc } from './recipe'
import type { Look, Renderer } from './renderer'
import { SILENT } from './tone'

export interface NamedLayer extends SourceLayer {
  name: string
  hidden: boolean
  group?: { id: string; name: string; hidden: boolean; opacity: number }
}
/** The part of the page that a layer takes up, in whole dots. */
function areaOf({ clip: _, ...oLook }: Look, { w, h }: { w: number; h: number }): Area {
  const oPath = ontoDoc(oLook, w / h)
  if (CORNERS.some(([fX, fY]) => oPath[6] * fX + oPath[7] * fY + oPath[8] <= 0.02)) return { left: 0, top: 0, right: w, bottom: h }
  const aSpots = CORNERS.map(([fX, fY]) => follow(oPath, fX, fY))
  const aX = aSpots.map(({ x }) => x * w)
  const aY = aSpots.map(({ y }) => y * h)
  return { left: Math.max(0, Math.floor(Math.min(...aX))), top: Math.max(0, Math.floor(Math.min(...aY))), right: Math.min(w, Math.ceil(Math.max(...aX))), bottom: Math.min(h, Math.ceil(Math.max(...aY))) }
}
const shared = (oOne: Area, oOther: Area): Area => ({ left: Math.max(oOne.left, oOther.left), top: Math.max(oOne.top, oOther.top), right: Math.min(oOne.right, oOther.right), bottom: Math.min(oOne.bottom, oOther.bottom) })

/** All the layers in memory at once would not fit in a phone, nor would a file of a gigabyte be of any use. */
const MOST_POINTS = 190e6
export function psdSize({ w, h }: { w: number; h: number }, iLayers: number): { w: number; h: number } {
  const fScale = Math.min(1, Math.sqrt(MOST_POINTS / (w * h * (iLayers + 1))))
  return { w: Math.max(1, Math.round(w * fScale)), h: Math.max(1, Math.round(h * fScale)) }
}

export async function exportPsd(oRenderer: Renderer, aLayers: NamedLayer[], oSize: { w: number; h: number }, onProgress: (fDone: number) => void, oStop?: AbortSignal): Promise<Blob> {
  const { w, h } = oSize
  const bWide = oRenderer.wide
  const alone = (oLayer: SourceLayer): Promise<OffscreenCanvas> => composePhoto(oRenderer, [oLayer], oSize, undefined, undefined, oStop)
  const aReady: PsdLayer[] = []
  let oPage = new OffscreenCanvas(w, h)
  penOf(oPage, bWide)
  let oOpen: { group: NonNullable<NamedLayer['group']>; was?: OffscreenCanvas } | undefined
  const change = (oNext?: NamedLayer['group']): void => {
    if (oOpen) {
      aReady.push(edgeOf('folder', oOpen.group))
      if (oOpen.was) fadeBack(oPage, oOpen.was, oOpen.group.opacity, bWide)
    }
    oOpen = oNext && { group: oNext, was: oNext.opacity < 1 && !oNext.hidden ? pageAgain(oPage, bWide) : undefined }
    if (oOpen) aReady.push(edgeOf('end', oOpen.group))
  }
  for (const [i, { faded: _, ...oLayer }] of aLayers.entries()) {
    if (oLayer.group?.id !== oOpen?.group.id) change(oLayer.group)
    const { look: oLook, name: sName, hidden: bHidden } = oLayer
    const bUnseen = bHidden || !!oLayer.group?.hidden
    if (!oLayer.open) {
      // One that changes what is under it is the same page with that already done, only where it is different
      const oBefore = new OffscreenCanvas(w, h)
      penOf(oBefore, bWide).drawImage(oPage, 0, 0)
      const oAfter = await composePhoto(oRenderer, [oLayer], oSize, undefined, undefined, oStop, undefined, oPage)
      const oChanged = new OffscreenCanvas(w, h)
      const oPen = penOf(oChanged, bWide)
      oPen.drawImage(oAfter, 0, 0)
      const oArea = onlyNew(oPen, penOf(oBefore, bWide), w, h)
      if (isArea(oArea)) aReady.push({ name: sName, opacity: 1, blend: 'normal', hidden: bHidden, area: oArea, planes: await planesOf(oPen, oArea) })
      if (bUnseen) {
        release(oAfter)
        oPage = oBefore
      } else {
        release(oBefore)
        oPage = oAfter
      }
      release(oChanged)
    } else {
      const oArea = areaOf(oLook, oSize)
      const oBare: Look = { ...oLook, clip: undefined, opacity: 1, blend: 'normal' }
      const oAlone = await alone({ ...oLayer, mask: undefined, look: oBare })
      if (isArea(oArea)) {
        const oNew: PsdLayer = { name: sName, opacity: oLook.opacity, blend: oLook.blend, hidden: bHidden, area: oArea, planes: await planesOf(penOf(oAlone, bWide), oArea) }
        if (oLayer.mask || oLook.clip) {
          // What hides it, painted in white where it is seen
          const oShown = await alone({ look: { ...oBare, clip: oLook.clip, tone: SILENT }, mask: oLayer.mask, open: async () => whiteSheet() })
          const oPen = penOf(oShown, bWide)
          oPen.globalCompositeOperation = 'destination-over'
          oPen.fillStyle = '#000'
          oPen.fillRect(0, 0, w, h)
          const oMaskArea = oLook.clip ? shared(oArea, clipArea(oLook.clip, w, h)) : oArea
          if (isArea(oMaskArea)) oNew.mask = { area: oMaskArea, plane: (await planesOf(oPen, oMaskArea, [0]))[0] }
          release(oShown)
        }
        aReady.push(oNew)
      }
      release(oAlone)
      if (!bUnseen) oPage = await composePhoto(oRenderer, [oLayer], oSize, undefined, undefined, oStop, undefined, oPage)
    }
    oStop?.throwIfAborted()
    onProgress((i + 1) / (aLayers.length + 1))
  }
  if (oOpen) change()
  const oFile = await writePsd(aReady, penOf(oPage, bWide), w, h, bWide ? await profileOf() : null)
  release(oPage)
  return oFile
}
function whiteSheet(): HTMLCanvasElement {
  const oSheet = document.createElement('canvas')
  oSheet.width = oSheet.height = 4
  const oPen = oSheet.getContext('2d')!
  oPen.fillStyle = '#fff'
  oPen.fillRect(0, 0, 4, 4)
  return oSheet
}
