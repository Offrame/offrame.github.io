import { describe, expect, it } from 'vitest'
import { asSeen, boxAround, canJoin, changeGroup, copyGroup, docFrom, gather, handleOf, isStill, membersOf, moveTile, replaceLayers, scatter, shiftBetween, shiftGroup, tilesOf } from './groups'
import { addLayer, adjustLayer, cornersOf, newDoc, photoLayer, removeLayer, type Doc, type PhotoLayer } from './model'

const named = (oDoc: Doc): string => oDoc.layers.map(({ name: sName, group: sGroup }) => sName + (sGroup ? '*' : '')).join(' ')
const idOf = (oDoc: Doc, sName: string): string => oDoc.layers.find((oLayer) => oLayer.name === sName)!.id
/** From back to front: Foto A B C D. */
const five = ['A', 'B', 'C', 'D'].reduce((oDoc, sName, i) => addLayer(oDoc, photoLayer(sName, sName, 1, { x: 0.2 + i * 0.1, y: 0.3, w: 0.2, turn: i * 0.2 })), newDoc('p', 1000, 500))
const grouped = gather(five, [idOf(five, 'B'), idOf(five, 'D')])

describe('groups', () => {
  it('brings together those that were apart, where the one in front was', () => {
    expect(named(grouped.doc)).toBe('Foto A C B* D*')
    expect(named(five)).toBe('Foto A B C D')
    const oAgain = gather(grouped.doc, [idOf(five, 'A'), ...membersOf(grouped.doc, grouped.group.id).map(({ id: sId }) => sId)])
    expect(named(oAgain.doc)).toBe('Foto C A* B* D*')
    expect(oAgain.doc.groups).toHaveLength(1)
  })
  it('does not break the group that some are taken from', () => {
    const oThree = gather(five, ['B', 'C', 'D'].map((sName) => idOf(five, sName)))
    const oPart = gather(oThree.doc, [idOf(five, 'C'), idOf(five, 'A')])
    expect(named(oPart.doc)).toBe('Foto B* D* A* C*')
    expect(new Set(oPart.doc.layers.slice(1, 3).map(({ group: sGroup }) => sGroup))).toEqual(new Set([oThree.group.id]))
  })
  it('puts a new one in the group of the one under it, and goes away when it is empty', () => {
    const oMore = addLayer(grouped.doc, adjustLayer('Luz'), idOf(five, 'B'))
    expect(named(oMore)).toBe('Foto A C B* Luz* D*')
    const oEmpty = ['B', 'D'].reduce((oDoc, sName) => removeLayer(oDoc, idOf(five, sName)), grouped.doc)
    expect(oEmpty.groups).toBeUndefined()
  })
  it('hides and holds all of them without changing what each had', () => {
    const oHidden = changeGroup(grouped.doc, grouped.group.id, { hidden: true, locked: true })
    expect(asSeen(oHidden).layers.map(({ hidden: bHidden }) => bHidden)).toEqual([false, false, false, true, true])
    expect(asSeen(oHidden)).toBe(asSeen(oHidden))
    expect(oHidden.layers[4].hidden).toBe(false)
    expect(isStill(oHidden, oHidden.layers[3])).toBe(true)
    const oLoose = scatter(changeGroup(oHidden, grouped.group.id, { opacity: 50 }), grouped.group.id)
    expect(named(oLoose)).toBe('Foto A C B D')
    expect(oLoose.layers[4]).toMatchObject({ hidden: true, locked: true, opacity: 50 })
  })
  it('moves, turns and enlarges them as one thing', () => {
    const { doc: oDoc, group: oGroup } = grouped
    const oHandle = handleOf(oDoc, oGroup.id)!
    const oMoved = shiftGroup(oDoc, oGroup.id, shiftBetween(oHandle.place, { ...oHandle.place, x: oHandle.place.x + 0.1, w: oHandle.place.w * 2, turn: Math.PI / 2 }))
    const far = (oOne: Doc): number => {
      const [oB, oD] = membersOf(oOne, oGroup.id) as PhotoLayer[]
      return Math.hypot((oB.place.x - oD.place.x) * 2, oB.place.y - oD.place.y)
    }
    expect(far(oMoved)).toBeCloseTo(far(oDoc) * 2, 8)
    expect((oMoved.layers[3] as PhotoLayer).place.turn - (oDoc.layers[3] as PhotoLayer).place.turn).toBeCloseTo(Math.PI / 2, 8)
    expect(oMoved.layers[1]).toBe(oDoc.layers[1])
    // Going back leaves each corner where it was
    const oBack = shiftGroup(oMoved, oGroup.id, { from: { x: oHandle.place.x + 0.1, y: oHandle.place.y }, to: { x: oHandle.place.x, y: oHandle.place.y }, times: 0.5, turn: -Math.PI / 2 })
    cornersOf(oBack.layers[4] as PhotoLayer, 2).forEach(({ x }, i) => expect(x).toBeCloseTo(cornersOf(oDoc.layers[4] as PhotoLayer, 2)[i].x, 8))
  })
  it('takes the mask of the page along', () => {
    const oMasked: Doc = { ...grouped.doc, layers: grouped.doc.layers.map((oLayer) => (oLayer.name === 'D' ? { ...adjustLayer('D'), group: grouped.group.id, mask: { from: 'none', inverse: false, strokes: [{ points: [0.5, 0.5], size: 0.1, soft: 0, shows: true }] } } : oLayer)) }
    const oMoved = shiftGroup(oMasked, grouped.group.id, { from: { x: 0, y: 0 }, to: { x: 0.1, y: 0 }, times: 2, turn: 0 })
    expect(oMoved.layers[4].mask!.strokes[0]).toMatchObject({ points: [1.1, 1], size: 0.2 })
  })
  it('copies all of them, and puts one where several were', () => {
    const oCopy = copyGroup(grouped.doc, grouped.group.id)!
    expect(named(oCopy.doc)).toBe('Foto A C B* D* B* D*')
    expect(oCopy.group.name).toBe('Grupo copia')
    expect((oCopy.doc.layers[5] as PhotoLayer).place.x).toBeCloseTo(0.33, 8)
    const oNew = photoLayer('Nueva', 'n', 1)
    expect(named(replaceLayers(grouped.doc, [idOf(five, 'B'), idOf(five, 'D')], oNew))).toBe('Foto A C Nueva')
    expect(named(replaceLayers(grouped.doc, [idOf(five, 'D')], oNew))).toBe('Foto A C B* Nueva*')
    expect(named(replaceLayers(grouped.doc, [idOf(five, 'A'), idOf(five, 'B')], oNew))).toBe('Foto C Nueva D*')
    expect(boxAround(five, [five.layers[0]])).toMatchObject({ x: 0, w: 1 })
  })
})

