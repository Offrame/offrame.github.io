/* Undo and redo. It remembers whole documents, which cost little because they share what did not change,
   and it can be put away with the project: closing the app does not take away the way back. */

import { complete } from '../engine/recipe'
import type { Doc, Layer } from './model'

export interface Step {
  doc: Doc
  /** What was done to get here, as the person would say it. */
  label: string
}
const MOST_STEPS = 80
const KEPT_STEPS = 30

export class History {
  private aSteps: Step[]
  private iAt: number
  private sJoin = ''

  constructor(aSteps: Step[], iAt = aSteps.length - 1) {
    this.aSteps = aSteps
    this.iAt = iAt
  }
  get now(): Doc {
    return this.aSteps[this.iAt].doc
  }
  get docs(): Doc[] {
    return this.aSteps.map((oStep) => oStep.doc)
  }
  get canUndo(): boolean {
    return this.iAt > 0
  }
  get canRedo(): boolean {
    return this.iAt < this.aSteps.length - 1
  }
  /** What undoing would take back. */
  get last(): string {
    return this.aSteps[this.iAt].label
  }

  /** `sJoin` puts together what is one gesture: a whole drag of a control is a single step. */
  add(oDoc: Doc, sLabel: string, sJoin = ''): void {
    if (oDoc === this.now) return
    if (sJoin && sJoin === this.sJoin && !this.canRedo) this.aSteps[this.iAt] = { doc: oDoc, label: sLabel }
    else {
      this.aSteps = [...this.aSteps.slice(0, this.iAt + 1), { doc: oDoc, label: sLabel }].slice(-MOST_STEPS)
      this.iAt = this.aSteps.length - 1
    }
    this.sJoin = sJoin
  }
  /** The gesture is over: the next one starts a step of its own. */
  settle(): void {
    this.sJoin = ''
  }
  undo(): string | null {
    if (!this.canUndo) return null
    this.settle()
    return this.aSteps[this.iAt--].label
  }
  redo(): string | null {
    if (!this.canRedo) return null
    this.settle()
    return this.aSteps[++this.iAt].label
  }

  pack(): PackedHistory {
    const iFrom = Math.max(0, this.iAt - KEPT_STEPS)
    const aPool: Layer[] = []
    const mPlaces = new Map<Layer, number>()
    const place = (oLayer: Layer): number => {
      let iPlace = mPlaces.get(oLayer)
      if (iPlace === undefined) mPlaces.set(oLayer, (iPlace = aPool.push(oLayer) - 1))
      return iPlace
    }
    return { at: this.iAt - iFrom, steps: this.aSteps.slice(iFrom).map(({ doc: { layers: aLayers, ...oDoc }, label: sLabel }) => ({ label: sLabel, ...oDoc, layers: aLayers.map(place) })), pool: aPool }
  }
  static unpack({ at: iAt, steps: aSteps, pool: aKept }: PackedHistory): History {
    const aPool = aKept.map((oLayer) => ({ ...oLayer, recipe: complete(oLayer.recipe) }))
    return new History(aSteps.map(({ label: sLabel, layers: aLayers, ...oDoc }) => ({ label: sLabel, doc: { ...oDoc, layers: aLayers.map((iPlace) => aPool[iPlace]) } })), iAt)
  }
}
export interface PackedHistory {
  at: number
  steps: (Omit<Doc, 'layers'> & { label: string; layers: number[] })[]
  /** Each layer once, however many steps it appears in. */
  pool: Layer[]
}
