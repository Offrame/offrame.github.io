/* The filters. Each one is a mixture of the same controls that the person has, plus a few that only filters use:
   black and white, and colour in the dark and in the light. */

import type { Tone } from './tone'

export interface Filter {
  id: string
  name: string
  tone: Partial<Tone>
}
export interface FilterGroup {
  id: string
  name: string
  filters: Filter[]
}
type Colour = [red: number, green: number, blue: number]
/** Colour for the dark and for the light. */
const tinted = ([lowRed, lowGreen, lowBlue]: Colour, [highRed, highGreen, highBlue]: Colour = [0, 0, 0]): Partial<Tone> => ({ lowRed, lowGreen, lowBlue, highRed, highGreen, highBlue })
/** Black and white, and how much more or less than usual each colour counts. */
const grey = (monoRed = 0, monoGreen = 0, monoBlue = 0): Partial<Tone> => ({ mono: 1, monoRed, monoGreen, monoBlue })
/** Hue, saturation and light of some families: red, orange, yellow, green, aqua, blue, purple and magenta. */
const FAMILIES = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const
const bands = (oSome: Partial<Record<(typeof FAMILIES)[number], Colour>>): Partial<Tone> => ({ bands: FAMILIES.flatMap((sFamily) => oSome[sFamily] ?? [0, 0, 0]) })
const group = (id: string, name: string, oFilters: Record<string, Partial<Tone>>): FilterGroup => ({
  id, name, filters: Object.entries(oFilters).map(([sName, tone]) => ({ id: `${id}-${sName.normalize('NFD').replace(/[^\p{L} ]/gu, '').toLowerCase().replaceAll(' ', '-')}`, name: sName, tone })),
})

