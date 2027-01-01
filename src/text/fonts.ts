/* The letters that the app brings with it and the ones that the person adds. All of them are inside: none is
   asked for anywhere. They are opened when something needs them, which takes an instant. */

import { ref } from 'vue'
import type { TextBody } from './style'

export interface Font {
  id: string
  name: string
  /** The heights of stroke that it has: from one to another, or some in particular. */
  weights: number[]
  /** Any between the first and the last. */
  free?: boolean
}
export interface FontGroup {
  id: string
  name: string
  fonts: Font[]
}
const some = (id: string, name: string, ...weights: number[]): Font => ({ id, name, weights })
const free = (id: string, name: string, iLow: number, iHigh: number): Font => ({ id, name, weights: [iLow, iHigh], free: true })
export const FONTS: FontGroup[] = [
  { id: 'clean', name: 'Limpias', fonts: [free('archivo', 'Archivo', 100, 900), free('inter', 'Inter', 100, 900), free('montserrat', 'Montserrat', 100, 900), some('poppins', 'Poppins', 400, 700, 900), free('oswald', 'Oswald', 200, 700), some('fredoka', 'Fredoka', 400, 700), free('jetbrains-mono', 'JetBrains', 100, 800), some('space-mono', 'Space Mono', 400, 700)] },
  { id: 'loud', name: 'Titulares', fonts: [some('anton', 'Anton', 400), some('bebas-neue', 'Bebas Neue', 400), some('alfa-slab-one', 'Alfa Slab', 400), some('abril-fatface', 'Abril', 400), some('righteous', 'Righteous', 400), some('shrikhand', 'Shrikhand', 400), some('rubik-mono-one', 'Rubik Mono', 400), some('bungee', 'Bungee', 400)] },
  { id: 'fine', name: 'Elegantes', fonts: [free('playfair-display', 'Playfair', 400, 900), free('bodoni-moda', 'Bodoni', 400, 900), some('cormorant-garamond', 'Cormorant', 400, 700), some('dm-serif-display', 'DM Serif', 400), free('lora', 'Lora', 400, 700), some('cinzel', 'Cinzel', 400, 700, 900)] },
  { id: 'hand', name: 'A mano', fonts: [free('caveat', 'Caveat', 400, 700), free('dancing-script', 'Dancing', 400, 700), some('pacifico', 'Pacifico', 400), some('lobster', 'Lobster', 400), some('satisfy', 'Satisfy', 400), some('great-vibes', 'Great Vibes', 400), some('sacramento', 'Sacramento', 400), some('amatic-sc', 'Amatic', 400, 700), some('permanent-marker', 'Rotulador', 400)] },
  { id: 'sport', name: 'Deporte', fonts: [some('teko', 'Teko', 400, 700), some('graduate', 'Graduate', 400), some('racing-sans-one', 'Racing', 400), some('russo-one', 'Russo', 400), some('black-ops-one', 'Black Ops', 400)] },
  { id: 'old', name: 'Retro', fonts: [some('bangers', 'Bangers', 400), some('monoton', 'Monoton', 400), some('press-start-2p', 'Press Start', 400), some('special-elite', 'Máquina', 400)] },
]
const mFonts = new Map(FONTS.flatMap(({ fonts: aFonts }) => aFonts.map((oFont) => [oFont.id, oFont] as const)))

const mFiles = import.meta.glob<string>(
  [
    '/node_modules/@fontsource-variable/{archivo,inter,montserrat,oswald,jetbrains-mono,playfair-display,bodoni-moda,lora,caveat,dancing-script}/files/*-latin-wght-normal.woff2',
    '/node_modules/@fontsource/*/files/*-latin-400-normal.woff2',
    '/node_modules/@fontsource/{poppins,fredoka,space-mono,cormorant-garamond,cinzel,amatic-sc,teko}/files/*-latin-700-normal.woff2',
    '/node_modules/@fontsource/{poppins,cinzel}/files/*-latin-900-normal.woff2',
  ],
  { query: '?url', import: 'default', eager: true },
)

// ---- The person's own --------------------------------------------------------------------------

export interface OwnFont {
  id: string
  name: string
  made: number
}
/** The list is kept elsewhere: here it is only what has been brought in so far. */
export const ownFonts = ref<OwnFont[]>([])
const mBytes = new Map<string, () => Promise<ArrayBuffer>>()
/** Says where the letters of a font of the person's own are, for when they are needed. */
export function bringFont(oFont: OwnFont, getBytes: () => Promise<ArrayBuffer>): void {
  mBytes.set(oFont.id, getBytes)
}
export function takeFontAway(sId: string): void {
  mBytes.delete(sId)
  for (const oFace of mFaces.get(sId)?.faces ?? []) document.fonts.delete(oFace)
  mFaces.delete(sId)
}

// ---- Opening them ------------------------------------------------------------------------------

