/* What each version brings, the newest first. It is what the person reads before saying yes to it. */
export interface Change {
  name: string
  what: string[]
}
export const CHANGES: Change[] = [
  { name: '0.9', what: ['Plantillas: guarda cualquier diseño y úsalo otra vez con otras fotos', 'Exportar en PSD con las capas por separado, para Photoshop y otros programas', 'Cambiar el nombre de los proyectos'] },
  { name: '0.8', what: ['Collage: de 1 a 12 fotos, con plantillas para cada número', 'Arrastra los bordes para dar más espacio a una foto, y mantén pulsada una para cambiarla de sitio', 'Separación, esquinas, fondo y formato', 'Divide y une huecos para hacer tus plantillas, y guárdalas', 'Cada foto se edita por separado con todas las herramientas'] },
  { name: '0.7', what: ['Borrador: pinta encima de lo que sobra y se rellena con lo de alrededor, sin IA', 'Si no te gusta el relleno, prueba otro', 'Clonar: copia una parte de la foto en otro sitio', 'La foto original no se toca: los arreglos se quitan cuando quieras'] },
  { name: '0.6', what: ['Stickers: rodea algo con el dedo y se recorta solo por su borde, sin IA', 'Contorno y sombra alrededor del recorte', 'Si lo recortas de la misma foto, queda encima de donde estaba: puedes meter un texto detrás'] },
  { name: '0.5', what: ['Dibujar: ocho pinceles y una goma que solo borra lo dibujado', 'Flechas, cuadros, círculos, bocadillos y más formas', 'Censura con mosaico, desenfoque o bloque, a pincel o por zonas'] },
  { name: '0.4', what: ['Texto: 40 fuentes y las tuyas, 20 estilos y los que guardes', 'Cada palabra puede tener su fuente, su color y su tamaño', 'Contornos, sombra, volumen, brillo, fondo, curva y relleno con degradado o con una foto', 'Coger colores de la foto', 'Poner el texto detrás de lo que quieras'] },
  { name: '0.3.1', what: ['Toca la herramienta abierta para cerrarla y ver bien la foto', 'Ajustar vuelve a su primer diseño, con más espacio'] },
  { name: '0.3', what: ['Ajustar completo: luz, color con HSL y curva, detalles e iluminación', '60 filtros en cinco grupos, y los tuyos', 'Recortar, girar, enderezar y corregir la perspectiva, sin perder nada', 'La foto guardada lleva la fecha de ese momento', 'Colores más fieles en las fotos del iPhone'] },
  { name: '0.2', what: ['Menú y proyectos guardados y cifrados en tu dispositivo', 'Editor con capas, máscaras, mezclas y ajustes básicos', 'Exportar en JPG, PNG y WebP eligiendo tamaño y calidad', 'Las versiones nuevas piden permiso'] },
]
