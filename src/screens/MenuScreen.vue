<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import alba from '../assets/menu/alba.webp'
import front from '../assets/menu/cumbre-fg.webp'
import peak from '../assets/menu/cumbre.webp'
import moon from '../assets/menu/luna.webp'
import mist from '../assets/menu/niebla.webp'
import snow from '../assets/menu/nieve.webp'
import night from '../assets/menu/noche.webp'
import { APP_NAME } from '../config'
import { network } from '../lib/network'
import { acceptVersion, version } from '../lib/version'
import { listProjects, type Card } from '../project/session'
import { listTemplates } from '../project/templates'
import Icon from '../ui/Icon.vue'
import { isClipFile } from '../project/clips'
import { isPhotoFile, MEDIA_TYPES, PHOTO_TYPES } from '../ui/picking'

const { opening } = defineProps<{ opening: boolean }>()
const emit = defineEmits<{ photo: [File]; collage: [File[]]; film: [File[]]; open: [string]; go: ['projects' | 'templates' | 'privacy'] }>()

const LATER = 'Subtítulos, recortar con un toque y seguir a alguien, dentro del móvil y sin conexión. Se están probando en Privacidad y ajustes.'
const bHint = ref(false)
const aProjects = shallowRef<Card[]>([])
const aTemplates = shallowRef<Card[]>([])
const bLate = ref(false)

onMounted(async () => {
  aProjects.value = await listProjects().catch(() => [])
  aTemplates.value = await listTemplates().catch(() => [])
})
function choose(oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  const oFile = oInput.files?.[0]
  if (oFile) emit('photo', oFile)
  oInput.value = ''
}
/** What is being made, to say so in its own place. */
const sMaking = ref<'photo' | 'collage' | 'film'>('photo')
function collect(sWhat: 'collage' | 'film', aFiles: File[]): void {
  sMaking.value = sWhat
  if (sWhat === 'film') emit('film', aFiles)
  else emit('collage', aFiles)
}
function chooseMany(sWhat: 'collage' | 'film', oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  const aFiles = [...(oInput.files ?? [])]
  if (aFiles.length) collect(sWhat, aFiles)
  oInput.value = ''
}
function drop(oEvent: DragEvent): void {
  const aFiles = [...(oEvent.dataTransfer?.files ?? [])].filter((oFile) => isPhotoFile(oFile) || isClipFile(oFile))
  // One video on its own is for editing it, and several things at once, for seeing them together
  if (aFiles.length === 1 && isClipFile(aFiles[0])) collect('film', aFiles)
  else if (aFiles.length > 1) collect('collage', aFiles)
  else if (aFiles.length) emit('photo', aFiles[0])
}
</script>

