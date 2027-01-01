/* What each version brings, the newest first. It is what the person reads before saying yes to it. */
export interface Change {
  name: string
  what: string[]
}
export const CHANGES: Change[] = [
  { name: '0.3.1', what: ['Toca la herramienta abierta para cerrarla y ver bien la foto', 'Ajustar vuelve a su primer diseño, con más espacio'] },
  { name: '0.3', what: ['Ajustar completo: luz, color con HSL y curva, detalles e iluminación', '60 filtros en cinco grupos, y los tuyos', 'Recortar, girar, enderezar y corregir la perspectiva, sin perder nada', 'La foto guardada lleva la fecha de ese momento', 'Colores más fieles en las fotos del iPhone'] },
  { name: '0.2', what: ['Menú y proyectos guardados y cifrados en tu dispositivo', 'Editor con capas, máscaras, mezclas y ajustes básicos', 'Exportar en JPG, PNG y WebP eligiendo tamaño y calidad', 'Las versiones nuevas piden permiso'] },
]