export const familyOf = (sId: string): string => `offrame-${sId}`
/** With what it is painted when it is no longer there. */
export const fontOf = (sId: string): Font => mFonts.get(sId) ?? { id: sId, name: ownFonts.value.find((oFont) => oFont.id === sId)?.name ?? 'Fuente borrada', weights: [400] }
const isOurs = (sId: string): boolean => mFonts.has(sId)

interface Opened {
  faces: FontFace[]
  ready: boolean
  opening: Promise<void>
}
const mFaces = new Map<string, Opened>()
async function facesOf(sId: string): Promise<FontFace[]> {
  const sFamily = familyOf(sId)
  if (!isOurs(sId)) {
    const getBytes = mBytes.get(sId)
    return getBytes ? [new FontFace(sFamily, await getBytes(), { weight: '400' })] : []
  }
  const { weights: aWeights, free: bFree } = fontOf(sId)
  if (bFree) return [new FontFace(sFamily, `url(${mFiles[`/node_modules/@fontsource-variable/${sId}/files/${sId}-latin-wght-normal.woff2`]})`, { weight: aWeights.join(' ') })]
  return aWeights.map((iWeight) => new FontFace(sFamily, `url(${mFiles[`/node_modules/@fontsource/${sId}/files/${sId}-latin-${iWeight}-normal.woff2`]})`, { weight: String(iWeight) }))
}
export function openFont(sId: string): Promise<void> {
  const oKept = mFaces.get(sId)
  if (oKept) return oKept.opening
  const oOpened: Opened = { faces: [], ready: false, opening: Promise.resolve() }
  mFaces.set(sId, oOpened)
  oOpened.opening = (async () => {
    try {
      oOpened.faces = await facesOf(sId)
      await Promise.all(oOpened.faces.map((oFace) => oFace.load()))
      oOpened.faces.forEach((oFace) => document.fonts.add(oFace))
    } finally {
      // One that cannot be opened is painted with the letters of the system: the words matter more
      oOpened.ready = true
    }
  })()
  return oOpened.opening
}
const fontsIn = (oBody: TextBody): string[] => [...new Set([oBody.style.font, ...oBody.spans.flatMap(({ own: oOwn }) => oOwn.font ?? [])])]
export const areReady = (oBody: TextBody): boolean => fontsIn(oBody).every((sId) => mFaces.get(sId)?.ready)
export const openFonts = async (oBody: TextBody): Promise<void> => void (await Promise.all(fontsIn(oBody).map((sId) => openFont(sId).catch(() => {}))))
export const fontsUsed = (aBodies: TextBody[]): Set<string> => new Set(aBodies.flatMap(fontsIn))

// ---- Measuring them ----------------------------------------------------------------------------

/** What is asked of the browser and what is added by hand for a font that does not have that height of stroke. */
export function strokeOf(sId: string, iWeight: number): { weight: number; extra: number } {
  const { weights: aWeights, free: bFree } = fontOf(sId)
  const iHigh = aWeights.at(-1)!
  if (bFree) return { weight: Math.max(aWeights[0], Math.min(iHigh, iWeight)), extra: 0 }
  const iNear = aWeights.reduce((iOne, iOther) => (Math.abs(iOther - iWeight) < Math.abs(iOne - iWeight) ? iOther : iOne))
  return { weight: iNear, extra: aWeights.length === 1 ? Math.max(0, iWeight - iHigh) / 500 * 0.05 : 0 }
}
/** All letters are measured and painted from this size: scaled, they are the same at any other. */
export const EM = 100
export const penFont = (sId: string, iWeight: number): string => `${strokeOf(sId, iWeight).weight} ${EM}px "${familyOf(sId)}", "Archivo", sans-serif`

export interface Size {
  /** What it takes up, in ems of its own size. */
  wide: number
  /** How far its ink goes, from where it begins. */
  left: number
  right: number
  up: number
  down: number
}
export type Measure = (sText: string, sFont: string, iWeight: number) => Size
let oPen: CanvasRenderingContext2D | undefined
const mSizes = new Map<string, Size>()
export const measure: Measure = (sText, sFont, iWeight) => {
  const sName = `${sFont} ${iWeight} ${sText}`
  const oKept = mSizes.get(sName)
  if (oKept) return oKept
  oPen ??= document.createElement('canvas').getContext('2d')!
  oPen.font = penFont(sFont, iWeight)
  const { width: fWide, actualBoundingBoxLeft: fLeft, actualBoundingBoxRight: fRight, actualBoundingBoxAscent: fUp, actualBoundingBoxDescent: fDown } = oPen.measureText(sText)
  const oSize = { wide: fWide / EM, left: -fLeft / EM, right: fRight / EM, up: fUp / EM, down: fDown / EM }
  // What is measured while the letters are on their way is not worth keeping
  if (mFaces.get(sFont)?.ready) {
    if (mSizes.size > 4000) mSizes.clear()
    mSizes.set(sName, oSize)
  }
  return oSize
}
