/* What is on the desk while editing: which tool is in hand and how it is set. It is not part of the project. */

import { inject, provide, reactive, shallowRef, type InjectionKey, type ShallowRef } from 'vue'
import { hasCurve, PLAIN, type Curve, type Dial, type Recipe } from '../engine/recipe'
import type { IconName } from '../ui/icons'
import type { Session } from '../project/session'
import type { Crop } from '../project/crop'
import type { Preview } from './preview'

export type ToolId = 'adjust' | 'filters' | 'text' | 'draw' | 'erase' | 'crop' | 'stickers' | 'face' | 'layers'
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
  { id: 'text', name: 'Texto', icon: 'text', later: 'Texto siempre editable, con contornos, sombra, fondo, curva y colocado detrás de lo que quieras.' },
  { id: 'draw', name: 'Dibujar', icon: 'draw', later: 'Pinceles, formas, flechas y censura, en mosaico o con bloque opaco.' },
  { id: 'erase', name: 'Borrador', icon: 'erase', later: 'Borrar lo que sobra copiando lo que hay alrededor, y un tampón de clonar.' },
  { id: 'crop', name: 'Recortar', icon: 'crop' },
  { id: 'stickers', name: 'Stickers', icon: 'sticker', later: 'Recortar algo de una foto y colocarlo encima como una capa.' },
  { id: 'face', name: 'Retoque', icon: 'face', later: 'Retoque facial. Necesita IA dentro del móvil y está por decidir.' },
  { id: 'layers', name: 'Capas', icon: 'layers' },
]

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

export type LayerView = 'list' | 'blend' | 'place' | 'mask'
export interface Desk {
  tool: ToolId
  /** Closed, only the photo is left. The tool stays as it was, for when it is opened again. */
  open: boolean
  /** Where each group of adjustments was left. */
  group: number
  dials: Record<string, string>
  layerView: LayerView
  adjustView: 'dials' | 'bands' | 'curve'
  /** Which of the lines of the curve is in hand. */
  line: keyof Curve
  /** What is being cropped, while it is being decided. */
  crop: Crop | null
  apart: boolean
  /** On a wide screen the layers are always in sight. */
  wide: boolean
  brush: { kind: 'hide' | 'show' | 'ramp'; size: number; soft: number; veil: boolean }
}
const SESSION: InjectionKey<Session> = Symbol('session')
const DESK: InjectionKey<Desk> = Symbol('desk')
const PREVIEW: InjectionKey<ShallowRef<Preview | null>> = Symbol('preview')

export function setDesk(oSession: Session): { desk: Desk; preview: ShallowRef<Preview | null> } {
  const oDesk = reactive<Desk>({ tool: 'adjust', open: true, group: 0, dials: {}, layerView: 'list', adjustView: 'dials', line: 'all', crop: null, apart: false, wide: false, brush: { kind: 'hide', size: 48, soft: 50, veil: false } })
  const oPreview = shallowRef<Preview | null>(null)
  provide(SESSION, oSession)
  provide(DESK, oDesk)
  provide(PREVIEW, oPreview)
  return { desk: oDesk, preview: oPreview }
}
export const useSession = (): Session => inject(SESSION)!
export const useDesk = (): Desk => inject(DESK)!
export const usePreview = (): ShallowRef<Preview | null> => inject(PREVIEW)!

/** Layers can be moved while the layers are in hand, and not while a mask is being painted. */
export const canMove = (oDesk: Desk): boolean => oDesk.open && (oDesk.wide || oDesk.tool === 'layers') && oDesk.layerView !== 'mask' && !oDesk.apart && !oDesk.crop
export const isMasking = (oDesk: Desk): boolean => oDesk.open && (oDesk.wide || oDesk.tool === 'layers') && oDesk.layerView === 'mask' && !oDesk.crop
export const isCropping = (oDesk: Desk): boolean => !!oDesk.crop
