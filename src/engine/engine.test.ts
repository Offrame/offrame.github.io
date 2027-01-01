import { describe, expect, it } from 'vitest'
import { overlap, PLAIN, strengthsOf, tilesFor, WHOLE } from './recipe'
import { fitShort } from './video'

describe('recipe', () => {
  it('does nothing when nothing is asked for', () => {
    expect(strengthsOf(PLAIN)).toEqual({ gain: 1, contrast: 1, lift: 0, saturation: 1, warmth: 0, fade: 0, vignette: 0 })
  })
  it('stays within limits', () => {
    expect(strengthsOf({ ...PLAIN, exposure: 900 }).gain).toBe(4)
    expect(strengthsOf({ ...PLAIN, saturation: -900 }).saturation).toBe(0)
  })
})

describe('tiles', () => {
  it('covers a 48 MP photo exactly once', () => {
    const aTiles = tilesFor(8064, 6048, 2048)
    expect(aTiles).toHaveLength(12)
    expect(aTiles.reduce((iArea, oTile) => iArea + oTile.w * oTile.h, 0)).toBe(8064 * 6048)
  })
})

describe('overlap', () => {
  it('gives the shared piece, or nothing', () => {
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
