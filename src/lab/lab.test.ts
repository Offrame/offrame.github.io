import { describe, expect, it } from 'vitest'
import { isOutside } from '../lib/network'
import { clearJournal, readJournal, writeJournal } from './journal'
import { writeReport } from './report'
import { collageVerdict, photoVerdict, videoVerdict } from './verdict'

const shelf = (): Storage => {
  const mKept = new Map<string, string>()
  return { getItem: (sKey: string) => mKept.get(sKey) ?? null, setItem: (sKey: string, sValue: string) => mKept.set(sKey, sValue), removeItem: (sKey: string) => mKept.delete(sKey) } as unknown as Storage
}

describe('journal', () => {
  it('knows which check the page fell in', () => {
    const oShelf = shelf()
    writeJournal(oShelf, { results: {}, running: 'layers' })
    const oJournal = readJournal(oShelf)
    expect(oJournal.results.layers).toMatchObject({ verdict: 'bad', facts: { cierre: true } })
    expect(oJournal.running).toBeUndefined()
    // Opening it once more does not count a second fall
    expect(readJournal(oShelf)).toEqual(oJournal)
    clearJournal(oShelf)
    expect(readJournal(oShelf)).toEqual({ results: {} })
  })
  it('survives a broken note', () => {
    const oShelf = shelf()
    oShelf.setItem('offrame.lab', '{no')
    expect(readJournal(oShelf)).toEqual({ results: {} })
  })
})

describe('verdict', () => {
  it('takes the worst of what it measures', () => {
    expect(photoVerdict(8, 3)).toBe('good')
    expect(photoVerdict(8, 10)).toBe('tight')
    expect(photoVerdict(50, 1)).toBe('bad')
    expect(videoVerdict(1.2)).toBe('good')
    expect(collageVerdict(24, 1)).toBe('tight')
  })
})

describe('network', () => {
  const HOME = 'https://ejemplo.github.io/editor/'
  it('tells its own files from the rest', () => {
    expect(isOutside('https://ejemplo.github.io/editor/assets/a.js', HOME)).toBe(false)
    expect(isOutside('blob:https://ejemplo.github.io/1234', HOME)).toBe(false)
    expect(isOutside('https://otro.com/pixel.gif', HOME)).toBe(true)
  })
})

describe('report', () => {
  it('says what is missing', () => {
    const sReport = writeReport({ results: { photo: { verdict: 'good', text: 'Rápido.', facts: { exportarSegundos: 3 } } }, looks: { photo: false } }, { webgpu: true }, 0)
    expect(sReport).toContain('Editar una foto grande: Va bien. Rápido. [exportarSegundos: 3]')
    expect(sReport).toContain('Diez capas: sin hacer')
    expect(sReport).toContain('Colores de la foto: se ven raros')
  })
})
