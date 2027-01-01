/* The looks of a text that the person keeps, to use them again on other photos. */

import { ref } from 'vue'
import type { TextStyle } from '../text/style'
import { newId } from './model'
import { allOwn, dropOwn, putOwn } from './vault'

export interface KeptStyle {
  id: string
  name: string
  made: number
  style: TextStyle
}
export const ownStyles = ref<KeptStyle[]>([])

export const loadStyles = async (): Promise<void> => void (ownStyles.value = (await allOwn<KeptStyle>('styles')).sort((oOne, oOther) => oOther.made - oOne.made))
export async function keepStyle(sName: string, oStyle: TextStyle): Promise<KeptStyle> {
  // The photo that fills some letters belongs to its project: on its own, the style keeps the letters and not the photo
  const oKept: KeptStyle = { id: `own-${newId()}`, name: sName, made: Date.now(), style: oStyle.fill.kind === 'picture' ? { ...oStyle, fill: { kind: 'colour', colour: '#ffffff' } } : oStyle }
  await putOwn('styles', oKept.id, oKept)
  ownStyles.value = [oKept, ...ownStyles.value]
  return oKept
}
export async function forgetStyle(sId: string): Promise<void> {
  await dropOwn('styles', sId)
  ownStyles.value = ownStyles.value.filter((oStyle) => oStyle.id !== sId)
}
