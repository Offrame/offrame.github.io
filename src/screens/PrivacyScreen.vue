<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { forgetModels } from '../ai/shelf'
import { CHANGES } from '../changes'
import { network } from '../lib/network'
import { acceptVersion, lookForVersion, version } from '../lib/version'
import { copied } from '../project/copied'
import { listProjects } from '../project/session'
import { dropFonts } from '../project/own-fonts'
import { dropEverything, spaceUsed } from '../project/vault'
import Dialog from '../ui/Dialog.vue'
import Icon from '../ui/Icon.vue'
import IconButton from '../ui/IconButton.vue'
import { say, sayError } from '../ui/notice'

const emit = defineEmits<{ leave: []; lab: []; ai: [] }>()
const iProjects = ref(0)
const iSpace = ref(0)
const bSure = ref(false)
const bLooking = ref(false)

async function count(): Promise<void> {
  iProjects.value = (await listProjects().catch(() => [])).length
  iSpace.value = await spaceUsed()
}
onMounted(count)
const sSpace = computed(() => (iSpace.value < 1e9 ? `${Math.max(1, Math.round(iSpace.value / 1e6))} MB` : `${(iSpace.value / 1e9).toFixed(1).replace('.', ',')} GB`))
async function wipe(): Promise<void> {
  try {
    await dropEverything()
    await forgetModels()
    dropFonts()
    copied.value = null
    localStorage.clear()
    await count()
    say('Todo borrado')
  } catch (oError) {
    sayError(oError)
  } finally {
    bSure.value = false
  }
}
async function look(): Promise<void> {
  bLooking.value = true
  if (!(await lookForVersion())) say(navigator.onLine ? 'Tienes la última' : 'Sin conexión no se puede mirar')
  bLooking.value = false
}

/** The licences of the fonts ask to go wherever they go. */
const sLicences = ref('')
async function showLicences(): Promise<void> {
  try {
    sLicences.value = await (await fetch(`${import.meta.env.BASE_URL}fuentes.txt`)).text()
  } catch (oError) {
    sayError(oError)
  }
}

const TERMS = [
  ['Para qué es', 'Esta app es un editor personal de fotos y vídeos. Nació para uso propio y se ofrece gratis, tal como está.'],
  ['Qué hace con tus archivos', 'Los edita dentro de tu dispositivo y nada más. No hay cuenta, no hay servidor y no se recogen datos de uso. Nadie más puede ver lo que editas, tampoco quien hizo la app.'],
  ['De quién es el resultado', 'Tuyo. La app no pide ni obtiene ningún derecho sobre tus fotos, tus vídeos o lo que crees con ellos.'],
  ['Qué te corresponde a ti', 'Tú decides qué editas y qué haces después con ello. Eres responsable de tener permiso para usar las imágenes, la música y las fuentes que añadas, de respetar a las personas que aparecen y de cumplir la ley al compartir el resultado.'],
  ['Sin garantía', 'La app puede fallar o perder un proyecto, así que conserva siempre tus originales. Hasta donde lo permita la ley, quien la hizo no responde de los daños por usarla ni de lo que otras personas creen con ella.'],
  ['La única conexión', 'La app, sus actualizaciones y los modelos de inteligencia artificial se descargan de GitHub Pages, que registra la dirección IP de quien visita la página. GitHub no recibe tus fotos ni tus vídeos.'],
]
const GESTURES = [
  ['Un toque', 'elegir una capa'], ['Dos toques', 'ampliar, y volver a verla entera'], ['Dos toques en un texto', 'escribirlo'], ['Toque en la herramienta abierta', 'cerrarla'], ['Dos dedos', 'ampliar la foto, o girar y cambiar de tamaño la capa'],
  ['Arrastrar un borde de un collage', 'repartir el espacio'], ['Mantener pulsada una foto de un collage', 'cambiarla de sitio'], ['Toque en la línea de la curva', 'añadir un punto; con dos toques se quita'], ['Toque con dos dedos', 'deshacer'], ['Toque con tres dedos', 'rehacer'], ['Dos toques en una regla', 'dejarla a cero'],
]
</script>

