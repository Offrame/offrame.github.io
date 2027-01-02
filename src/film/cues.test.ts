import { describe, expect, test } from 'vitest'
import { newFilm, seenAt, splitAt } from './strip'
import type { Doc, TextLayer } from '../project/model'
import { emOf } from '../text/layer'
import { cueChanged, cuesFrom, cuesIn, INKS, LIT, spread, sung } from './cues'

// Where there is no screen there are no letters to measure: each one takes half of its height
const oPen = { font: '', fontKerning: '', letterSpacing: '', measureText: (sText: string) => ({ width: sText.length * 50, fontBoundingBoxAscent: 80, fontBoundingBoxDescent: 20, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: sText.length * 50 }) }
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => oPen }), fonts: { add: () => {} } } })
const oFilm = newFilm([{ picture: 'a', ratio: 9 / 16, w: 1080, h: 1920, clip: { parts: ['p'], size: 1, type: 'video/mp4', seconds: 10, sound: true } }] as never)
const SAID = [
  { from: 1, to: 2.5, text: 'Hola a todos', who: 0, beats: [[1, 1.4], [1.4, 1.6], [1.6, 2.4]] as [number, number][] },
  { from: 3, to: 4, text: 'Buenas', who: 1, beats: [[3, 3.9]] as [number, number][] },
]
const withCues = (oDoc: Doc): Doc => ({ ...oDoc, layers: [...oDoc.layers, ...cuesFrom(SAID, oDoc, 10)] })
const oDoc = withCues(oFilm)
const change = (oIn: Doc, sId: string, oWhat: Partial<TextLayer>): Doc => ({ ...oIn, layers: oIn.layers.map((oLayer) => (oLayer.id === sId ? ({ ...oLayer, ...oWhat } as TextLayer) : oLayer)) })

describe('subtitles', () => {
  const [oOne, oOther] = cuesIn(oDoc)
  test('each one is seen while it is said, in the colour of its voice', () => {
    expect(cuesIn(seenAt(oDoc, 1.5)).map(({ text }) => text.words)).toEqual(['Hola a todos'])
    expect(cuesIn(seenAt(oDoc, 2.8))).toEqual([])
    expect([oOne, oOther].map(({ text: { style: { fill } } }) => fill)).toEqual([{ kind: 'colour', colour: INKS[0] }, { kind: 'colour', colour: INKS[1] }])
    expect(oOne.cue.beats[1]).toEqual([0.4, 0.6])
  })
  test('what is changed in one is changed in all, except for its words and the colour of its voice', () => {
    const oMoved = change(oDoc, oOther.id, { place: { ...oOther.place, x: 0.4, y: 0.2, w: oOther.place.w * 2 }, text: { ...oOther.text, style: { ...oOther.text.style, caps: true, fill: { kind: 'colour', colour: '#123456' } } } })
    expect(cueChanged(oDoc, oMoved)).toBe(oOther.id)
    const [oNew, oAlready] = cuesIn(spread(oMoved, oOther.id))
    expect(oNew.text.words).toBe('Hola a todos')
    expect(oNew.text.style).toMatchObject({ caps: true, fill: { colour: INKS[0] } })
    expect([oNew.place.x, oNew.place.y]).toEqual([0.4, 0.2])
    expect(emOf(oNew)).toBeCloseTo(emOf(oOther) * 2)
    expect(oAlready.text.style.fill).toMatchObject({ colour: '#123456' })
    // To write in one is only for that one
    expect(cueChanged(oDoc, change(oDoc, oOne.id, { text: { ...oOne.text, words: 'Hola' } }))).toBe('')
  })
  test('the word that is being said has its own colour, and is painted once', () => {
    const oLit = { ...oOne, cue: { ...oOne.cue, lit: LIT } }
    const oNow = sung(oLit, 0.5) as TextLayer
    expect(oNow.text.spans).toEqual([{ from: 5, to: 6, own: { fill: { kind: 'colour', colour: LIT } } }])
    expect(sung(oLit, 0.55)).toBe(oNow)
    expect(sung(oOne, 0.5)).toBe(oOne)
    // On a voice of that same colour, it is white
    expect((sung({ ...oOther, cue: { ...oOther.cue, lit: LIT } }, 0.2) as TextLayer).text.spans[0].own).toEqual({ fill: { kind: 'colour', colour: '#ffffff' } })
  })
  test('cut in two, each half knows when its words are said', () => {
    const { doc: oCut, second: sSecond } = splitAt(oDoc, oOne.id, 1.5)!
    const oSecond = cuesIn(oCut).find(({ id }) => id === sSecond)!
    expect(oSecond.cue.beats[2]).toEqual([0.1, 0.9])
  })
  test('made again, they look like the ones that there were', () => {
    const oCaps = spread(change(oDoc, oOne.id, { text: { ...oOne.text, style: { ...oOne.text.style, caps: true } } }), oOne.id)
    expect(cuesFrom(SAID, oCaps, 10).every(({ text }) => text.style.caps)).toBe(true)
  })
})
