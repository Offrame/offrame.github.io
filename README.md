# Offrame

Editor de fotos con capas que funciona sin conexión y no envía nada a ningún sitio. https://offrame.github.io

## Cómo está hecho

| Carpeta | Qué hay |
| --- | --- |
| `src/engine` | El motor de dibujo (WebGL2), las máscaras y la exportación a tamaño completo |
| `src/project` | Qué es un proyecto, su historial y cómo se guarda cifrado |
| `src/collage` | Cómo se reparte una página entre fotos, las plantillas y el fondo |
| `src/movie` | Los vídeos del collage: leerlos, verlos en movimiento y crear el MP4 |
| `src/editor` | El escenario con los gestos, los paneles y la vista de capas separadas |
| `src/screens` | Menú, proyectos, editor, privacidad y prueba del dispositivo |
| `src/sw.ts` | Lo que permite abrirla sin conexión y que una versión nueva espere permiso |
| `src/changes.ts` | Lo que trae cada versión: es lo que se lee antes de aceptarla |

## Desarrollo

```sh
npm install
npm run dev
npm test
```

## Antes de publicar

GitHub Actions no publica si falla alguna de estas pruebas:

- `scripts/privacy.py`: nada sale, lo guardado no se puede leer y las fotos salen sin lugar ni modelo de móvil.
- `scripts/versions.py`: una versión nueva no entra sin permiso.
- `scripts/engine.py`: las mezclas, los giros y las máscaras coinciden con lo que dibuja el navegador.
- `scripts/journey.py foto.jpg`: el recorrido completo de una persona con una foto.
- `scripts/collage.py`: y el de una persona con un collage.
- `scripts/movie.py`: y con vídeos dentro: lo que se ve, lo que se oye y lo que sale.
- `scripts/access.py`: nombres, contraste y orden en todas las herramientas, y que ningún panel mueva la foto.
