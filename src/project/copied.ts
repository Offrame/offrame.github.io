/* The light of a photo, copied to be given to another one, in this project or in any other. It is kept sealed next to the
   filters, so that closing the app in between does not lose it. */

import { ref } from 'vue'
import { isPlain, type Recipe } from '../engine/recipe'
import type { Layer, Worn } from './model'
import { allOwn, putOwn } from './vault'

export const COPIED = 'copied'
export interface Copied {
  id: typeof COPIED
  recipe: Recipe
  filter?: Worn
}
export const copied = ref<Copied | null>(null)
let oAsked: Promise<void> | undefined
/** Only the first time: from then on, what was copied last is the one here. */
export const loadCopied = (): Promise<void> => (oAsked ??= allOwn<Copied>('filters').then((aKept) => void (copied.value ??= aKept.find(({ id: sId }) => sId === COPIED) ?? null)))

/** What was found lacking in one photo says nothing of another. */
const bare = ({ scan: _, ...oRecipe }: Recipe): Recipe => oRecipe as Recipe
const bareWorn = (oWorn?: Worn): Worn | undefined => (oWorn?.own ? { ...oWorn, own: { ...oWorn.own, recipe: bare(oWorn.own.recipe), under: bareWorn(oWorn.own.under) } } : oWorn)
export const hasLight = (oLayer: Layer): boolean => !isPlain(oLayer.recipe) || !!oLayer.filter
export function copyLight(oLayer: Layer): Promise<void> {
  copied.value = { id: COPIED, recipe: bare(oLayer.recipe), filter: bareWorn(oLayer.filter) }
  return putOwn('filters', COPIED, copied.value)
}
export const isSameLight = (oLayer: Layer, oLight: Copied): boolean => JSON.stringify([bare(oLayer.recipe), bareWorn(oLayer.filter)]) === JSON.stringify([oLight.recipe, oLight.filter])
/** The same light for another photo. `scan` says what that one lacks, for the corrections that need it. */
export function lightFor({ recipe: oRecipe, filter: oFilter }: Copied, scan: () => number[] | undefined): Pick<Layer, 'recipe' | 'filter'> {
  const scanned = (oOne: Recipe): Recipe => (oOne.fix ? { ...oOne, scan: scan() } : oOne)
  return { recipe: scanned(oRecipe), filter: oFilter?.own ? { ...oFilter, own: { ...oFilter.own, recipe: scanned(oFilter.own.recipe) } } : oFilter }
}
