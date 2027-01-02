import { describe, expect, it } from 'vitest'
import { addLayer, adjustLayer, changeLayer, findLayer, picturesOf, removeLayer, renameShared, stickerLayer, type Clip, type Doc, type Layer } from '../project/model'
import { addTune, carry, copyPiece, cutNear, filmSeconds, holdAt, insertPieces, isPiece, joinAll, lanesOf, layOver, movePiece, newFilm, piecesOf, posed, removePiece, seenAt, setJoin, setTake, slotAt, slotsOf, spanOf, splitAt, splitTune, togglePose, trim, trimTune, turnAhead, turnBack, weave } from './strip'

const clip = (sName: string, fSeconds: number): Clip => ({ parts: [sName], size: 9, type: 'video/mp4', seconds: fSeconds, sound: true })
const video = (sName: string, fSeconds: number) => ({ picture: `${sName}-p`, ratio: 16 / 9, clip: clip(sName, fSeconds), w: 1920, h: 1080 })
const oFilm = newFilm([video('a', 4), video('b', 6), video('c', 5)])
const [sA, sB, sC] = piecesOf(oFilm).map(({ id }) => id)
const times = (oDoc: Doc): [number, number][] => slotsOf(oDoc).map(({ from, to }) => [from, to])
const sticker = (): Layer => stickerLayer('Sticker', { picture: 's', cut: 's', part: { x: 0, y: 0, w: 1, h: 1 }, ratio: 1, dress: {}, margin: { x: 0, y: 0 } }, { w: 0.2 })
/** Puts something on top while looking at an instant, as any tool of the editor does. */
const edited = (oDoc: Doc, fTime: number, make: (oSeen: Doc) => Doc): Doc => {
  const oSeen = seenAt(oDoc, fTime)
  return weave(oDoc, oSeen, make(oSeen), fTime)
}

describe('the pieces of a film', () => {
  it('go one after another', () => {
    expect(times(oFilm)).toEqual([[0, 4], [4, 10], [10, 15]])
    expect(filmSeconds(oFilm)).toBe(15)
    expect([oFilm.w, oFilm.h]).toEqual([1920, 1080])
    expect(slotAt(oFilm, 4)?.piece.id).toBe(sB)
    expect(slotAt(oFilm, 99)?.piece.id).toBe(sC)
    expect([0.4, 3, 9.9, 14].map((fTime) => cutNear(oFilm, fTime))).toEqual([0, 1, 2, 3])
    expect(piecesOf(insertPieces(oFilm, [video('x', 1)], 1)).map(({ clip: oClip }) => oClip?.parts[0])).toEqual(['a', 'x', 'b', 'c'])
  })
  it('are cut in two, and neither half changes what is seen', () => {
    const { doc: oCut, second: sSecond } = splitAt(oFilm, sB, 6.5)!
    expect(times(oCut)).toEqual([[0, 4], [4, 6.5], [6.5, 10], [10, 15]])
    expect(piecesOf(oCut)[1].take).toMatchObject({ from: 0, to: 2.5 })
    expect(piecesOf(oCut)[2]).toMatchObject({ id: sSecond, take: { from: 2.5, to: 6 } })
    expect(splitAt(oFilm, sB, 4)).toBeNull()
    expect(splitAt(oFilm, sB, 9.95)).toBeNull()
  })
  it('are pulled from their ends, as far as the video goes', () => {
    const oShort = trim(oFilm, sB, 'start', 2)
    expect(piecesOf(oShort)[1].take).toMatchObject({ from: 4, to: 6 })
    expect(times(oShort)).toEqual([[0, 4], [4, 6], [6, 11]])
    expect(piecesOf(trim(oShort, sB, 'end', 9))[1].take).toMatchObject({ from: 4, to: 6 })
    expect(piecesOf(trim(oShort, sB, 'start', 9))[1].take).toMatchObject({ from: 0, to: 6 })
    expect(trim(oFilm, sA, 'end', 0).layers[0]).toMatchObject({ take: { from: 0, to: 0.1 } })
  })
  it('change places, are copied and go away, and never all of them', () => {
    expect(piecesOf(movePiece(oFilm, sC, 0)).map(({ id }) => id)).toEqual([sC, sA, sB])
    const { doc: oTwice, copy: sCopy } = copyPiece(oFilm, sA)
    expect(piecesOf(oTwice).map(({ id }) => id)).toEqual([sA, sCopy, sB, sC])
    const oOne = removePiece(removePiece(oFilm, sA), sB)
    expect(removePiece(oOne, sC)).toBe(oOne)
  })
  it('go faster or slower', () => {
    expect(times(setTake(oFilm, sB, { speed: 2 }))).toEqual([[0, 4], [4, 7], [7, 12]])
    expect(times(setTake(oFilm, sB, { speed: 0.5 }))).toEqual([[0, 4], [4, 16], [16, 21]])
    expect(piecesOf(splitAt(setTake(oFilm, sB, { speed: 2 }), sB, 5)!.doc)[1].take).toMatchObject({ from: 0, to: 2 })
  })
  it('hold an instant as a photo', () => {
    const { doc: oHeld, still: sStill } = holdAt(oFilm, sB, 6, { picture: 'now', ratio: 16 / 9 })
    expect(times(oHeld)).toEqual([[0, 4], [4, 6], [6, 11], [11, 15], [15, 20]])
    expect(piecesOf(oHeld)[2]).toMatchObject({ id: sStill, picture: 'now', take: { from: 0, to: 5, speed: 1 } })
    expect(piecesOf(oHeld)[2].clip).toBeUndefined()
    // At one of its ends there is nothing to cut
    expect(times(holdAt(oFilm, sB, 4, { picture: 'now', ratio: 1 }).doc)).toEqual([[0, 4], [4, 9], [9, 15], [15, 20]])
  })
  it('go backwards over the same stretch', () => {
    const oShort = trim(trim(oFilm, sB, 'end', 3), sB, 'start', 2)
    const oBack = turnBack(oShort, sB, clip('b-back', 2))
    expect(piecesOf(oBack)[1]).toMatchObject({ take: { from: 0, to: 2 }, clip: { parts: ['b-back'] }, ahead: { clip: { parts: ['b'] }, to: 3 } })
    expect(piecesOf(turnAhead(oBack, sB))[1]).toMatchObject({ take: { from: 1, to: 3 }, clip: { parts: ['b'] } })
    // What has been cut of it is also what comes back
    expect(piecesOf(turnAhead(trim(oBack, sB, 'start', 1.5), sB))[1].take).toMatchObject({ from: 1, to: 2.5 })
    expect(piecesOf(turnAhead(oBack, sB))[1].ahead).toBeUndefined()
    expect(picturesOf([oBack]).has('b')).toBe(true)
  })
})