export const FILTERS: FilterGroup[] = [
  group('gym', 'Gimnasio', {
    Hierro: { contrast: 0.5, detail: 0.9, saturation: -0.4, bright: -0.1, vignette: 0.4, sharpen: 0.35 },
    Volumen: { detail: 1.3, contrast: 0.3, shadows: -0.15, highlights: -0.2, sharpen: 0.3, vibrance: 0.1 },
    Bronce: { contrast: 0.35, detail: 0.7, warm: 0.3, vibrance: 0.2, vignette: 0.3, ...tinted([0.03, 0.01, -0.03], [0.03, 0.01, -0.03]), ...bands({ orange: [-0.1, 0.18, -0.08], red: [0.2, 0.1, -0.1] }) },
    'Definición': { detail: 1.6, sharpen: 0.7, contrast: 0.25, saturation: -0.12 },
    'Sala fría': { contrast: 0.4, detail: 0.7, warm: -0.4, saturation: -0.18, vignette: 0.3, ...tinted([-0.02, 0.01, 0.05]) },
    Focos: { gain: 0.25, contrast: 0.55, detail: 0.6, vignette: 0.75, highlights: -0.25, warm: 0.08 },
    Magnesio: { contrast: 0.35, detail: 0.8, saturation: -0.62, bright: 0.12, grain: 0.35, fade: 0.1 },
    Asfalto: { ...grey(0.1, -0.05, -0.05), mono: 0.78, contrast: 0.5, detail: 1, grain: 0.4, bright: -0.08 },
    'Tensión': { contrast: 0.65, detail: 0.8, saturation: -0.28, bright: -0.18, warm: -0.12, sharpen: 0.3, vignette: 0.35 },
    'Última serie': { bright: -0.28, contrast: 0.7, saturation: -0.35, detail: 0.9, vignette: 0.7, ...tinted([0, 0.01, 0.03], [0.03, 0.01, -0.02]) },
    'Congestión': { detail: 1, contrast: 0.35, vibrance: 0.3, ...bands({ red: [0.15, 0.3, -0.12], orange: [-0.18, 0.28, -0.1] }), highlights: -0.15 },
    Acero: { saturation: -0.5, contrast: 0.45, detail: 1.1, sharpen: 0.4, ...tinted([-0.02, 0.02, 0.06], [0, 0.01, 0.03]), highlights: -0.1 },
    Disco: { contrast: 0.45, detail: 0.5, ...tinted([0.02, -0.02, 0.07], [0.05, -0.01, 0.02]), vibrance: 0.25, vignette: 0.35 },
    Barra: { contrast: 0.4, detail: 0.85, warm: 0.12, saturation: -0.3, ...tinted([0.01, 0.02, 0], [0.04, 0.02, -0.03]), sharpen: 0.25 },
    Sudor: { detail: 1.25, highlights: 0.35, contrast: 0.3, saturation: -0.1, sharpen: 0.5, warm: 0.08 },
    Madrugada: { bright: -0.15, warm: -0.28, contrast: 0.35, detail: 0.6, fade: 0.18, saturation: -0.25, ...tinted([0, 0.02, 0.07], [0.05, 0.02, -0.03]) },
    Tiza: { ...grey(0.15, 0, -0.1), contrast: 0.3, detail: 0.9, bright: 0.15, highlights: 0.15, grain: 0.25 },
    Vascular: { ...grey(-0.25, 0.3, 0.1), contrast: 0.45, detail: 1.6, sharpen: 0.55, bright: -0.05 },
    Competición: { contrast: 0.4, detail: 0.9, warm: 0.38, vibrance: 0.35, vignette: 0.5, bright: -0.1, ...bands({ orange: [-0.15, 0.3, -0.18], yellow: [-0.3, 0.1, -0.05] }) },
    Podio: { gain: 0.15, contrast: 0.4, detail: 0.7, vibrance: 0.4, highlights: -0.3, sharpen: 0.3, vignette: 0.2 },
  }),
  group('bw', 'Blanco y negro', {
    Plata: { ...grey(), contrast: 0.12, detail: 0.15 },
    'Carbón': { ...grey(0.2, -0.1, -0.1), contrast: 0.65, bright: -0.18, detail: 0.5 },
    Ceniza: { ...grey(), contrast: -0.12, fade: 0.45, grain: 0.2 },
    Retrato: { ...grey(0.35, -0.25, -0.1), bright: 0.16, contrast: 0.18, glow: 0.18, detail: -0.15 },
    Medianoche: { ...grey(0.25, -0.1, -0.15), bright: -0.4, contrast: 0.45, vignette: 0.6, ...tinted([-0.01, 0, 0.03]) },
    Papel: { ...grey(), fade: 0.3, contrast: 0.05, ...tinted([0.05, 0.02, -0.01], [0.03, 0.01, -0.05]) },
    Tinta: { ...grey(0.1, 0, -0.1), contrast: 1.15, detail: 0.3 },
    Tormenta: { ...grey(0.5, -0.1, -0.4), contrast: 0.45, detail: 1, bright: -0.1 },
    Grano: { ...grey(), contrast: 0.35, grain: 0.95, fade: 0.12 },
    Selenio: { ...grey(), contrast: 0.3, detail: 0.3, ...tinted([0.035, -0.005, 0.045], [0.01, 0, -0.01]) },
  }),
  group('vivid', 'Alta saturación', {
    Vivo: { vibrance: 0.7, saturation: 0.12, contrast: 0.15, detail: 0.15 },
    Verano: { vibrance: 0.5, saturation: 0.12, warm: 0.28, gain: 0.12, contrast: 0.12 },
    'Trópico': { vibrance: 0.6, saturation: 0.15, ...bands({ aqua: [-0.1, 0.45, 0.1], blue: [-0.35, 0.3, 0.05], green: [0.15, 0.3, 0] }), contrast: 0.12 },
    Caramelo: { vibrance: 0.55, warm: 0.34, tint: 0.1, fade: 0.14, ...tinted([0.03, 0, 0.02]), ...bands({ orange: [-0.1, 0.2, 0.05] }) },
    'Flúor': { saturation: 0.5, vibrance: 0.5, contrast: 0.25, ...bands({ magenta: [0, 0.3, 0.15], green: [-0.1, 0.4, 0.15], aqua: [0, 0.3, 0.15] }) },
    Feria: { saturation: 0.42, vibrance: 0.3, contrast: 0.2, gain: 0.1, tint: 0.08 },
    Mango: { warm: 0.42, vibrance: 0.5, ...bands({ yellow: [-0.35, 0.35, 0.05], orange: [0, 0.3, 0] }), contrast: 0.12 },
    Coral: { vibrance: 0.45, tint: 0.16, warm: 0.14, ...bands({ red: [0.25, 0.3, 0.12], orange: [-0.25, 0.25, 0.05], blue: [-0.3, 0.1, 0] }) },
    Jungla: { vibrance: 0.5, ...bands({ green: [0.1, 0.5, -0.1], yellow: [0.35, 0.35, -0.05] }), contrast: 0.25, detail: 0.3 },
    Cobalto: { vibrance: 0.4, contrast: 0.28, warm: -0.1, ...bands({ blue: [0.05, 0.55, -0.15], aqua: [0.35, 0.4, -0.1], orange: [0, 0.15, 0] }) },
  }),
  group('dream', 'Ensueño', {
    Nube: { glow: 0.75, bright: 0.18, contrast: -0.08, fade: 0.28, saturation: -0.12 },
    'Algodón': { glow: 0.6, bright: 0.15, fade: 0.3, tint: 0.14, ...tinted([0.04, 0.01, 0.05], [0.02, 0, 0.01]) },
    Bruma: { fade: 0.6, contrast: -0.15, saturation: -0.3, glow: 0.4, ...tinted([0.01, 0.02, 0.05]) },
    Pastel: { bright: 0.24, fade: 0.34, vibrance: 0.3, contrast: -0.12, saturation: -0.12, shadows: 0.3 },
    Siesta: { warm: 0.34, glow: 0.5, fade: 0.28, bright: 0.1, ...tinted([0.05, 0.02, -0.01], [0.02, 0.01, -0.04]) },
    Vapor: { warm: -0.22, glow: 0.65, fade: 0.38, saturation: -0.22, bright: 0.14, ...tinted([0, 0.02, 0.05]) },
    'Pétalo': { tint: 0.22, warm: 0.1, glow: 0.45, fade: 0.2, vibrance: 0.15, bright: 0.12, ...tinted([0.05, 0, 0.03]) },
    Lavanda: { ...tinted([0.05, 0.01, 0.09], [0.01, 0, 0.03]), glow: 0.45, fade: 0.25, saturation: -0.12, bright: 0.1, tint: 0.08 },
    Miel: { warm: 0.5, glow: 0.7, bright: 0.08, contrast: 0.08, ...tinted([0.05, 0.02, -0.03], [0.02, 0.01, -0.05]) },
    Aurora: { glow: 0.55, ...tinted([0.01, 0.04, 0.09], [0.06, 0.01, 0.01]), vibrance: 0.3, fade: 0.16, contrast: 0.05 },
  }),
  group('nature', 'Naturaleza', {
    Bosque: { ...bands({ green: [0.12, 0.1, -0.14], yellow: [0.4, 0, -0.08] }), contrast: 0.2, detail: 0.35, warm: 0.05, ...tinted([0, 0.015, 0]) },
    Cumbre: { detail: 0.65, contrast: 0.18, warm: -0.12, vibrance: 0.3, highlights: -0.3, ...bands({ blue: [0, 0.2, -0.16] }) },
    Atardecer: { warm: 0.55, tint: 0.14, vibrance: 0.35, contrast: 0.15, highlights: -0.3, ...tinted([0.03, -0.01, 0.04], [0.05, 0.01, -0.04]) },
    Musgo: { ...bands({ green: [-0.15, -0.3, -0.12], yellow: [0.3, -0.25, 0] }), fade: 0.18, contrast: 0.12, warm: 0.08, ...tinted([0.01, 0.02, 0]) },
    'Río': { warm: -0.24, detail: 0.35, vibrance: 0.28, gain: 0.08, ...bands({ aqua: [-0.05, 0.2, 0.05], blue: [-0.15, 0.15, 0] }) },
    'Otoño': { ...bands({ green: [-0.75, 0.05, 0], yellow: [-0.45, 0.25, 0], orange: [-0.1, 0.2, 0] }), warm: 0.22, contrast: 0.15, fade: 0.08 },
    'Océano': { ...bands({ aqua: [0.15, 0.4, -0.05], blue: [-0.12, 0.35, -0.08] }), warm: -0.14, contrast: 0.2, detail: 0.35 },
    Pradera: { ...bands({ green: [-0.05, 0.3, 0.12], yellow: [0.2, 0.2, 0.05], blue: [-0.1, 0.15, 0.05] }), gain: 0.1, vibrance: 0.25, shadows: 0.2 },
    Duna: { warm: 0.3, saturation: -0.15, contrast: 0.12, detail: 0.3, fade: 0.12, ...tinted([0.04, 0.02, -0.01]) },
    Nieve: { bright: 0.14, warm: -0.18, highlights: -0.15, detail: 0.35, saturation: -0.1, contrast: 0.1, ...bands({ blue: [0, 0.15, 0] }) },
  }),
]
const mById = new Map(FILTERS.flatMap(({ filters: aFilters }) => aFilters.map((oFilter) => [oFilter.id, oFilter])))
export const filterById = (sId: string): Filter | undefined => mById.get(sId)