<template>
  <main @drop.prevent="drop">
    <header>
      <h1>{{ APP_NAME }}</h1>
      <button type="button" class="net" :class="{ leak: network.outside }" :aria-label="`${network.outside === 1 ? '1 conexión' : `${network.outside} conexiones`} a otros sitios. Privacidad y ajustes`" @click="emit('go', 'privacy')">
        <Icon :name="network.outside ? 'alert' : 'shield'" :size="20" />{{ network.outside === 1 ? '1 conexión' : `${network.outside} conexiones` }}
      </button>
    </header>

    <section v-if="version.offer && !bLate" class="offer" aria-label="Versión nueva">
      <h2>Hay una versión nueva: {{ version.offer.name }}</h2>
      <ul><li v-for="sWhat in version.offer.what" :key="sWhat">{{ sWhat }}</li></ul>
      <div><button type="button" class="yes" :disabled="version.busy" @click="acceptVersion">{{ version.busy ? 'Actualizando…' : 'Actualizar' }}</button><button type="button" @click="bLate = true">Ahora no</button></div>
    </section>

    <div class="wide">
      <label class="photo" :class="{ busy: opening && sMaking === 'photo' }">
        <input class="only-read" type="file" :accept="PHOTO_TYPES" aria-label="Foto: abrir una foto" :disabled="opening" @click="sMaking = 'photo'" @change="choose" />
        <span class="pile" aria-hidden="true">
          <img :src="peak" alt="" /><img :src="front" alt="" /><span><img :src="moon" alt="" /></span><span class="word">Cumbre</span>
        </span>
        <span class="say"><b>Foto</b><span>{{ opening && sMaking === 'photo' ? 'Abriendo la foto…' : 'Ajustes, filtros, texto, dibujo, borrador, stickers y capas' }}</span></span>
      </label>

      <label class="collage">
        <input class="only-read" type="file" :accept="MEDIA_TYPES" multiple aria-label="Collage: elegir fotos y vídeos" :disabled="opening" @change="chooseMany('collage', $event)" />
        <span class="say"><b>Collage</b><span>{{ opening && sMaking === 'collage' ? 'Abriendo lo que has elegido…' : 'De 1 a 12 fotos o vídeos en una página' }}</span></span>
        <span class="frames" aria-hidden="true">
          <img :src="mist" alt="" /><img :src="alba" alt="" /><img :src="night" alt="" /><img :src="snow" alt="" />
        </span>
      </label>

      <label class="collage film">
        <input class="only-read" type="file" :accept="MEDIA_TYPES" multiple aria-label="Vídeo: elegir vídeos y fotos" :disabled="opening" @change="chooseMany('film', $event)" />
        <span class="say"><b>Vídeo</b><span>{{ opening && sMaking === 'film' ? 'Abriendo lo que has elegido…' : 'Corta, une y pon sonido, texto y filtros' }}</span></span>
        <span class="reel" aria-hidden="true"><img :src="peak" alt="" /><img :src="snow" alt="" /><img :src="alba" alt="" /><i /></span>
      </label>

      <div class="pair">
        <button type="button" @click="emit('go', 'projects')">
          <img v-if="aProjects[0]?.thumb" :src="aProjects[0].thumb" alt="" /><Icon v-else name="layers" :size="26" />
          <span>Proyectos<small v-if="aProjects.length">{{ aProjects.length === 1 ? '1 guardado' : `${aProjects.length} guardados` }}</small></span>
        </button>
        <button type="button" @click="emit('go', 'templates')">
          <img v-if="aTemplates[0]?.thumb" :src="aTemplates[0].thumb" alt="" /><Icon v-else name="grid" :size="26" />
          <span>Plantillas<small v-if="aTemplates.length">{{ aTemplates.length === 1 ? '1 guardada' : `${aTemplates.length} guardadas` }}</small></span>
        </button>
      </div>
    </div>

    <section class="later" aria-label="Más adelante">
      <button type="button" class="shut" :aria-expanded="bHint" @click="bHint = !bHint"><Icon name="locked" :size="18" :weight="2.2" /><span>Herramientas con IA</span></button>
      <p v-if="bHint">{{ LATER }}</p>
    </section>

    <footer>Tus fotos y vídeos se quedan en tu dispositivo. Lo que hagas con ellas es cosa tuya. <button type="button" @click="emit('go', 'privacy')">Leer condiciones</button></footer>
  </main>
</template>

