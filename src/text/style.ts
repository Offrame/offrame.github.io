/* What a text is: its words, how they look and which of them look different. Like a recipe, it is in the units
   that the person sees, and it knows nothing about how it is drawn. An em is the height of its letters. */

export type Fill =
  | { kind: 'colour'; colour: string }
  /** From one colour to another. The angle is in degrees: 0 goes from left to right, 90 from top to bottom. */
  | { kind: 'blend'; colours: string[]; angle: number }
  | { kind: 'picture'; picture: string; ratio: number; zoom: number }
  /** Only the outline is left. */
  | { kind: 'none' }

/** What one word can have of its own. */
export interface Letters {
  font: string
  weight: number
  /** Degrees. */
  slant: number
  /** Against the rest of the text, per cent. */
  size: number
  caps: boolean
  under: boolean
  struck: boolean
  fill: Fill
}
export interface Outline {
  colour: string
  /** Hundredths of an em that can be seen around the letter. */
  width: number
}
export interface Shadow {
  colour: string
  opacity: number
  blur: number
  far: number
  angle: number
}
export interface Depth {
  colour: string
  far: number
  angle: number
}
export interface Glow {
  colour: string
  size: number
  power: number
}
export interface Backing {
  shape: 'block' | 'lines'
  colour: string
  opacity: number
  room: number
  round: number
}
export type Align = 'left' | 'center' | 'right' | 'justify'
export interface TextStyle extends Letters {
  align: Align
  /** Between letters, in hundredths of an em. */
  letters: number
  /** From one line to the next, per cent of an em. */
  lines: number
  /** From the inside out. */
  outlines: Outline[]
  shadow?: Shadow
  depth?: Depth
  glow?: Glow
  backing?: Backing
  /** From -100 to 100: at the ends, a whole circle. */
  bend: number
}
/** A stretch of the words that does not look like the rest. */
export interface Span {
  from: number
  to: number
  own: Partial<Letters>
}
export interface TextBody {
  words: string
  style: TextStyle
  spans: Span[]
  /** Width at which a line is broken, in ems. Without it, lines are broken only by hand. */
  wrap?: number
}

const ink = (sColour: string): Fill => ({ kind: 'colour', colour: sColour })
export const BASE: TextStyle = { font: 'archivo', weight: 700, slant: 0, size: 100, caps: false, under: false, struck: false, fill: ink('#ffffff'), align: 'center', letters: 0, lines: 112, outlines: [], bend: 0 }
export const SHADOW: Shadow = { colour: '#000000', opacity: 55, blur: 25, far: 12, angle: 60 }
export const DEPTH: Depth = { colour: '#c4157a', far: 18, angle: 45 }
export const GLOW: Glow = { colour: '#ff4fa8', size: 45, power: 60 }
export const BACKING: Backing = { shape: 'lines', colour: '#000000', opacity: 100, room: 30, round: 30 }

export interface ReadyStyle {
  id: string
  name: string
  style: TextStyle
}
const make = (id: string, name: string, oOwn: Partial<TextStyle>): ReadyStyle => ({ id, name, style: { ...BASE, ...oOwn } })
/** Each one is there for a use, and no two share their idea. */
export const STYLES: ReadyStyle[] = [
  make('plain', 'Limpio', {}),
  make('title', 'Titular', { font: 'anton', weight: 400, caps: true, lines: 104 }),
  make('note', 'Nota', { font: 'inter', weight: 600, fill: ink('#111111'), backing: { ...BACKING, colour: '#ffffff', round: 45 } }),
  make('sticker', 'Pegatina', { font: 'fredoka', weight: 700, fill: ink('#ff4fa8'), outlines: [{ colour: '#ffffff', width: 14 }], shadow: { ...SHADOW, opacity: 45, blur: 18, far: 10, angle: 90 } }),
  make('meme', 'Meme', { font: 'anton', weight: 400, caps: true, lines: 108, outlines: [{ colour: '#000000', width: 7 }] }),
  make('neon', 'Neón', { font: 'pacifico', weight: 400, fill: ink('#fff3fa'), glow: GLOW, lines: 130 }),
  make('elegant', 'Elegante', { font: 'playfair-display', weight: 500, slant: 0, letters: 2 }),
  make('wide', 'Editorial', { font: 'bodoni-moda', weight: 500, caps: true, letters: 18 }),
  make('hand', 'A mano', { font: 'caveat', weight: 700, lines: 92 }),
  make('sign', 'Firma', { font: 'great-vibes', weight: 400, lines: 110 }),
  make('varsity', 'Universitario', { font: 'graduate', weight: 400, caps: true, fill: ink('#f4c430'), outlines: [{ colour: '#7a1020', width: 5 }, { colour: '#ffffff', width: 4 }] }),
  make('iron', 'Hierro', { font: 'teko', weight: 700, caps: true, slant: 10, lines: 84, letters: 1, shadow: { ...SHADOW, opacity: 80, blur: 8, far: 14 } }),
  make('hollow', 'Hueco', { font: 'archivo', weight: 900, caps: true, fill: { kind: 'none' }, outlines: [{ colour: '#ffffff', width: 3 }], lines: 100 }),
  make('sunset', 'Atardecer', { font: 'shrikhand', weight: 400, fill: { kind: 'blend', colours: ['#ffd166', '#ef476f'], angle: 90 }, shadow: { ...SHADOW, blur: 15 } }),
  make('volume', 'Volumen', { font: 'bungee', weight: 400, fill: ink('#ffe14d'), depth: { ...DEPTH, colour: '#d1235b', far: 24 }, lines: 124 }),
  make('comic', 'Cómic', { font: 'bangers', weight: 400, letters: 3, fill: ink('#ffe600'), outlines: [{ colour: '#111111', width: 6 }], depth: { colour: '#111111', far: 14, angle: 45 }, slant: 6 }),
  make('gold', 'Oro', { font: 'cinzel', weight: 700, fill: { kind: 'blend', colours: ['#fff1b8', '#d9a441', '#8a5a16'], angle: 90 }, shadow: { ...SHADOW, opacity: 70, blur: 12, far: 6 } }),
  make('typed', 'Máquina', { font: 'special-elite', weight: 400, fill: ink('#1a1a1a'), backing: { ...BACKING, colour: '#f3e9d2', round: 0, room: 26 }, lines: 126 }),
  make('pixel', 'Arcade', { font: 'press-start-2p', weight: 400, fill: ink('#7cff6b'), depth: { colour: '#0b5d1e', far: 12, angle: 90 }, lines: 150 }),
  make('marker', 'Rotulador', { font: 'permanent-marker', weight: 400, fill: ink('#ffffff'), lines: 112 }),
]
/** What a style says, with nothing of the words it is on. */
export const sameFill = (oOne: Fill, oOther: Fill): boolean => JSON.stringify(oOne) === JSON.stringify(oOther)
/** A colour that says something of a fill, for the small circles that stand for it. */
export const colourOf = (oFill: Fill): string => (oFill.kind === 'colour' ? oFill.colour : oFill.kind === 'blend' ? oFill.colours[0] : '#ffffff')
