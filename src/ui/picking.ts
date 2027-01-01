/* On an iPhone, a photo that is only in iCloud is downloaded while the screen where it was chosen is still there, and
   the page is told nothing until it has it. Nothing can be drawn over that screen: what can be done is that, behind it
   and from the moment it goes away, it is clear what is being waited for. */

import { meanwhile } from './notice'

const isPhone = (): boolean => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
/** What can be chosen as a photo. On a computer, the ones of an iPhone have to be named one by one; on the phone, naming them
    would make it change them. */
export const PHOTO_TYPES = isPhone() ? 'image/*' : 'image/*,.heic,.heif'
/** In a collage there may also be videos. */
export const MEDIA_TYPES = `${PHOTO_TYPES},video/*`
export const isPhotoFile = ({ type: sType, name: sName }: File): boolean => sType.startsWith('image/') || /\.hei[cf]$/i.test(sName)
const isPhotos = (oTarget: EventTarget | null): boolean => oTarget instanceof HTMLInputElement && oTarget.type === 'file' && !oTarget.disabled && oTarget.accept.startsWith('image/')

export function watchPicking(): void {
  if (!isPhone()) return
  let fnEnd: (() => void) | undefined
  const end = (): void => {
    fnEnd?.()
    fnEnd = undefined
  }
  addEventListener('click', ({ target: oTarget }) => {
    if (!isPhotos(oTarget)) return
    end()
    void meanwhile((oTarget as HTMLInputElement).accept === MEDIA_TYPES ? 'Esperando lo que has elegido. Si está en iCloud, el iPhone lo descarga antes' : 'Esperando la foto. Si está en iCloud, el iPhone la descarga antes', new Promise<void>((fnDone) => (fnEnd = fnDone)))
  })
  // Chosen, given up or, if the phone does not say, the next touch
  for (const sWhat of ['change', 'cancel', 'pointerdown']) addEventListener(sWhat, end, true)
}
