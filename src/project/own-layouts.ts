/* The ways of sharing out a page that the person keeps. */

import { ref } from 'vue'
import type { Template } from '../collage/grid'
import { newId } from './model'
import { allOwn, dropOwn, putOwn } from './vault'

export interface KeptLayout extends Template {
  made: number
}
export const ownLayouts = ref<KeptLayout[]>([])
export const loadLayouts = async (): Promise<void> => void (ownLayouts.value = (await allOwn<KeptLayout>('layouts')).sort((oOne, oOther) => oOther.made - oOne.made))
export async function keepLayout(aCells: number[][]): Promise<void> {
  const oKept: KeptLayout = { id: `own-${newId()}`, made: Date.now(), cells: aCells }
  await putOwn('layouts', oKept.id, oKept)
  ownLayouts.value = [oKept, ...ownLayouts.value]
}
export async function forgetLayout(sId: string): Promise<void> {
  await dropOwn('layouts', sId)
  ownLayouts.value = ownLayouts.value.filter((oOne) => oOne.id !== sId)
}
