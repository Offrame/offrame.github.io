import { describe, expect, it } from 'vitest'
import { countWords, lineAt, toLines } from './hearing'
import { choose, END, isStuck, ZERO } from '../box/words'
import { fromHalf, toHalf } from '../box/half-numbers'
import { picture, piecesOf } from '../box/sound'
import { trim } from '../../scripts/trim'

const ODDS = 51865

describe('subtitles', () => {
  const aSaid = [{ from: 2, to: 6, text: 'Quiero ver si entiende lo que digo, aunque haya ruido de fondo.' }]
  it('shares a long sentence out in lines that are read at a glance', () => {
    const aLines = toLines(aSaid)
    expect(aLines.map(({ text }) => text).join(' ')).toBe(aSaid[0].text)
    for (const { text } of aLines) expect(text.length).toBeLessThanOrEqual(36)
    expect(aLines[0].from).toBe(2)
    expect(aLines.at(-1)!.to).toBeCloseTo(6)
    for (let i = 1; i < aLines.length; i++) expect(aLines[i].from).toBeCloseTo(aLines[i - 1].to)
  })
  it('shows nothing when nothing is said', () => {
    expect(lineAt(toLines(aSaid), 1)).toBe('')
    expect(lineAt(toLines(aSaid), 2.1)).toContain('Quiero')
    expect(countWords(aSaid)).toBe(12)
  })
})

describe('what Whisper may say', () => {
  const odds = (...aHigh: [number, number][]): Float32Array => {
    const aOdds = new Float32Array(ODDS).fill(-20)
    for (const [i, f] of aHigh) aOdds[i] = f
    return aOdds
  }
  it('begins by saying when', () => expect(choose(odds([500, 9], [ZERO + 3, 1]), [])).toBe(ZERO + 3))
  it('does not go back in time', () => expect(choose(odds([ZERO + 2, 9], [ZERO + 40, 5]), [ZERO + 10, 500])).toBe(ZERO + 40))
  it('closes a sentence before it opens another', () => expect(choose(odds([500, 9], [ZERO + 40, 5]), [ZERO, 500, ZERO + 40])).toBe(ZERO + 40))
  it('says a word after opening a sentence', () => expect(choose(odds([500, 1], [ZERO + 40, 9]), [ZERO])).toBe(500))
  it('can end', () => expect(choose(odds([END, 9]), [ZERO, 500, ZERO + 40])).toBe(END))
  it('notices that it repeats itself', () => {
    expect(isStuck(Array(8).fill(7))).toBe(true)
    expect(isStuck([1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4])).toBe(true)
    expect(isStuck([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(false)
  })
})

describe('half numbers', () => {
  it('go and come back', () => {
    for (const f of [0, 1, -1, 0.5, 255 / 256, 1023.5, -1024, 0.1]) expect(fromHalf(toHalf(f))).toBeCloseTo(f, Math.abs(f) > 10 ? 0 : 3)
  })
})

describe('a long sound', () => {
  it('is cut where nobody is talking', () => {
    const aSound = Float32Array.from({ length: 16000 * 70 }, (_, i) => Math.sin(i / 9) * 0.3)
    // Two silences, of half a second: one at 27 s and another at 52 s
    aSound.fill(0, 16000 * 27, 16000 * 27.5)
    aSound.fill(0, 16000 * 52, 16000 * 52.5)
    const aPieces = piecesOf(aSound)
    expect(aPieces).toHaveLength(3)
    expect(aPieces[0].to / 16000).toBeGreaterThan(27)
    expect(aPieces[0].to / 16000).toBeLessThan(27.5)
    expect(aPieces[1].to / 16000).toBeGreaterThan(52)
    expect(aPieces[1].to / 16000).toBeLessThan(52.5)
    for (let i = 1; i < aPieces.length; i++) expect(aPieces[i].from).toBe(aPieces[i - 1].to)
    expect(aPieces.at(-1)!.to).toBe(aSound.length)
  })
  it('is left whole if it is short', () => expect(piecesOf(new Float32Array(16000 * 26))).toEqual([{ from: 0, to: 16000 * 26 }]))
})

describe('the results that nobody uses', () => {
  const field = (id: number, aData: number[]): number[] => [id * 8 + 2, aData.length, ...aData]
  const result = (sName: string): number[] => field(12, field(1, [...new TextEncoder().encode(sName)]))
  it('are taken out of the model, and the rest stays as it was', () => {
    const model = (aGraph: number[]): Uint8Array => Uint8Array.from([8, 7, ...field(2, [65, 66]), ...field(7, aGraph), ...field(8, [1])])
    const aNode = field(1, [9, 9, 9])
    expect(trim(model([...aNode, ...result('seen'), ...result('extra.0'), ...result('extra.1')]), 'extra')).toEqual(model([...aNode, ...result('seen')]))
  })
})

describe('the picture of a sound', () => {
  it('has each note in its row', () => {
    const aTone = Float32Array.from({ length: 16000 }, (_, i) => Math.sin((2 * Math.PI * 1000 * i) / 16000))
    const aSeen = picture(aTone, 0)
    const column = (x: number): number[] => Array.from({ length: 80 }, (_, y) => aSeen[y * 3000 + x])
    const aMiddle = column(50)
    // 1000 Hz is the note 15 of 45 of this scale
    expect(aMiddle.indexOf(Math.max(...aMiddle))).toBeGreaterThan(23)
    expect(aMiddle.indexOf(Math.max(...aMiddle))).toBeLessThan(30)
    expect(Math.max(...column(2500))).toBeCloseTo(Math.min(...column(2500)))
  })
})
