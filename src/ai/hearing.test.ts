import { describe, expect, it } from 'vitest'
import { countWords, lineAt, toLines } from './hearing'
import { group, turnsOf } from '../box/people'
import { choose, END, repeatsFrom, stuckFrom, ZERO } from '../box/words'
import { fromHalf, toHalf } from '../box/half-numbers'
import { picture, piecesOf } from '../box/sound'
import type { Said, Word } from '../box/talk'
import { follow, tighten, voiceFrom } from '../box/when'
import { trim } from '../../scripts/trim'

const ODDS = 51865

const said = (fFrom: number, sText: string, fEach = 0.3, iWho?: number): Said => {
  const aWords = sText.split(' ').map((text, i): Word => ({ from: fFrom + i * fEach, to: fFrom + (i + 1) * fEach, text, ...(iWho !== undefined && { who: iWho }) }))
  return { from: fFrom, to: aWords.at(-1)!.to, text: sText, words: aWords }
}
describe('subtitles', () => {
  const sText = 'Quiero ver si entiende lo que digo, aunque haya ruido de fondo.'
  it('shares a long sentence out in lines that are read at a glance', () => {
    const aLines = toLines([said(2, sText)])
    expect(aLines.map(({ text }) => text).join(' ')).toBe(sText)
    expect(aLines).toHaveLength(2)
    for (const { text } of aLines) expect(text.length).toBeLessThanOrEqual(36)
    expect(aLines[0].from).toBe(2)
    expect(aLines[0].to).toBeCloseTo(aLines[1].from)
  })
  it('shows nothing while nobody talks', () => {
    const aLines = toLines([said(2, 'Hola a todos'), said(6, 'Seguimos')])
    expect(lineAt(aLines, 1)).toBeUndefined()
    expect(lineAt(aLines, 2.1)?.text).toBe('Hola a todos')
    expect(lineAt(aLines, 4)).toBeUndefined()
    expect(lineAt(aLines, 6.1)?.text).toBe('Seguimos')
    expect(countWords([said(2, sText)])).toBe(12)
  })
  it('changes line when someone else talks', () => {
    const oBoth = said(1, '¿Vienes? Sí')
    oBoth.words[0].who = 0
    oBoth.words[1].who = 1
    expect(toLines([oBoth]).map(({ text, who }) => [text, who])).toEqual([['¿Vienes?', 0], ['Sí', 1]])
  })
})

describe('when each word is said', () => {
  // Three words that are looked at in the frames 10 to 20, 30 to 35 and 35 to 60, and a last look for the end
  const aWhere = [[10, 20], [30, 35], [35, 60], [70, 80]]
  const aRows = aWhere.map(([iFrom, iTo]) => Float32Array.from({ length: 80 }, (_, x) => (x >= iFrom && x < iTo ? 1 : 0.01)))
  it('follows what is looked at', () => {
    const aBegins = follow(aRows, 1, 80)
    for (const [i, iBegins] of aBegins.entries()) if (i) expect(Math.abs(iBegins - aWhere[i][0])).toBeLessThanOrEqual(10)
    expect([...aBegins].sort((a, b) => a - b)).toEqual(aBegins)
  })
  it('leaves the silence out of the word', () => {
    const aLoud = Float32Array.from({ length: 100 }, (_, x) => (x >= 20 && x < 40 ? -20 : -60))
    expect(tighten(0.1, 1.2, aLoud, voiceFrom(aLoud))).toEqual([0.4, 0.8])
    expect(voiceFrom(new Float32Array(100).fill(-30))).toBeNull()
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
    expect(stuckFrom(Array(8).fill(7))).toBe(1)
    // The first time stays, and also what it had said before
    expect(stuckFrom([ZERO, 9, ...Array(5).fill([1, 2, 3, 4]).flat()])).toBe(6)
    expect(stuckFrom([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(null)
  })
})

describe('what it says over and over', () => {
  it('goes, even if it is not exactly the same', () => {
    const aGood = [1, 2, 3, 4, 5]
    const aEcho = Array.from({ length: 8 }, (_, i) => [20, 21, 22, 30 + (i % 3)]).flat()
    expect(repeatsFrom([...aGood, ...aEcho])).toBe(aGood.length + 8)
    expect(repeatsFrom(Array.from({ length: 60 }, (_, i) => i * 7 + 1))).toBe(null)
  })
})

describe('who talks', () => {
  /** Two voices that do not look alike, with something different each time. */
  const voice = (iWho: number, iTime: number): Float32Array => {
    const aVoice = Float32Array.from({ length: 16 }, (_, i) => (i === iWho ? 1 : i === 8 + (iTime % 8) ? 0.4 : 0))
    const fSize = Math.hypot(...aVoice)
    return aVoice.map((f) => f / fSize)
  }
  it('finds out how many there are, in the order in which they begin to talk', () => {
    const aWho = [3, 3, 5, 3, 5, 5]
    const { found, by } = group(aWho.map(voice), aWho.map(() => 2))
    expect(found).toBe(2)
    expect(by[1]).toEqual([0, 0, 1, 0, 1, 1])
    expect(by[0]).toEqual([0, 0, 0, 0, 0, 0])
  })
  it('does not take a word on its own for another person', () => {
    const aWho = [3, 3, 6, 3]
    expect(group(aWho.map(voice), [2, 2, 0.4, 2]).found).toBe(1)
  })
  it('changes turn with a pause or at the end of a sentence', () => {
    const word = (from: number, to: number, text: string): Word => ({ from, to, text })
    expect(turnsOf([word(0, 0.3, 'Hola.'), word(0.3, 0.6, 'Sí'), word(0.6, 0.9, 'claro'), word(2, 2.3, 'Vale')]).map(({ first, last }) => [first, last])).toEqual([[0, 0], [1, 2], [3, 3]])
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