describe('the panel', () => {
  const sGroup = grouped.group.id
  const names = (sOpen = ''): string => tilesOf(grouped.doc, sOpen).map((oTile) => (oTile.kind === 'layer' ? oTile.layer.name : oTile.kind === 'group' ? '[' : ']')).join(' ')
  const move = (sKey: string, iGap: number, sOpen = ''): string => named(docFrom(grouped.doc, moveTile(tilesOf(grouped.doc, sOpen), sKey, iGap)))
  it('shows a group closed or with what it has', () => {
    expect(names()).toBe('[ C A Foto')
    expect(names(sGroup)).toBe('[ D B ] C A Foto')
    expect(docFrom(grouped.doc, tilesOf(grouped.doc, sGroup))).toBe(grouped.doc)
  })
  it('takes one in and out of it, and never one group into another', () => {
    const sC = idOf(five, 'C')
    expect(move(sC, 1, sGroup)).toBe('Foto A B* D* C*')
    expect(move(sC, 3, sGroup)).toBe('Foto A C* B* D*')
    expect(move(sC, 4, sGroup)).toBe('Foto A C B* D*')
    expect(move(sC, 0, sGroup)).toBe('Foto A B* D* C')
    expect(move(idOf(five, 'B'), 9, sGroup)).toBe('B Foto A C D*')
    expect(move(sGroup, 2)).toBe('Foto B* D* A C')
    const oTwo = gather(grouped.doc, [idOf(five, 'A'), sC])
    const aTiles = tilesOf(oTwo.doc, sGroup)
    expect(named(docFrom(oTwo.doc, moveTile(aTiles, oTwo.group.id, 2)))).toBe('Foto A* C* B* D*')
  })
  it('leaves the photos of a collage where they are', () => {
    const oCell = { ...photoLayer('Hueco', 'h', 1), cell: 'c' }
    expect(canJoin(oCell)).toBe(false)
    const oDoc = { ...grouped.doc, layers: [...grouped.doc.layers, oCell] }
    expect(named(docFrom(oDoc, moveTile(tilesOf(oDoc, sGroup), oCell.id, 2)))).toBe('Foto A C Hueco B* D*')
  })
})