describe('changes between pieces', () => {
  it('make the two of them be seen at once, and the film shorter', () => {
    const oJoined = setJoin(oFilm, sB, { kind: 'fade', seconds: 1 })
    expect(times(oJoined)).toEqual([[0, 4], [3, 9], [9, 14]])
    const oSeen = seenAt(oJoined, 3.5)
    expect(oSeen.layers.map(({ id }) => id)).toEqual([sA, sB])
    expect(oSeen.film?.now).toMatchObject({ was: sA, is: sB, kind: 'fade' })
    expect(oSeen.film!.now!.share).toBeCloseTo(0.5, 1)
    expect(seenAt(oJoined, 2.9).film?.now).toBeUndefined()
    expect([slotAt(oJoined, 3.3), slotAt(oJoined, 3.7)].map((oSlot) => oSlot?.piece.id)).toEqual([sA, sB])
  })
  it('never take up more than half of a piece', () => {
    const oShort = joinAll(trim(oFilm, sB, 'end', 0.6), { kind: 'fade', seconds: 2 })
    expect(times(oShort)).toEqual([[0, 4], [3.7, 4.3], [4.1667, 9.1667]])
  })
})

describe('what goes on top', () => {
  it('is put where the line is, and is only seen for its time', () => {
    const oNew = sticker()
    const oOn = edited(oFilm, 5, (oSeen) => addLayer(oSeen, oNew))
    expect(spanOf(oOn, findLayer(oOn, oNew.id)!)).toEqual({ from: 5, to: 8 })
    expect([4.9, 5, 7.9, 8].map((fTime) => seenAt(oOn, fTime).layers.length)).toEqual([1, 2, 2, 1])
    expect(edited(oFilm, 14.8, (oSeen) => addLayer(oSeen, oNew)).layers.at(-1)?.span).toEqual({ from: 14, to: 15 })
    const oAdjust = adjustLayer('Ajuste')
    expect(edited(oFilm, 5, (oSeen) => addLayer(oSeen, oAdjust)).layers.at(-1)?.span).toBeUndefined()
  })
  it('is edited without touching what is not seen', () => {
    const oOn = edited(oFilm, 5, (oSeen) => addLayer(oSeen, sticker()))
    const oOther = edited(oOn, 1, (oSeen) => changeLayer(oSeen, sA, { opacity: 40 }))
    expect(oOther.layers.map(({ opacity }) => opacity)).toEqual([40, 100, 100, 100])
    expect(oOther.layers[1]).toBe(oOn.layers[1])
    expect(edited(oOn, 1, (oSeen) => removeLayer(oSeen, sA)).layers.map(({ id }) => id).slice(0, 2)).toEqual([sB, sC])
    expect(edited(newFilm([video('a', 4)]), 1, (oSeen) => removeLayer(oSeen, oSeen.layers[0].id)).layers.length).toBe(1)
    // The pieces are always at the bottom
    const oTurned = edited(oOn, 5, (oSeen) => ({ ...oSeen, layers: [...oSeen.layers].reverse() }))
    expect(oTurned.layers.map(isPiece)).toEqual([true, true, true, false])
  })
  it('stays over the same instant of its piece when what is before changes', () => {
    const oOn = edited(oFilm, 12, (oSeen) => addLayer(oSeen, sticker()))
    const from = (oDoc: Doc): number => oDoc.layers.at(-1)!.span!.from
    expect(from(removePiece(oOn, sA))).toBe(8)
    expect(from(trim(oOn, sB, 'end', 1))).toBe(7)
    expect(from(trim(oOn, sC, 'start', 4))).toBe(11)
    expect(from(setTake(oOn, sC, { speed: 2 }))).toBe(11)
    expect(from(movePiece(oOn, sC, 0))).toBe(2)
    expect(from(insertPieces(oOn, [video('x', 2)], 0))).toBe(14)
    // The piece that it was over has gone
    expect(from(removePiece(oOn, sC))).toBe(9.9)
    expect(carry(oOn, oOn).layers.at(-1)).toBe(oOn.layers.at(-1))
  })
  it('may be another video, which is cut and pulled on its own', () => {
    const { doc: oOn, layer: oOver } = layOver(oFilm, { picture: 'o', ratio: 1, clip: clip('o', 3) }, 2)
    expect(times(oOn)).toEqual(times(oFilm))
    expect(oOver.span).toEqual({ from: 2, to: 5 })
    const oPulled = trim(oOn, oOver.id, 'start', 2)
    expect(oPulled.layers.at(-1)).toMatchObject({ span: { from: 3, to: 5 }, take: { from: 1, to: 3 } })
    expect(splitAt(oOn, oOver.id, 3)!.doc.layers.slice(-2).map(({ span }) => span)).toEqual([{ from: 2, to: 3 }, { from: 3, to: 5 }])
    expect(setTake(oOn, oOver.id, { speed: 0.5 }).layers.at(-1)?.span).toEqual({ from: 2, to: 8 })
  })
  it('is shared out in lanes', () => {
    const aSpans = [{ from: 0, to: 3 }, { from: 2, to: 5 }, { from: 3, to: 4 }]
    expect(lanesOf(aSpans, (oSpan) => oSpan)).toEqual([[aSpans[0], aSpans[2]], [aSpans[1]]])
  })
})

