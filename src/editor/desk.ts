/* What is on the desk while editing: which tool is in hand and how it is set. It is not part of the project. */

import { inject, provide, reactive, shallowRef, type InjectionKey, type Raw, type ShallowRef } from 'vue'
import type { Cover } from '../engine/renderer'
import { canGrow, shapeOf, type BrushId, type ShapeId } from '../ink/ink'
import type { Cutting } from '../cut/cutting'
import { DRESSES, type Dress } from '../sticker/sticker'
import { hasCurve, PLAIN, type Box, type Spot, type Curve, type Dial, type Recipe } from '../engine/recipe'
import type { IconName } from '../ui/icons'
import type { Crop } from '../project/crop'
import type { Pass } from '../fill/patch'
import { isOut, isStill } from '../project/groups'
import { isMoving, movingIn, type AdjustLayer, type Doc, type DrawLayer, type Fix, type Layer, type PhotoLayer } from '../project/model'
import type { Session } from '../project/session'
import type { Stretch } from '../text/spans'
import type { Deck } from '../film/deck'
import type { Following } from '../film/following'
import type { Listened } from '../film/listen'
import { isPiece } from '../film/strip'
import type { Preview } from './preview'

export type ToolId = 'film' | 'tunes' | 'page' | 'grid' | 'adjust' | 'filters' | 'text' | 'draw' | 'erase' | 'crop' | 'stickers' | 'face' | 'layers'
export interface Tool {
  id: ToolId
  name: string
  icon: IconName
  /** What it will be, for those that are not here yet. */
  later?: string
}
/** The order never changes, not even for what is still locked: the hand learns where things are. */
export const TOOLS: Tool[] = [
  { id: 'adjust', name: 'Ajustar', icon: 'adjust' },
  { id: 'filters', name: 'Filtros', icon: 'filters' },
  { id: 'text', name: 'Texto', icon: 'text' },
  { id: 'draw', name: 'Dibujar', icon: 'draw' },
  { id: 'erase', name: 'Borrador', icon: 'erase' },
  { id: 'crop', name: 'Recortar', icon: 'crop' },
  { id: 'stickers', name: 'Stickers', icon: 'sticker' },
  { id: 'face', name: 'Retoque', icon: 'face', later: 'Retoque facial. Necesita IA dentro del móvil y está por decidir.' },
  { id: 'layers', name: 'Capas', icon: 'layers' },
]

/** What a film has. A frame is not rubbed out nor cropped: its page has a shape, and each piece is placed on it. */
const FILM_TOOLS: Tool[] = [{ id: 'film', name: 'Montaje', icon: 'film' }, ...TOOLS.filter(({ id: sId }) => ['adjust', 'filters', 'text', 'draw', 'stickers'].includes(sId)), { id: 'tunes', name: 'Sonido', icon: 'sound' }, { id: 'page', name: 'Formato', icon: 'crop' }, ...TOOLS.filter(({ id: sId }) => sId === 'layers')]
/** A collage has a tool of its own, which comes first, and its page is not cropped: it is shared out. */
export const toolsOf = (oDoc: Doc): Tool[] => (oDoc.film ? FILM_TOOLS : oDoc.grid ? [{ id: 'grid', name: 'Collage', icon: 'grid' }, ...TOOLS.filter(({ id: sId }) => sId !== 'crop')] : TOOLS)

export type GridView = 'layout' | 'cells' | 'borders' | 'back' | 'page' | 'sound'
const GRID_VIEWS: { id: GridView; name: string }[] = [{ id: 'layout', name: 'Plantillas' }, { id: 'borders', name: 'Bordes' }, { id: 'back', name: 'Fondo' }, { id: 'page', name: 'Formato' }, { id: 'cells', name: 'Huecos' }]
/** What is heard only matters when something moves. */
export const gridViewsOf = (oDoc: Doc): { id: GridView; name: string }[] => (movingIn(oDoc).length ? [GRID_VIEWS[0], { id: 'sound', name: 'Sonido' }, ...GRID_VIEWS.slice(1)] : GRID_VIEWS)

