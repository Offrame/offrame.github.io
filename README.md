# Offrame

Editor de fotos y vídeos con capas que funciona sin conexión y no envía nada a ningún sitio. https://offrame.github.io

## Cómo está hecho

| Carpeta | Qué hay |
| --- | --- |
| `src/engine` | El motor de dibujo (WebGL2), las máscaras y la exportación a tamaño completo |
| `src/project` | Qué es un proyecto, su historial y cómo se guarda cifrado |
| `src/collage` | Cómo se reparte una página entre fotos, las plantillas y el fondo |
| `src/movie` | Los vídeos del collage: leerlos, verlos en movimiento y crear el MP4 |
| `src/film` | El editor de vídeo: la línea de tiempo, las transiciones, la mezcla de sonido y lo que se ve en cada instante |
| `src/editor` | El escenario con los gestos, los paneles y la vista de capas separadas |
| `src/screens` | Menú, proyectos, editor, privacidad y prueba del dispositivo |
| `src/sw.ts` | Lo que permite abrirla sin conexión y que una versión nueva espere permiso |
| `src/changes.ts` | Lo que trae cada versión: es lo que se lee antes de aceptarla |

## Desarrollo

```sh
npm install
npm run models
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
- `scripts/film.py`: el editor de vídeo de principio a fin: lo que se monta con el dedo es lo que sale en el MP4.
- `scripts/follow.py`: seguir algo en un vídeo, dejarlo solo y que la cámara vaya detrás.
- `scripts/ai.py`: las pruebas de inteligencia artificial, sin conexión: entiende, sigue, y lo que se pega en un chat no cuenta nada.
- `scripts/access.py`: nombres, contraste y orden en todas las herramientas, y que ningún panel mueva la foto.

## Inteligencia artificial

Trabaja dentro del dispositivo, en una sala cerrada (`src/box/`, montada por `scripts/room.ts`):

- Es una página sin dirección propia dentro de un `iframe` con `sandbox`. No puede ver la app, ni sus proyectos, ni su propia web, y su política de seguridad no le deja pedir nada a nadie.
- La política de la app lleva la huella SHA-256 del código de la sala. Si cambia una letra, el navegador no lo ejecuta.
- Los modelos salen de la propia web de la app, se comprueba la huella de cada uno (`src/ai/models.ts`) y se le entregan a la sala. De ella solo sale lo que se le ha pedido.
- `scripts/models.ts` reúne los modelos al montar la app. `scripts/trim.ts` les quita lo que nadie usa y deja ver a qué parte del sonido mira Whisper en cada palabra, sin tocar sus números. Y `scripts/edgetam.py` es el que pasó EdgeTAM a ONNX.
