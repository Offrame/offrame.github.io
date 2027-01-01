import { describe, expect, it } from 'vitest'
import { countWords, lineAt, toLines } from './hearing'
import { choose, END, isStuck, ZERO } from '../box/words'
import { fromHalf, toHalf } from '../box/half-numbers'
import { picture } from '../box/sound'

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