export interface Control {
  id: Dial
  name: string
  min: number
}
const both = (id: Dial, name: string): Control => ({ id, name, min: -100 })
const up = (id: Dial, name: string): Control => ({ id, name, min: 0 })
export interface ControlGroup {
  name: string
  controls: Control[]
  /** Those that need more than one line, and open a view of their own. */
  views?: { id: 'bands' | 'curve'; name: string }[]
}
export const CONTROLS: ControlGroup[] = [
  { name: 'Luz', controls: [both('brightness', 'Brillo'), both('contrast', 'Contraste'), both('exposure', 'Exposición'), both('lux', 'Lux'), both('highlights', 'Luces'), both('shadow', 'Sombra'), both('ambience', 'Ambiente')] },
  { name: 'Color', controls: [both('saturation', 'Saturación'), both('warmth', 'Cálido'), both('tint', 'Tono'), both('vibrance', 'Intensidad'), up('fade', 'Fundido')], views: [{ id: 'bands', name: 'HSL' }, { id: 'curve', name: 'Curva' }] },
  { name: 'Detalles', controls: [up('sharpen', 'Enfocar'), both('clarity', 'Claridad'), up('grain', 'Partículas'), up('split', 'Dispersión'), both('vignette', 'Viñeta')] },
  { name: 'Iluminación', controls: [up('natural', 'Natural'), up('weak', 'Poca luz'), up('backlight', 'Contraluz'), up('fix', 'Corregir'), up('glow', 'Ambiente')] },
]
export const isTouched = (oRecipe: Recipe, { controls: aControls, views: aViews }: ControlGroup): boolean =>
  aControls.some(({ id: sId }) => oRecipe[sId] !== PLAIN[sId]) || !!aViews?.some(({ id: sId }) => (sId === 'bands' ? oRecipe.bands?.some(Boolean) : hasCurve(oRecipe.curve)))

/** The eight families of colour, in the order in which the shader knows them. */
export const FAMILIES = [
  { name: 'Rojo', colour: '#f2554e' }, { name: 'Naranja', colour: '#f39a3d' }, { name: 'Amarillo', colour: '#ecd046' }, { name: 'Verde', colour: '#5cc35c' },
  { name: 'Agua', colour: '#45c6c6' }, { name: 'Azul', colour: '#4b82ee' }, { name: 'Morado', colour: '#9562e8' }, { name: 'Magenta', colour: '#e65cb8' },
]
export const LINES: { id: keyof Curve; name: string; colour: string }[] = [
  { id: 'all', name: 'Todo', colour: '#ffffff' }, { id: 'red', name: 'Rojo', colour: '#ff6b62' }, { id: 'green', name: 'Verde', colour: '#6ddb6d' }, { id: 'blue', name: 'Azul', colour: '#6d9dff' },
]

export type TextView = 'styles' | 'font' | 'format' | 'colour' | 'outline' | 'shadow' | 'back' | 'bend' | 'gaps' | 'behind'
export const TEXT_VIEWS: { id: TextView; name: string }[] = [
  { id: 'styles', name: 'Estilos' }, { id: 'font', name: 'Fuente' }, { id: 'format', name: 'Formato' }, { id: 'colour', name: 'Color' }, { id: 'outline', name: 'Contorno' },
  { id: 'shadow', name: 'Sombra' }, { id: 'back', name: 'Fondo' }, { id: 'bend', name: 'Curva' }, { id: 'gaps', name: 'Espaciado' }, { id: 'behind', name: 'Detrás' },
]

export type InkView = 'brush' | 'shape' | 'cover' | 'rub'
/** How what is drawn by hand will be. Sizes are in points of the screen: the closer it is seen, the finer it is drawn. */
export interface InkDesk {
  view: InkView
  brush: BrushId
  shape: ShapeId
  colour: string
  opacity: number
  filled: boolean
  sizes: Record<InkView, number>
  /** With what it is covered and how: by hand, or a whole area in one go. */
  cover: Cover['kind']
  covers: Record<Cover['kind'], number>
  coverColour: string
  way: 'brush' | 'box' | 'oval'
  /** The next stroke begins a layer of its own. */
  fresh: boolean
}

/** Putting a photo right: taking something away, or copying one part of it onto another. */
export interface EraseDesk {
  way: 'fill' | 'clone'
  size: number
  /** Per cent, only for copying. */
  soft: number
  /** Where it is copied from, in fractions of the photo, until the first stroke says how far that is from where it goes. */
  origin: Spot | null
  away: Spot | null
  busy: boolean
  /** The last thing that was taken away, in case it has to be tried in another way. */
  last: { pass: Pass; seed: number; before: Fix[]; /** The face of the photo after it. */ face: string } | null
}
export interface Trimmed {
  name: string
  picture: string
  cut: string
  part: Box
  /** Width of the whole photo divided by its height. */
  whole: number
  thumb: string
}