<template>
  <main>
    <header><IconButton icon="back" label="Volver al menú" @click="emit('leave')" /><h1>Privacidad y ajustes</h1></header>

    <section class="count" :class="{ leak: network.outside }">
      <Icon :name="network.outside ? 'alert' : 'shield'" :size="34" :weight="1.6" />
      <div>
        <p><b>{{ network.outside }}</b> conexiones a otros sitios</p>
        <p>{{ network.blocked ? `El navegador ha frenado ${network.blocked === 1 ? '1 intento' : `${network.blocked} intentos`} de salir.` : 'El navegador no deja que esta página hable con nadie más. Para comprobarlo, pon el modo avión: todo sigue funcionando.' }}</p>
      </div>
    </section>

    <section>
      <h2>Tus proyectos</h2>
      <p>{{ iProjects === 1 ? '1 proyecto guardado' : `${iProjects} proyectos guardados` }}, {{ sSpace }} en total. Están cifrados con una clave que se crea en este dispositivo y no sale de él.</p>
      <button type="button" class="act bad" @click="bSure = true">Borrar todo</button>
    </section>

    <section>
      <h2>Versión {{ CHANGES[0].name }}</h2>
      <p v-if="version.offer">Está lista la {{ version.offer.name }}. No entra hasta que la aceptes.</p>
      <p v-else>Las versiones nuevas no entran hasta que las aceptas.</p>
      <button v-if="version.offer" type="button" class="act" :disabled="version.busy" @click="acceptVersion">{{ version.busy ? 'Actualizando…' : `Actualizar a la ${version.offer.name}` }}</button>
      <button v-else type="button" class="act" :disabled="bLooking" @click="look">{{ bLooking ? 'Mirando…' : 'Buscar una versión nueva' }}</button>
      <h3>Qué ha traído cada una</h3>
      <details v-for="oOne in CHANGES" :key="oOne.name"><summary><b>{{ oOne.name }}</b> {{ oOne.title }}</summary><ul><li v-for="sWhat in oOne.what" :key="sWhat">{{ sWhat }}</li></ul></details>
    </section>

    <section>
      <h2>Gestos en el editor</h2>
      <dl><template v-for="[sHow, sWhat] in GESTURES" :key="sHow"><dt>{{ sHow }}</dt><dd>{{ sWhat }}</dd></template></dl>
    </section>

    <section>
      <h2>Condiciones</h2>
      <ol><li v-for="[sTitle, sText] in TERMS" :key="sTitle"><b>{{ sTitle }}.</b> {{ sText }}</li></ol>
    </section>

    <section>
      <h2>Fuentes</h2>
      <p>Las que lleva la app son libres: puedes usarlas en lo que quieras. De las que añadas tú, mira su licencia. Aquí están también la del lector de fotos HEIC y las de la inteligencia artificial.</p>
      <button type="button" class="act" @click="showLicences">Ver las licencias</button>
    </section>

    <section>
      <h2>Prueba la inteligencia artificial</h2>
      <p>Subtítulos, recortes que siguen el movimiento y más resolución, para decidir si entran en el editor de vídeo. Trabaja dentro del dispositivo, en un sitio sin salida a internet.</p>
      <button type="button" class="act" @click="emit('ai')">Abrir las pruebas</button>
    </section>

    <section>
      <h2>¿Cuánto aguanta este dispositivo?</h2>
      <p>Mide la velocidad con una foto y un vídeo tuyos.</p>
      <button type="button" class="act" @click="emit('lab')">Abrir la prueba</button>
    </section>

    <Dialog v-if="sLicences" title="Licencias" @close="sLicences = ''"><pre>{{ sLicences }}</pre></Dialog>
    <Dialog v-if="bSure" title="Borrar todo" @close="bSure = false">
      <p>Se borran {{ iProjects === 1 ? 'el proyecto' : `los ${iProjects} proyectos` }}, las fotos que guardan, tus plantillas, filtros, estilos y fuentes, la clave que lo cifra todo, los modelos de inteligencia artificial y los resultados de las pruebas. No se puede recuperar. Las fotos de tu galería no se tocan.</p>
      <button type="button" class="act bad" @click="wipe">Borrar todo para siempre</button>
      <button type="button" class="act" @click="bSure = false">Cancelar</button>
    </Dialog>
  </main>
</template>

<style scoped>
main { max-width: 640px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 4px) var(--edge) calc(env(safe-area-inset-bottom) + 40px); }
header { display: flex; align-items: center; gap: 4px; min-height: 48px; margin-left: -12px; }
h1 { font-size: 1.5rem; font-weight: 750; font-stretch: 112%; letter-spacing: -0.02em; }
section { display: grid; gap: 10px; margin-top: 32px; }
h2 { font-size: 1.25rem; font-weight: 700; font-stretch: 108%; }
p, li, dd { color: var(--ink-soft); }
li { margin-top: 10px; }
li b { color: var(--ink); font-weight: 650; }
.count { grid-template-columns: auto 1fr; gap: 16px; align-items: start; margin-top: 12px; padding: 18px 16px; border-radius: var(--r-panel); background: var(--paper); }
.count p:first-child { color: var(--ink); font-size: var(--t-lead); font-weight: 650; }
.count b { font-size: 2rem; font-weight: 750; line-height: 1; font-variant-numeric: tabular-nums; }
.count p + p { margin-top: 6px; font-size: var(--t-small); }
.leak { color: var(--bad); }
dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; }
dt { font-weight: 600; }
dd { margin: 0; }
.act { justify-self: start; min-height: 48px; padding: 0 18px; border-radius: var(--r-control); background: var(--paper); font-weight: 650; }
pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: 0.8125rem; line-height: 1.45; color: var(--ink-soft); }
dialog .act { justify-self: stretch; background: var(--ground); }
h3 { margin-top: 6px; font-size: var(--t-body); font-weight: 650; }
summary { display: flex; align-items: center; gap: 10px; min-height: 44px; border-top: 1px solid var(--well); cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary b { min-width: 42px; font-variant-numeric: tabular-nums; }
summary::after { content: '+'; margin-left: auto; font-size: 1.25rem; color: var(--ink-soft); }
[open] summary::after { content: '−'; }
details { margin-top: -10px; }
h3 + details { margin-top: 0; }
details ul { padding: 0 0 12px 44px; }
details li { margin-top: 4px; font-size: var(--t-small); }
.act.bad { color: var(--bad); }
.act:disabled { opacity: 0.6; }
</style>
