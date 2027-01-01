# Offrame

Editor de fotos y vídeos con capas: lo que editas se queda fuera de cuadro. Todo ocurre en el dispositivo: no hay cuenta, ni servidor, ni estadísticas de uso.

Ahora mismo contiene la **fase 0**, una página que mide cuánto aguanta un iPhone: una foto de 48 MP, diez capas, un vídeo
4K y un collage de cuatro vídeos. Al terminar da un informe que solo lleva cifras.

## Puesta en marcha

1. **Pages:** *Settings → Pages → Source: GitHub Actions*. Cada cambio en `main` se publica solo.
2. En el iPhone: abre la dirección en Safari y *Añadir a pantalla de inicio*.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173/
npm test           # tests unitarios
npm run build      # comprobación de tipos + build

# Lo que impide publicar una versión que intente conectarse a otro sitio
npx vite preview --port 4175 & python3 scripts/privacy.py

# Recorrido completo en Chrome (Python + Playwright), con una foto y un vídeo cualquiera
npx vite preview --port 4175 &
npx vite --port 4176 &
python3 scripts/e2e.py foto.jpg video.mp4
```

El nombre de la app está en `src/config.ts` y la dirección sale sola del nombre del repositorio.

| Carpeta | Qué hay |
| --- | --- |
| `src/engine` | El motor: capas, ajustes, exportación por piezas y vídeo. No sabe nada de la interfaz |
| `src/lab` | Las cinco pruebas y el informe |
| `src/design` | Colores, medidas y tipografía |