/** What is open of the piece in hand, if anything. */
export type FilmView = '' | 'speed' | 'volume' | 'join' | 'frame' | 'steady' | 'better' | 'figure' | 'gesture'
export interface FilmDesk {
  view: FilmView
  /** The piece whose change with the one before is being chosen. */
  join: string
  /** The sound in hand, when it is not one of the videos. */
  tune: string
  /** What something is going to be followed for. */
  purpose: 'alone' | 'near'
}
/** The subtitles that are made on their own. */
export interface CueDesk {
  open: boolean
  /** What was heard the last time, for sharing it out again among more people or fewer. */
  heard: Raw<Listened> | null
  people: number
}
export type LayerView = 'list' | 'blend' | 'place' | 'mask'
export interface Desk {
  tool: ToolId
  /** Closed, only the photo is left. The tool stays as it was, for when it is opened again. */
  open: boolean
  /** Where each group of adjustments was left. */
  group: number
  dials: Record<string, string>
  film: FilmDesk
  cues: CueDesk
  layerView: LayerView
  textView: TextView
  /** The words in hand. None are all of them. */
  words: Stretch[]
  /** The keyboard is open and the text is being written. */
  writing: boolean
  /** Opens the keyboard on the chosen text. Whoever has the place to write gives it. */
  write: ((bAll?: boolean) => void) | null
  ink: InkDesk
  erase: EraseDesk
  gridView: GridView
  /** The cell of the collage that is in hand, which may be empty. */
  cell: string
  /** The next cell that is touched is joined to the one in hand. */
  joining: boolean
  /** What is being cut out of a photo, while it is. */
  cut: Raw<Cutting> | null
  /** What is being pointed at in a video, and then followed. */
  follow: Raw<Following> | null
  /** What has been cut out since the project was opened, to put it again. It goes away when the project is closed. */
  tray: Trimmed[]
  /** What the next sticker will have around it. */
  dress: Dress
  /** Waiting for a colour to be taken from the photo. */
  picking: ((sColour: string) => void) | null
  adjustView: 'dials' | 'bands' | 'curve'
  /** Which of the lines of the curve is in hand. */
  line: keyof Curve
  /** What is being cropped, while it is being decided. */
  crop: Crop | null
  apart: boolean
  /** The group whose layers are in sight. */
  unfolded: string
  /** The layers that are being chosen to go together, while they are. */
  gather: string[] | null
  /** On a wide screen the layers are always in sight. */
  wide: boolean
  brush: { kind: 'hide' | 'show' | 'ramp'; size: number; soft: number; veil: boolean }
}
const SESSION: InjectionKey<Session> = Symbol('session')
const DESK: InjectionKey<Desk> = Symbol('desk')
const PREVIEW: InjectionKey<ShallowRef<Preview | null>> = Symbol('preview')
const DECK: InjectionKey<Deck> = Symbol('deck')
/** What moves the film, for whoever is in one. */
export const setDeck = (oDeck: Deck): void => provide(DECK, oDeck)
export const useDeck = (): Deck => inject(DECK)!

export function setDesk(oSession: Session): { desk: Desk; preview: ShallowRef<Preview | null> } {
  const oDesk = reactive<Desk>({ tool: oSession.whole.value.film ? 'film' : oSession.doc.value.grid ? 'grid' : 'adjust', film: { view: '', join: '', tune: '', purpose: 'near' }, cues: { open: false, heard: null, people: 1 }, gridView: 'layout', cell: '', joining: false, open: true, group: 0, dials: {}, layerView: 'list', textView: 'styles', words: [], writing: false, write: null, picking: null, ink: { view: 'brush', brush: 'pen', shape: 'arrow', colour: '#ff4fa8', opacity: 100, filled: false, sizes: { brush: 10, shape: 7, cover: 46, rub: 40 }, cover: 'mosaic', covers: { mosaic: 35, blur: 45, solid: 50 }, coverColour: '#000000', way: 'brush', fresh: false }, erase: { way: 'fill', size: 40, soft: 50, origin: null, away: null, busy: false, last: null }, cut: null, follow: null, tray: [], dress: DRESSES[1].dress, adjustView: 'dials', line: 'all', crop: null, apart: false, unfolded: '', gather: null, wide: false, brush: { kind: 'hide', size: 48, soft: 50, veil: false } })
  const oPreview = shallowRef<Preview | null>(null)
  provide(SESSION, oSession)
  provide(DESK, oDesk)
  provide(PREVIEW, oPreview)
  return { desk: oDesk, preview: oPreview }
}
export const useSession = (): Session => inject(SESSION)!
export const useDesk = (): Desk => inject(DESK)!
export const usePreview = (): ShallowRef<Preview | null> => inject(PREVIEW)!

