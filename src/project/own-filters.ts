/* The filters that the person makes: an edition that came out well, kept to be used on other photos. */

import { ref } from 'vue'
import { COPIED } from './copied'
import type { OwnFilter } from './model'
import { newId } from './model'
import { allOwn, dropOwn, putOwn } from './vault'

export interface KeptFilter extends OwnFilter {
  id: string
  made: number
}
export const ownFilters = ref<KeptFilter[]>([])

export const loadFilters = async (): Promise<void> => void (ownFilters.value = (await allOwn<KeptFilter>('filters')).filter(({ id: sId }) => sId !== COPIED).sort((oOne, oOther) => oOther.made - oOne.made))
export async function keepFilter(oFilter: OwnFilter): Promise<KeptFilter> {
  const oKept: KeptFilter = { ...oFilter, id: `own-${newId()}`, made: Date.now() }
  await putOwn('filters', oKept.id, oKept)
  ownFilters.value = [oKept, ...ownFilters.value]
  return oKept
}
export async function forgetFilter(sId: string): Promise<void> {
  await dropOwn('filters', sId)
  ownFilters.value = ownFilters.value.filter((oFilter) => oFilter.id !== sId)
}