describe('poses', () => {
  const oOnce = togglePose(oFilm, sB, 4)
  const oTwice = edited(oOnce, 8, (oSeen) => changeLayer(oSeen, sB, { place: { ...(oSeen.layers[0] as Extract<Layer, { place: unknown }>).place, x: 0.9 } }))
  const x = (oDoc: Doc, fTime: number): number => (seenAt(oDoc, fTime).layers[0] as Extract<Layer, { place: { x: number } }>).place.x
  it('are noted by moving it at another instant', () => {
    expect(findLayer(oTwice, sB)?.poses?.map(({ at }) => at)).toEqual([0, 4])
    expect([4, 6, 8, 9.9].map((fTime) => x(oTwice, fTime))).toEqual([0.5, 0.7, 0.9, 0.9])
  })
  it('go with each half when it is cut, and keep up with its speed', () => {
    const { doc: oCut } = splitAt(oTwice, sB, 6)!
    expect([5, 6, 7, 8].map((fTime) => x(oCut, fTime).toFixed(1))).toEqual(['0.6', '0.7', '0.8', '0.9'])
    expect(x(setTake(oTwice, sB, { speed: 2 }), 5)).toBeCloseTo(0.7)
    expect(x(trim(oTwice, sB, 'start', 5), 7)).toBeCloseTo(0.9)
  })
  it('go away one by one, and it stays as it was last', () => {
    const oLeft = togglePose(togglePose(oTwice, sB, 4), sB, 8)
    expect(findLayer(oLeft, sB)?.poses).toBeUndefined()
    expect(x(oLeft, 5)).toBe(0.9)
    expect(posed(findLayer(oLeft, sB)!, 1)).toBe(findLayer(oLeft, sB))
  })
})

describe('sounds of a film', () => {
  const { doc: oWith, tune: sTune } = addTune(oFilm, 'Música', clip('m', 20), 2)
  it('are cut and pulled without moving the pieces', () => {
    const { doc: oCut, second: sSecond } = splitTune(oWith, sTune, 5)!
    expect(oCut.film!.tunes).toMatchObject([{ at: 2, from: 0, to: 3 }, { id: sSecond, at: 5, from: 3, to: 20 }])
    expect(trimTune(oCut, sSecond, 'start', 10).film!.tunes[1]).toMatchObject({ at: 12, from: 10, to: 20 })
    expect(trimTune(oWith, sTune, 'end', 99).film!.tunes[0]).toMatchObject({ to: 20 })
    expect(times(oCut)).toEqual(times(oFilm))
  })
  it('are kept with the project', () => {
    expect(picturesOf([oWith]).has('m')).toBe(true)
    expect([...picturesOf([renameShared(oWith, (sOne) => `${sOne}!`)])].filter((sOne) => sOne.endsWith('!'))).toEqual(['m!'])
  })
})
