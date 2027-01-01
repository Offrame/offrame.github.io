import { describe, expect, it } from 'vitest'
import { paletteOf } from '../editor/palette'
import { cropDoc, startCrop } from '../project/crop'
import { addLayer, cornersOf, lookOf, newDoc, photoLayer, picturesOf, renamePictures, standOf, textLayer, type TextLayer } from '../project/model'
import { FONTS, strokeOf, type Measure } from './fonts'
import { layoutOf } from './layout'
import { lettersAt, reword, runsOf, wear, wordsOf } from './spans'
import { BASE, STYLES, type Span, type TextBody } from './style'

/** Every letter is half an em wide: what comes out can be worked out by hand. */
const even: Measure = (sText) => ({ wide: [...sText].length / 2, left: 0, right: [...sText].length / 2, up: 0.7, down: 0.2 })
const body = (words: string, oStyle = {}, oRest: Partial<TextBody> = {}): TextBody => ({ words, style: { ...BASE, lines: 100, ...oStyle }, spans: [], ...oRest })
const red = { fill: { kind: 'colour', colour: '#ff0000' } } as const
const spansOf = (oBody: TextBody): [string, Span['own']][] => oBody.spans.map(({ from: iFrom, to: iTo, own: oOwn }) => [oBody.words.slice(iFrom, iTo), oOwn])

describe('words with their own look', () => {
  const oText = body('uno dos tres')
  const [oOne, oTwo, oThree] = wordsOf(oText.words)
  it('goes only to the ones that are chosen', () => {
    const oRed = wear(oText, [oTwo], red)
    expect(spansOf(oRed)).toEqual([['dos', red]])
    expect(lettersAt(oRed, oTwo).fill).toEqual(red.fill)
    expect(lettersAt(oRed, oThree).fill).toEqual(BASE.fill)
    expect(runsOf(oRed).map(({ from: iFrom, to: iTo }) => oRed.words.slice(iFrom, iTo))).toEqual(['uno ', 'dos', ' tres'])
  })
  it('adds to what a word already had, and what is asked of everything goes over all', () => {
    const oBoth = wear(wear(oText, [oTwo, oThree], red), [oOne, oTwo], { size: 200 })
    expect(spansOf(oBoth)).toEqual([['uno', { size: 200 }], ['dos', { ...red, size: 200 }], ['tres', red]])
    const oAll = wear(oBoth, [], { size: 50 })
    expect(oAll.style.size).toBe(50)
    expect(spansOf(oAll)).toEqual([['dos', red], ['tres', red]])
  })
  it('follows its word while the text is being written', () => {
    const oRed = wear(oText, [oTwo], red)
    expect(spansOf(reword(oRed, 'y uno dos tres'))).toEqual([['dos', red]])
    expect(spansOf(reword(oRed, 'uno doscientos tres'))).toEqual([['doscientos', red]])
    expect(spansOf(reword(oRed, 'uno dos más tres'))).toEqual([['dos', red]])
    expect(spansOf(reword(oRed, 'uno tres'))).toEqual([])
    expect(spansOf(reword(oRed, 'uno d tres'))).toEqual([['d', red]])
    expect(spansOf(reword(oRed, 'uno doos tres'))).toEqual([['doos', red]])
    expect(spansOf(reword(oRed, ''))).toEqual([])
  })
})

describe('where each letter goes', () => {
  it('breaks a line where it no longer fits, and only between words', () => {
    const oLayout = layoutOf(body('aaaa bbbb cccc', {}, { wrap: 4.6 }), even)
    expect(oLayout.marks.map((oMark) => oMark.text)).toEqual(['aaaa bbbb', 'cccc'])
    expect(oLayout.wide).toBe(4.5)
    expect(oLayout.rows.map((oRow) => oRow.y)).toEqual([0.7, 1.7])
    expect(oLayout.high).toBeCloseTo(1.9)
    expect(layoutOf(body('aaaaaaaaaaaa b', {}, { wrap: 2 }), even).rows).toHaveLength(2)
  })
  it('keeps the lines that are broken by hand, also the empty ones', () => {
    expect(layoutOf(body('a\n\nb'), even).rows).toHaveLength(3)
    expect(layoutOf(body(''), even).rows).toHaveLength(1)
  })
  it('puts each line on its side', () => {
    const at = (align: string): number[] => layoutOf(body('aaaa\nbb', { align }), even).rows.map((oRow) => oRow.x)
    expect(at('left')).toEqual([0, 0])
    expect(at('center')).toEqual([0, 0.5])
    expect(at('right')).toEqual([0, 1])
  })
  it('fills the line when it is justified, except the last one', () => {
    const { marks: aMarks } = layoutOf(body('aa bb cc dddd eeee', { align: 'justify' }, { wrap: 5 }), even)
    const oLast = aMarks.filter((oMark) => oMark.row === 0).at(-1)!
    expect(oLast.x + oLast.wide).toBeCloseTo(4.5)
    expect(aMarks.filter((oMark) => oMark.row === 1)).toHaveLength(1)
  })
  it('spaces the letters without leaving a gap at the end', () => {
    const oLayout = layoutOf(body('abc', { letters: 20 }), even)
    expect(oLayout.marks.map((oMark) => Number(oMark.x.toFixed(2)))).toEqual([0, 0.7, 1.4])
    expect(oLayout.wide).toBeCloseTo(1.9)
  })
  it('goes round a circle without changing how long it is, and closes it at the end', () => {
    const oHalf = layoutOf(body('abcdefghij', { bend: 50 }), even)
    const aTurns = oHalf.marks.map((oMark) => oMark.turn)
    expect(aTurns[0]).toBeCloseTo(-aTurns.at(-1)!)
    expect(aTurns.at(-1)! - aTurns[0]).toBeCloseTo((Math.PI * 4.5) / 5.35)
    expect(oHalf.high).toBeGreaterThan(1)
    const oWhole = layoutOf(body('abcdefghij', { bend: 100 }), even).marks
    expect(oWhole.at(-1)!.turn - oWhole[0].turn).toBeLessThan(Math.PI * 2)
    // The other way round it is a mirror from top to bottom
    expect(layoutOf(body('abcdefghij', { bend: -50 }), even).marks[0].turn).toBeCloseTo(-aTurns[0])
  })
  it('paints emojis apart, whole', () => {
    expect(layoutOf(body('sí 👨‍👩‍👧 3'), even).marks.map(({ text: sText, emoji: bEmoji }) => [sText, bEmoji])).toEqual([['sí ', false], ['👨‍👩‍👧', true], [' 3', false]])
  })
})

