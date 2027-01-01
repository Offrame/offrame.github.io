/* What each version brings, the newest first. It is what the person reads before saying yes to it. */
export interface Change {
  name: string
  what: string[]
}
export const CHANGES: Change[] = [
  { name: '0.2', what: ['Menú y proyectos guardados y cifrados en tu dispositivo', 'Editor con capas, máscaras, mezclas y ajustes básicos', 'Exportar en JPG, PNG y WebP eligiendo tamaño y calidad', 'Las versiones nuevas piden permiso'] },
]
