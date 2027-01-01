import { APP_NAME } from '../config'
import { VERDICT_TEXT, type Facts } from './verdict'
import type { CheckId, Journal } from './journal'

export const CHECKS: { id: CheckId; name: string; needs: 'photo' | 'video' | null }[] = [
  { id: 'storage', name: 'Guardar borradores', needs: null },
  { id: 'photo', name: 'Editar una foto grande', needs: 'photo' },
  { id: 'layers', name: 'Diez capas', needs: 'photo' },
  { id: 'video', name: 'Editar y exportar vídeo', needs: 'video' },
  { id: 'collage', name: 'Collage de cuatro vídeos', needs: 'video' },
]
const line = (oFacts: Facts): string => Object.entries(oFacts).map(([sName, oValue]) => `${sName}: ${oValue === true ? 'sí' : oValue === false ? 'no' : oValue}`).join(', ')

/** Figures only: it can be pasted in a chat without giving anything away. */
export function writeReport(oJournal: Journal, oDevice: Facts, iOutside: number): string {
  const aLines = [`Prueba de ${APP_NAME}`, `Dispositivo: ${line(oDevice)}`, `Conexiones a otros sitios: ${iOutside}`]
  for (const { id: sId, name: sName } of CHECKS) {
    const oResult = oJournal.results[sId]
    aLines.push(oResult ? `${sName}: ${VERDICT_TEXT[oResult.verdict]}. ${oResult.text} [${line(oResult.facts)}]` : `${sName}: sin hacer`)
  }
  for (const [sKind, sName] of [['photo', 'Colores de la foto'], ['video', 'Colores del vídeo']] as const) {
    const bRight = oJournal.looks?.[sKind]
    if (bRight !== undefined) aLines.push(`${sName}: ${bRight ? 'se ven bien' : 'se ven raros'}`)
  }
  return aLines.join('\n')
}
