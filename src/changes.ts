/* What each version brings, the newest first. It is what the person reads before saying yes to it. */
export interface Change {
  name: string
  /** All of it in a few words, for whoever is several versions behind. */
  title: string
  what: string[]
}
export const CHANGES: Change[] = [
  { name: '0.18', title: 'Tercera ronda de pruebas de IA', what: ['Mejorar la resolución usa otro método, hecho para vídeo, y mejora el vídeo entero en vez de unos fotogramas', 'Los subtítulos salen cuando se dice cada palabra', 'Distingue quién habla y da un color a cada voz. Si no acierta cuántos sois, se lo dices', 'Cuando se atasca repitiendo una frase, se queda solo con la primera'] },
  { name: '0.17', title: 'Segunda ronda de pruebas de IA', what: ['Seguir algo tiene dos ritmos, rápido y fino, sin tener que señalarlo otra vez', 'El modelo preciso de subtítulos gasta la tercera parte de memoria', 'Mejorar la resolución trabaja por trozos, para que el iPhone no cierre la página', 'Cada modelo va en su botón, y si la página se cierra se conserva lo medido'] },
  { name: '0.16', title: 'Prueba la inteligencia artificial', what: ['Pruebas de subtítulos, recorte que sigue el movimiento y más resolución, en Privacidad y ajustes', 'La IA trabaja dentro del dispositivo, en un sitio sin salida a internet y sin acceso a tus proyectos', 'Los modelos se descargan solo si los pides', 'Cerrada otra vía de salida del navegador, la de las videollamadas, que la app no usaba'] },
  { name: '0.15', title: 'Más sitio para la foto', what: ['Todos los paneles ocupan lo mismo y la foto se ve más grande, sin moverse al cambiar de herramienta', 'Menos texto: los gestos que no se ven se explican una sola vez', 'Con el móvil tumbado, las herramientas se ponen a los lados', 'Mejor con lector de pantalla, y botones más fáciles de acertar'] },
  { name: '0.14', title: 'Vídeos en el collage', what: ['Un collage puede llevar fotos y vídeos, y se exporta en MP4', 'Dura lo que el vídeo más largo; los más cortos se repiten', 'Elige qué se oye: uno de los vídeos, nada, o el sonido de otro vídeo', 'Filtros, ajustes, textos, dibujos y stickers también encima de los vídeos'] },
  { name: '0.13', title: 'Copiar la edición y fotos HEIC en el PC', what: ['Copia los ajustes y el filtro de una foto y pégalos en otra, también de otro proyecto', 'En el PC se abren las fotos HEIC del iPhone, con sus colores'] },
  { name: '0.12', title: 'Capas más cómodas, grupos y fusionar', what: ['Las capas van en fila, con su imagen: mantén pulsada una para cambiarla de sitio', 'Agrupar: varias capas se mueven, se ocultan y se atenúan a la vez', 'Fusionar varias capas en una sola imagen', 'El PSD conserva los grupos', 'Despiece está ahora sobre la foto'] },
  { name: '0.11', title: 'Dibujar con más fluidez', what: ['Dibujar, borrar con la goma, censurar y clonar van mucho más fluidos', 'Dos toques en un círculo de Ajustar lo devuelven a cero', 'Ajustar, Filtros y Texto ocupan menos, y la foto se ve más grande', 'Se avisa mientras se abre una foto, y de que las de iCloud tardan más'] },
  { name: '0.10', title: 'Llevar un proyecto a otro dispositivo', what: ['Llevar un proyecto a otro dispositivo en un archivo cifrado con tu contraseña', 'Traer esos archivos desde Proyectos', 'Arreglado: salir mientras se rellena ya no puede dejar un proyecto sin su foto', 'Arreglado: deshacer un texto lo quita entero, no letra a letra'] },
  { name: '0.9', title: 'Plantillas y PSD', what: ['Plantillas: guarda cualquier diseño y úsalo otra vez con otras fotos', 'Exportar en PSD con las capas por separado, para Photoshop y otros programas', 'Cambiar el nombre de los proyectos'] },
  { name: '0.8', title: 'Collage', what: ['Collage: de 1 a 12 fotos, con plantillas para cada número', 'Arrastra los bordes para dar más espacio a una foto, y mantén pulsada una para cambiarla de sitio', 'Separación, esquinas, fondo y formato', 'Divide y une huecos para hacer tus plantillas, y guárdalas', 'Cada foto se edita por separado con todas las herramientas'] },
  { name: '0.7', title: 'Borrador y clonar', what: ['Borrador: pinta encima de lo que sobra y se rellena con lo de alrededor, sin IA', 'Si no te gusta el relleno, prueba otro', 'Clonar: copia una parte de la foto en otro sitio', 'La foto original no se toca: los arreglos se quitan cuando quieras'] },
  { name: '0.6', title: 'Stickers recortados con el dedo', what: ['Stickers: rodea algo con el dedo y se recorta solo por su borde, sin IA', 'Contorno y sombra alrededor del recorte', 'Si lo recortas de la misma foto, queda encima de donde estaba: puedes meter un texto detrás'] },
  { name: '0.5', title: 'Dibujar y censurar', what: ['Dibujar: ocho pinceles y una goma que solo borra lo dibujado', 'Flechas, cuadros, círculos, bocadillos y más formas', 'Censura con mosaico, desenfoque o bloque, a pincel o por zonas'] },
  { name: '0.4', title: 'Texto', what: ['Texto: 40 fuentes y las tuyas, 20 estilos y los que guardes', 'Cada palabra puede tener su fuente, su color y su tamaño', 'Contornos, sombra, volumen, brillo, fondo, curva y relleno con degradado o con una foto', 'Coger colores de la foto', 'Poner el texto detrás de lo que quieras'] },
  { name: '0.3.1', title: 'Cerrar la herramienta abierta', what: ['Toca la herramienta abierta para cerrarla y ver bien la foto', 'Ajustar vuelve a su primer diseño, con más espacio'] },
  { name: '0.3', title: 'Ajustar, filtros y recorte', what: ['Ajustar completo: luz, color con HSL y curva, detalles e iluminación', '60 filtros en cinco grupos, y los tuyos', 'Recortar, girar, enderezar y corregir la perspectiva, sin perder nada', 'La foto guardada lleva la fecha de ese momento', 'Colores más fieles en las fotos del iPhone'] },
  { name: '0.2', title: 'Proyectos, capas y exportar', what: ['Menú y proyectos guardados y cifrados en tu dispositivo', 'Editor con capas, máscaras, mezclas y ajustes básicos', 'Exportar en JPG, PNG y WebP eligiendo tamaño y calidad', 'Las versiones nuevas piden permiso'] },
]
/** What is new for someone who has that version. With several in between, one line for each. */
export function since(sName: string): string[] {
  const iHad = CHANGES.findIndex((oOne) => oOne.name === sName)
  const aNew = iHad < 0 ? CHANGES.slice(0, 1) : CHANGES.slice(0, iHad)
  return aNew.length > 1 ? aNew.map((oOne) => oOne.title) : (aNew[0] ?? CHANGES[0]).what
}