const hasLayers = (oDesk: Desk): boolean => oDesk.wide || oDesk.tool === 'layers'
const hasText = (oDesk: Desk, oLayer?: Layer): boolean => oDesk.tool === 'text' && oLayer?.kind === 'text'
const isFree = (oDesk: Desk): boolean => oDesk.open && !oDesk.apart && !oDesk.crop && !oDesk.cut && !oDesk.follow && !oDesk.picking
/** One finger draws. */
export const isDrawing = (oDesk: Desk): boolean => isFree(oDesk) && oDesk.tool === 'draw'
/** And it takes things away from the photo, or copies them. */
export const isErasing = (oDesk: Desk): boolean => isFree(oDesk) && oDesk.tool === 'erase'
/** One finger moves the photos of a collage inside their cells, and the borders between them. */
export const isSharing = (oDesk: Desk): boolean => isFree(oDesk) && oDesk.tool === 'grid'
/** The photo that is put right: the one in hand or, if it is another thing, the first one. One that is locked can be put right
    all the same, and a video cannot. */
export const photoIn = (oDoc: Doc, oLayer?: Layer): PhotoLayer | undefined => (isMoving(oLayer) ? undefined : [oLayer, ...oDoc.layers].find((oOne): oOne is PhotoLayer => oOne?.kind === 'photo' && !isMoving(oOne) && !isOut(oDoc, oOne)))
/** A layer can be moved while the layers, or its text, are in hand, and not while what hides it is being painted. While
    drawing, only a shape can: to draw on top of something is not to move it. */
export function canMove(oDesk: Desk, oLayer?: Layer): boolean {
  if (!isFree(oDesk)) return false
  if (['erase', 'grid', 'tunes', 'page'].includes(oDesk.tool)) return false
  // What the whole film stands on is not moved by chance: it has to be asked for
  if (isPiece(oLayer)) return (oDesk.tool === 'film' && oDesk.film.view === 'frame') || (oDesk.tool === 'layers' && oDesk.layerView !== 'mask') || (oDesk.wide && oDesk.tool !== 'draw' && oDesk.layerView === 'place')
  if (oDesk.tool === 'film') return true
  if (oDesk.tool === 'draw') return oDesk.ink.view === 'shape' && !!shapeOf(oLayer)
  if (oDesk.tool === 'stickers' && oLayer?.kind === 'sticker') return true
  return hasText(oDesk, oLayer) ? oDesk.textView !== 'behind' : hasLayers(oDesk) && oDesk.layerView !== 'mask'
}
export const isMasking = (oDesk: Desk, oLayer?: Layer): boolean => isFree(oDesk) && !['draw', 'stickers', 'erase', 'grid'].includes(oDesk.tool) && (hasText(oDesk, oLayer) ? oDesk.textView === 'behind' : hasLayers(oDesk) && oDesk.layerView === 'mask')
export const isCropping = (oDesk: Desk): boolean => !!oDesk.crop

/** The drawing that goes on growing: the one in hand or, if it is another thing, the one that is on top of everything.
    To rub out, any that can be seen will do. */
export function drawingIn(oDesk: Desk, oDoc: Doc, oLayer?: Layer, bRub = false): DrawLayer | undefined {
  const isGood = (oOne?: Layer): oOne is DrawLayer => oOne?.kind === 'draw' && !isOut(oDoc, oOne) && !isStill(oDoc, oOne) && (bRub || (!shapeOf(oOne) && canGrow(oOne)))
  if (!bRub && oDesk.ink.fresh) return undefined
  if (isGood(oLayer)) return oLayer
  const oTop = bRub ? oDoc.layers.findLast(isGood) : oDoc.layers.at(-1)
  return isGood(oTop) ? oTop : undefined
}
/** The layer that covers in the way that is chosen, if there is one. */
export const coverIn = (oDesk: Desk, oDoc: Doc): AdjustLayer | undefined => oDoc.layers.findLast((oLayer): oLayer is AdjustLayer => oLayer.kind === 'adjust' && oLayer.cover?.kind === oDesk.ink.cover && !isStill(oDoc, oLayer) && !isOut(oDoc, oLayer))
