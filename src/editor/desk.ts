/* What is on the desk while editing: which tool is in hand and how it is set. It is not part of the project. */

import { inject, provide, reactive, shallowRef, type InjectionKey, type ShallowRef } from 'vue'
import { PLAIN, type Recipe } from '../engine/recipe'
import type { IconName } from '../ui/icons'
import type { Session } from '../project/session'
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
  { id: 'filters', name: 'Filtros', icon: 'filters', later: 'Filtros propios por grupos: gimnasio, blanco y negro, alta saturación, ensueño y naturaleza.' },
  { id: 'text', name: 'Texto', icon: 'text', later: 'Texto siempre editable, con contornos, sombra, fondo, curva y colocado detrás de lo que quieras.' },
  { id: 'draw', name: 'Dibujar', icon: 'draw', later: 'Pinceles, formas, flechas y censura, en mosaico o con bloque opaco.' },
  { id: 'erase', name: 'Borrador', icon: 'erase', later: 'Borrar lo que sobra copiando lo que hay alrededor, y un tampón de clonar.' },
  { id: 'crop', name: 'Recortar', icon: 'crop', later: 'Proporciones fijas y libre, girar, enderezar y corregir la perspectiva.' },
  { id: 'stickers', name: 'Stickers', icon: 'sticker', later: 'Recortar algo de una foto y colocarlo encima como una capa.' },
  { id: 'face', name: 'Retoque', icon: 'face', later: 'Retoque facial. Necesita IA dentro del móvil y está por decidir.' },
  { id: 'layers', name: 'Capas', icon: 'layers' },
]

export interface Control {
  id: keyof Recipe
  name: string
  min: number
}
export const CONTROLS: { name: string; controls: Control[] }[] = [
  { name: 'Luz', controls: [{ id: 'exposure', name: 'Exposición', min: -100 }, { id: 'contrast', name: 'Contraste', min: -100 }, { id: 'shadow', name: 'Sombra', min: -100 }] },
  { name: 'Color', controls: [{ id: 'saturation', name: 'Saturación', min: -100 }, { id: 'warmth', name: 'Cálido', min: -100 }, { id: 'fade', name: 'Fundido', min: 0 }] },
  { name: 'Detalles', controls: [{ id: 'vignette', name: 'Viñeta', min: -100 }] },
]
export const isTouched = (oRecipe: Recipe, aControls: Control[]): boolean => aControls.some(({ id: sId }) => oRecipe[sId] !== PLAIN[sId])

export type LayerView = 'list' | 'blend' | 'place' | 'mask'
export interface Desk {
  tool: ToolId
  layerView: LayerView
  apart: boolean
  /** On a wide screen the layers are always in sight. */
  wide: boolean
  brush: { kind: 'hide' | 'show' | 'ramp'; size: number; soft: number; veil: boolean }
}
const SESSION: InjectionKey<Session> = Symbol('session')
const DESK: InjectionKey<Desk> = Symbol('desk')
const PREVIEW: InjectionKey<ShallowRef<Preview | null>> = Symbol('preview')

export function setDesk(oSession: Session): { desk: Desk; preview: ShallowRef<Preview | null> } {
  const oDesk = reactive<Desk>({ tool: 'adjust', layerView: 'list', apart: false, wide: false, brush: { kind: 'hide', size: 48, soft: 50, veil: false } })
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
export const canMove = (oDesk: Desk): boolean => (oDesk.wide || oDesk.tool === 'layers') && oDesk.layerView !== 'mask' && !oDesk.apart
export const isMasking = (oDesk: Desk): boolean => (oDesk.wide || oDesk.tool === 'layers') && oDesk.layerView === 'mask'
