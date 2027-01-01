import { describe, expect, it } from 'vitest'
import { FILTERS, filterById } from './filters'
import { complete, follow, intoLayer, invert, isPlain, ontoDoc, overlap, PLAIN, tilesFor, WHOLE } from './recipe'
import { CURVE_STEPS, isSilent, lineThrough, looksAround, mix, reachOf, scanOf, SILENT, toneOf } from './tone'
import { fitShort } from './video'

describe('recipe', () => {
  it('does nothing when nothing is asked for', () => {
    expect(isSilent(toneOf(PLAIN))).toBe(true)
    expect(isPlain(complete({ contrast: 0 }))).toBe(true)
    expect(isPlain({ ...PLAIN, bands: Array(24).fill(0) })).toBe(true)
    expect(isPlain({ ...PLAIN, curve: { red: [0, 0, 1, 0.9] } })).toBe(false)
  })
  it('opens projects that were saved with fewer controls', () => {
    expect(complete({ exposure: 20 } as never)).toEqual({ ...PLAIN, exposure: 20 })
  })
  it('stays within limits', () => {
    expect(toneOf({ ...PLAIN, exposure: 900 }).gain).toBe(2)
    expect(toneOf({ ...PLAIN, saturation: -900 }).saturation).toBe(-1)
  })
  it('knows when it has to look around', () => {
    expect(looksAround(toneOf({ ...PLAIN, contrast: 50, warmth: 50 }))).toBe(false)
    expect(looksAround(toneOf({ ...PLAIN, backlight: 50 }))).toBe(true)
    expect(reachOf(toneOf(PLAIN))).toBe(0)
    expect(reachOf(toneOf({ ...PLAIN, split: 50 }))).toBeGreaterThan(0)
  })
})

describe('mixtures', () => {
  it('adds a filter and what is done on top of it', () => {
    const oTone = mix([{ contrast: 0.4, bands: Array(24).fill(0.2) }, 0.5], [toneOf({ ...PLAIN, contrast: 10 }), 1])
    expect(oTone.contrast).toBeCloseTo(0.3)
    expect(oTone.bands![3]).toBeCloseTo(0.1)
  })
  it('puts one curve behind another, and half of one is half of it', () => {
    const oLift = toneOf({ ...PLAIN, curve: { all: [0, 0.2, 1, 1] } })
    expect(mix([oLift, 1]).curve![0]).toBeCloseTo(0.2)
    expect(mix([oLift, 0.5]).curve![0]).toBeCloseTo(0.1)
    expect(mix([oLift, 1], [oLift, 1]).curve![0]).toBeCloseTo(0.36, 2)
    expect(oLift.curve).toHaveLength(CURVE_STEPS * 4)
  })
  it('never lets a curve go back on itself', () => {
    const line = lineThrough([0, 0, 0.1, 0.6, 0.5, 0.62, 1, 1])
    let fLast = -1
    for (let i = 0; i <= 200; i++) {
      expect(line(i / 200)).toBeGreaterThanOrEqual(fLast - 1e-9)
      fLast = line(i / 200)
    }
  })
  it('finds the black, the white and the cast of a photo', () => {
    const aPixels = new Uint8ClampedArray(400).map((_, i) => (i % 4 === 3 ? 255 : 40 + (i >> 2) + (i % 4 === 0 ? 20 : 0)))
    const [fLow, fHigh, , fRed, , fBlue] = scanOf(aPixels)
    expect(fLow).toBeLessThanOrEqual(0.09)
    expect(fHigh).toBeGreaterThanOrEqual(0.74)
    expect(fRed).toBeLessThan(fBlue)
  })
})

describe('filters', () => {
  it('has the sixty that were asked for, with names of their own', () => {
    const aAll = FILTERS.flatMap(({ filters: aFilters }) => aFilters)
    expect(FILTERS.map(({ filters: aFilters }) => aFilters.length)).toEqual([20, 10, 10, 10, 10])
    expect(new Set(aAll.map(({ id: sId }) => sId)).size).toBe(60)
    expect(new Set(aAll.map(({ name: sName }) => sName)).size).toBe(60)
    expect(aAll.every(({ id: sId }) => /^[a-z-]+$/.test(sId))).toBe(true)
  })
  it('only uses what the engine knows', () => {
    for (const { filters: aFilters } of FILTERS)
      for (const { tone: oTone } of aFilters) expect(Object.keys(oTone).filter((sDial) => !(sDial in SILENT) && sDial !== 'bands')).toEqual([])
    expect(filterById('gym-sala-fria')?.name).toBe('Sala fría')
  })
})

describe('geometry', () => {
  it('goes to the layer and back, leaning included', () => {
    const oStand = { box: { x: 0.2, y: 0.1, w: 0.5, h: 0.6 }, turn: 0.7, flipX: true, leanX: 0.8, leanY: -0.4 }
    const oSpot = follow(ontoDoc(oStand, 0.75), 0.1, 0.9)
    const oBack = follow(intoLayer(oStand, 0.75), oSpot.x, oSpot.y)
    expect(oBack.x).toBeCloseTo(0.1)
    expect(oBack.y).toBeCloseTo(0.9)
    expect(invert(invert([2, 0, 1, 0, 3, 0, 0, 0, 1]))[0]).toBeCloseTo(2)
  })
  it('covers a 48 MP photo exactly once', () => {
    const aTiles = tilesFor(8064, 6048, 2048)
    expect(aTiles).toHaveLength(12)
    expect(aTiles.reduce((iArea, oTile) => iArea + oTile.w * oTile.h, 0)).toBe(8064 * 6048)
  })
  it('gives the shared piece of two boxes, or nothing', () => {
    expect(overlap(WHOLE, { x: 0.5, y: -1, w: 2, h: 1.25 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.25 })
    expect(overlap(WHOLE, { x: 1, y: 0, w: 1, h: 1 })).toBeNull()
  })
})

describe('video size', () => {
  it('fits the short side in even numbers and never enlarges', () => {
    expect(fitShort(3840, 2160, 1080)).toEqual({ w: 1920, h: 1080 })
    expect(fitShort(2160, 3840, 1080)).toEqual({ w: 1080, h: 1920 })
    expect(fitShort(721, 405, 1080)).toEqual({ w: 722, h: 406 })
  })
})
