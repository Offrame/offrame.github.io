import { describe, expect, it } from 'vitest'
import { newCollage, photoAt, putPhoto, removeCell } from '../collage/collage'
import { heardIn, movingIn, picturesOf, renamePictures, renameShared, secondsOf, soundOf, type Clip, type Doc } from '../project/model'
import { clock } from '../ui/clock'
import { framesIn, movieSize } from './pace'

const clip = (sName: string, fSeconds: number, bSound = true): Clip => ({ parts: [`${sName}1`, `${sName}2`], size: 9, type: 'video/mp4', seconds: fSeconds, sound: bSound })
const oDoc = newCollage([{ picture: 'a', ratio: 1 }, { picture: 'b', ratio: 1, clip: clip('b', 4, false) }, { picture: 'c', ratio: 1, clip: clip('c', 7.5) }, { picture: 'd', ratio: 1, clip: clip('d', 2) }])
const idOf = (sPicture: string): string => movingIn(oDoc).find(({ picture }) => picture === sPicture)!.id

describe('a collage that moves', () => {
  it('lasts as long as its longest video', () => {
    expect(secondsOf(oDoc)).toBe(7.5)
    expect(framesIn(oDoc)).toBe(225)
    expect(movingIn(oDoc).map(({ name }) => name)).toEqual(['Vídeo', 'Vídeo 2', 'Vídeo 3'])
    expect([0, 7.4, 59.6, 90].map(clock)).toEqual(['0:00', '0:07', '1:00', '1:30'])
  })
  it('lets one be heard: the first that can, or the one that is chosen', () => {
    expect(heardIn(oDoc)?.picture).toBe('c')
    const hear = (sound: Doc['sound']): Doc => ({ ...oDoc, sound })
    expect(soundOf(hear({ kind: 'layer', layer: idOf('d') }))?.parts[0]).toBe('d1')
    expect(soundOf(hear({ kind: 'none' }))).toBeUndefined()
    expect(soundOf(hear({ kind: 'file', name: 'x', clip: clip('x', 3) }))?.parts[0]).toBe('x1')
    // If the one that was chosen is no longer there, another is heard
    const oChosen = hear({ kind: 'layer', layer: idOf('d') })
    expect(heardIn(removeCell(oChosen, movingIn(oDoc).at(-1)!.cell!))?.picture).toBe('c')
  })
  it('keeps every piece of its videos, and of the sound that was brought', () => {
    const oHeard: Doc = { ...oDoc, sound: { kind: 'file', name: 'x', clip: clip('x', 3) } }
    expect([...picturesOf([oHeard])].sort()).toEqual(['a', 'b', 'b1', 'b2', 'c', 'c1', 'c2', 'd', 'd1', 'd2', 'x1', 'x2'])
    const rename = (sOne: string): string => `${sOne}!`
    const oOther = { ...renameShared(oHeard, rename), layers: oHeard.layers.map((oLayer) => renamePictures(oLayer, rename)) }
    expect([...picturesOf([oOther])].every((sOne) => sOne.endsWith('!'))).toBe(true)
  })
  it('stops moving where a photo takes the place of a video', () => {
    const sCell = movingIn(oDoc)[1].cell!
    const oStill = putPhoto(oDoc, sCell, { picture: 'z', ratio: 2 })
    expect(photoAt(oStill, sCell)).toMatchObject({ picture: 'z', name: 'Foto 2' })
    expect(secondsOf(oStill)).toBe(4)
    expect(photoAt(putPhoto(oStill, sCell, { picture: 'y', ratio: 2, clip: clip('y', 9) }), sCell)).toMatchObject({ name: 'Vídeo 2', clip: { seconds: 9 } })
  })
  it('has sides that a video can have', () => {
    expect(movieSize(oDoc, 1080)).toEqual({ w: 1080, h: 1350 })
    for (const [w, h] of [[2731, 4096], [4096, 2301], [999, 1001]]) {
      const oSize = movieSize({ ...oDoc, w, h }, 720)
      expect(Math.min(oSize.w, oSize.h)).toBe(720)
      expect((oSize.w % 2) + (oSize.h % 2)).toBe(0)
    }
  })
})
