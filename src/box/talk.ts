/* What is said through the line between the app and the room. */

export type Bytes = Uint8Array<ArrayBuffer>
/** A picture as it is on a screen: four bytes for each point. */
export interface Picture {
  w: number
  h: number
  points: Uint8ClampedArray<ArrayBuffer>
}
export interface Said {
  from: number
  to: number
  text: string
}
export interface Heard {
  language: string
  said: Said[]
  /** Whether it got stuck repeating itself, and it had to be cut. */
  stuck: boolean
  /** How many times it has had to listen. */
  tries: number
}
export interface Point {
  x: number
  y: number
  /** Whether it is part of what is wanted or of what is not. */
  wanted: boolean
}
/** How much of each of the 256 × 256 squares is part of it, from 0 to 255. */
export interface Mask {
  points: Uint8Array<ArrayBuffer>
  /** Whether it is in this frame at all. */
  there: boolean
}

/** What can be asked for, with what goes in and what comes out. */
export interface Skills {
  start: { in: { engine: Bytes; graphics: boolean }; out: { graphics: boolean; why: string } }
  learnToHear: { in: { encoder: Bytes; decoder: Bytes; words: Bytes }; out: void }
  /** A sound of one channel at 16 kHz. */
  hear: { in: { sound: Float32Array<ArrayBuffer>; language: string | null }; out: Heard }
  learnToFollow: { in: { see: Bytes; remember: Bytes; draw: Bytes; keep: Bytes }; out: void }
  /** The first frame, and what is pointed at in it. Without a picture, the points are for the one it already has. */
  point: { in: { picture: Picture | null; points: Point[] }; out: Mask }
  follow: { in: { picture: Picture }; out: Mask }
  learnToSharpen: { in: { sharpen: Bytes }; out: void }
  sharpen: { in: { picture: Picture }; out: Picture }
}
export type Skill = keyof Skills
export interface Asked {
  id: number
  what: Skill
  how: Skills[Skill]['in']
}
export type Answer = { id: number } & ({ done: Skills[Skill]['out'] } | { going: number } | { failed: string })