describe('a text in a project', () => {
  const oDoc = newDoc('a', 3000, 4000)
  const oLayer = textLayer('Hola', { text: body('Hola'), ratio: 4, wide: 2, margin: { x: 0.5, y: 0.25 } }, { x: 0.5, y: 0.25, w: 0.4, turn: 0.3, leanX: 0.4 })
  it('paints more than its frame, around the same place and with the same slope', () => {
    const fAspect = 0.75
    const { box: oFrame } = standOf(oLayer, fAspect)
    const { box: oSheet } = lookOf(oLayer, fAspect)
    expect(oSheet.w).toBeCloseTo(0.4 * 1.5)
    expect(oSheet.h).toBeCloseTo(oFrame.h + 0.25 * 2 * 0.2 * 0.75)
    expect(oSheet.x + oSheet.w / 2).toBeCloseTo(0.5)
    expect(oSheet.y + oSheet.h / 2).toBeCloseTo(0.25)
    // With more around it, the frame does not move on the page
    const aWas = cornersOf(oLayer, fAspect)
    cornersOf({ ...oLayer, margin: { x: 2, y: 2 } }, fAspect).forEach((oCorner, i) => expect(oCorner.x).toBeCloseTo(aWas[i].x))
  })
  it('can still be read when the photo is turned round', () => {
    const oWith = addLayer(addLayer(oDoc, photoLayer('Foto 2', 'b', 1, { x: 0.2 })), { ...oLayer, mask: { from: 'all', inverse: false, strokes: [{ points: [0.1, 0.5], size: 0.1, soft: 0, shows: false }] } })
    const aLayers = cropDoc(oWith, { ...startCrop(oWith), flip: true }).layers
    expect(aLayers[1]).toMatchObject({ place: { flipX: true } })
    expect((aLayers[2] as TextLayer).place.flipX).toBe(false)
    expect((aLayers[2] as TextLayer).place.turn).toBeCloseTo(-0.3)
    // What is in front of it is part of the page
    expect(aLayers[2].mask!.strokes[0].points[0]).toBeCloseTo(0.9)
  })
  it('keeps the photo that fills its letters', () => {
    const oFilled = { ...oLayer, text: { ...oLayer.text, style: { ...BASE, fill: { kind: 'picture', picture: 'c', ratio: 1, zoom: 100 } as const } } }
    expect([...picturesOf([addLayer(oDoc, oFilled)])]).toEqual(['a', 'c'])
    expect([...picturesOf([{ ...oDoc, layers: [renamePictures(oFilled, (sName) => `${sName}2`)] }])]).toEqual(['c2'])
  })
})

describe('what comes with the app', () => {
  const aFonts = FONTS.flatMap((oGroup) => oGroup.fonts)
  it('has each font once and every style written with one of them', () => {
    expect(new Set(aFonts.map(({ id: sId }) => sId)).size).toBe(aFonts.length)
    for (const { id: sId, style: oStyle } of STYLES) expect(aFonts.some((oFont) => oFont.id === oStyle.font), sId).toBe(true)
  })
  it('makes the strokes that a font does not have', () => {
    expect(strokeOf('inter', 650)).toEqual({ weight: 650, extra: 0 })
    expect(strokeOf('poppins', 800)).toMatchObject({ weight: 700, extra: 0 })
    expect(strokeOf('anton', 400)).toEqual({ weight: 400, extra: 0 })
    expect(strokeOf('anton', 900).extra).toBeCloseTo(0.05)
  })
  it('finds the colours of a photo, each of them once', () => {
    const aPixels = new Uint8ClampedArray(400).map((_, i) => [[30, 60, 200, 255], [34, 66, 204, 255], [240, 180, 40, 255], [128, 128, 128, 255]][Math.floor(i / 4) % 4][i % 4])
    expect(paletteOf(aPixels)).toHaveLength(3)
    expect(paletteOf(aPixels, 1)[0]).toMatch(/^#(1|2)/)
  })
})
