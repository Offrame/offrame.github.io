/* What moves a film brings with it all that reads videos, which is not needed for a photo: it is got ready before the editor is
   opened, so that in it everything can be done in the same touch. */

type Tools = typeof import('./deck')
let oTools: Tools | undefined
export const readyFilm = async (): Promise<void> => {
  oTools = await import('./deck')
}
export function film(): Tools {
  if (!oTools) throw new Error('Falta lo que mueve los vídeos.')
  return oTools
}