<style scoped>
main { display: flex; flex-direction: column; gap: 12px; max-width: 560px; min-height: 100dvh; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 4px) var(--edge) calc(env(safe-area-inset-bottom) + 16px); }
header { display: flex; align-items: center; justify-content: space-between; min-height: 48px; }
h1 { font-size: 1.375rem; font-weight: 700; font-stretch: 112%; letter-spacing: -0.01em; }
.net { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 4px 0 12px; font-size: var(--t-small); font-weight: 500; font-variant-numeric: tabular-nums; }
.leak { color: var(--bad); font-weight: 700; }
.offer { padding: 14px 16px; border-radius: var(--r-panel); background: var(--ink); color: #fff; }
.offer h2 { font-size: var(--t-body); font-weight: 700; }
.offer li { margin-top: 4px; padding-left: 14px; font-size: var(--t-small); color: #dcdcdc; text-indent: -14px; }
.offer li::before { content: '+'; display: inline-block; width: 14px; text-indent: 0; }
.offer div { display: flex; gap: 8px; margin-top: 10px; }
.offer button { min-height: 44px; padding: 0 16px; border-radius: var(--r-control); font-weight: 650; }
.yes { background: var(--accent); color: var(--accent-ink); }
.wide { display: grid; gap: 12px; }

.photo { position: relative; display: block; height: 262px; border-radius: var(--r-panel); background: #1c1c1c; color: #fff; overflow: hidden; cursor: pointer; }
.photo:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 3px; }
.photo .say { position: absolute; left: 18px; bottom: 16px; display: grid; gap: 8px; }
.photo b { font-size: 2.5rem; font-weight: 750; font-stretch: 115%; letter-spacing: -0.03em; line-height: 1; }
.photo .say span { width: 128px; font-size: var(--t-small); line-height: 1.3; color: #d6d6d6; }
.pile { position: absolute; left: 47%; top: 60px; width: 156px; height: 208px; transform-style: preserve-3d; transform: rotateX(56deg) rotateZ(-36deg); }
.pile > * { position: absolute; inset: 0; width: 156px; height: 208px; transition: transform var(--slow) var(--ease); }
.pile > :nth-child(1) { transform: translateZ(-46px); }
.pile > :nth-child(2) { transform: translateZ(14px); outline: 1px solid rgb(255 255 255 / 0.4); }
.pile > :nth-child(3) { transform: translateZ(66px); outline: 1px solid rgb(255 255 255 / 0.4); }
.pile > :nth-child(4) { transform: translateZ(118px); outline: 1px solid rgb(255 255 255 / 0.4); }
.pile > :nth-child(3) img { position: absolute; left: 16px; top: 18px; width: 50px; height: 50px; }
.word { display: grid; place-items: center; font-size: 38px; font-weight: 800; letter-spacing: -0.03em; }
/* Opening a photo brings the layers together */
.busy .pile > * { transform: translateZ(0); }

.collage { position: relative; display: flex; height: 132px; border-radius: var(--r-panel); background: var(--paper); overflow: hidden; text-align: left; cursor: pointer; }
.collage:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 3px; }
.collage .say { flex: 1; align-self: flex-end; display: grid; gap: 8px; padding: 0 12px 16px 18px; }
.collage b { font-size: 1.75rem; font-weight: 750; font-stretch: 112%; letter-spacing: -0.02em; line-height: 1; }
.collage .say span { font-size: var(--t-small); line-height: 1.3; color: var(--ink-soft); }
.frames { display: grid; grid-template: 42px 27px minmax(0, 1fr) / 118px 75px; gap: 5px; flex: none; width: 214px; height: 132px; padding: 8px; }
.film { align-items: center; }
.reel { position: relative; display: flex; gap: 2px; flex: none; width: 206px; height: 74px; margin-right: 8px; overflow: hidden; border-radius: var(--r-control); }
.reel img { flex: none; height: 100%; object-fit: cover; }
.reel img:nth-child(1) { width: 74px; }
.reel img:nth-child(2) { width: 84px; }
.reel img:nth-child(3) { width: 60px; }
.reel i { position: absolute; left: 50%; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; background: var(--accent); box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35); }
.frames img { width: 100%; height: 100%; min-height: 0; object-fit: cover; }
.frames img:nth-child(1) { grid-area: 1 / 1 / 3 / 2; }
.frames img:nth-child(2) { grid-area: 1 / 2; }
.frames img:nth-child(3) { grid-area: 3 / 1; }
.frames img:nth-child(4) { grid-area: 2 / 2 / 4 / 3; }

.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.pair button { display: flex; align-items: center; gap: 12px; min-height: 68px; padding: 8px 16px; border-radius: var(--r-panel); background: var(--paper); font-weight: 650; line-height: 1.2; text-align: left; }
.pair img { flex: none; width: 40px; height: 48px; margin-left: -6px; object-fit: cover; }
small { display: block; margin-top: 2px; font-size: 0.8125rem; font-weight: 400; color: var(--ink-soft); }
.later { display: grid; gap: 8px; }
.shut { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 16px; border-radius: var(--r-panel); background: var(--well); font-size: 0.9375rem; font-weight: 650; text-align: left; }
.later p { font-size: var(--t-small); color: #3d3d3d; }
footer { margin-top: auto; font-size: 0.8125rem; color: var(--ink-soft); }
footer button { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
@media (hover: hover) {
  .photo:hover .pile > :nth-child(1) { transform: translateZ(-60px); }
  .photo:hover .pile > :nth-child(3) { transform: translateZ(80px); }
  .photo:hover .pile > :nth-child(4) { transform: translateZ(146px); }
}
@media (min-width: 1000px) {
  main { max-width: 1080px; padding-top: 24px; }
  .wide { grid-template-columns: 1.25fr 1fr; grid-template-rows: 1fr auto; }
  .wide { grid-template-rows: 1fr 1fr auto; }
  .photo { grid-row: 1 / 4; height: 470px; }
  .pile { left: 50%; top: 110px; zoom: 1.3; }
  .photo b { font-size: 3.5rem; }
  .collage { height: auto; }
  .frames { align-self: center; zoom: 1.2; }
  .reel { zoom: 1.2; }
  .later { max-width: 620px; }
}
</style>
