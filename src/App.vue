<script setup lang="ts">
import { defineAsyncComponent, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { tryWide } from './engine/colour'
import { WHOLE } from './engine/recipe'
import { Renderer } from './engine/renderer'
import { SILENT } from './engine/tone'
import { newCollage } from './collage/collage'
import { newFilm } from './film/strip'
import { readyFilm } from './film/tools'
import { MOST_CELLS } from './collage/grid'
import { bringAll } from './project/bring'
import { newId } from './project/model'
import { loadFonts } from './project/own-fonts'
import { collageName, filmName, projectName, takePhoto } from './project/photos'
import { Session, type Card } from './project/session'
import { useTemplate } from './project/templates'
import EditorScreen from './screens/EditorScreen.vue'
import LabScreen from './screens/LabScreen.vue'
import MenuScreen from './screens/MenuScreen.vue'
import PrivacyScreen from './screens/PrivacyScreen.vue'
import ProjectsScreen from './screens/ProjectsScreen.vue'
import TemplatesScreen from './screens/TemplatesScreen.vue'
import { calm } from './ui/calm'
import { notice, say, sayError, waited } from './ui/notice'

/** It brings the tests and the rooms of the artificial intelligence, which are not needed for anything else. */
const AiScreen = defineAsyncComponent(() => import('./screens/AiScreen.vue'))

type Screen = 'menu' | 'projects' | 'templates' | 'privacy' | 'lab' | 'ai' | 'editor'
const sScreen = ref<Screen>('menu')
const oSession = shallowRef<Session | null>(null)
/** Asked before the first photo is opened: whether the colours of a phone come through whole. */
const askColours = (): Promise<boolean> =>
  tryWide((oPicture) => {
    const oRenderer = new Renderer(new OffscreenCanvas(oPicture.width, oPicture.height), true)
    oRenderer.draw([{ texture: oRenderer.upload(oPicture), look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT } }])
    return oRenderer.canvas as OffscreenCanvas
  })
const bOpening = ref(false)

/** The light of the menu goes off when a photo is opened, and comes back when it is left. */
function go(sTo: Screen): void {
  const change = async (): Promise<void> => {
    sScreen.value = sTo
    await nextTick()
    scrollTo(0, 0)
  }
  if (document.startViewTransition && !calm()) document.startViewTransition(change)
  else void change()
}
async function open(work: () => Promise<Session>): Promise<void> {
  if (bOpening.value) return
  bOpening.value = true
  try {
    await Promise.all([askColours(), loadFonts().catch(sayError)])
    const oNew = await work()
    if (oNew.whole.value.film) await readyFilm()
    oSession.value = oNew
    go('editor')
  } catch (oError) {
    sayError(oError)
  } finally {
    bOpening.value = false
  }
}
const startWith = (oFile: File): Promise<void> =>
  open(async () => {
    const sId = newId()
    const oPicture = await takePhoto(oFile, newId(), sId)
    oPicture.kept.catch(() => say('No se ha podido guardar la foto. ¿Queda sitio en el dispositivo?', true))
    return Session.start(sId, projectName(oFile.name), oPicture)
  })
const startCollage = (aFiles: File[]): Promise<void> =>
  open(async () => {
    const sId = newId()
    const aPhotos = await bringAll(aFiles.slice(0, MOST_CELLS), sId)
    if (aFiles.length > MOST_CELLS) say(`Caben ${MOST_CELLS}: se han cogido los primeros`)
    return Session.startWith(sId, collageName(), newCollage(aPhotos), 'Hacer el collage')
  })
const startFilm = (aFiles: File[]): Promise<void> =>
  open(async () => {
    const sId = newId()
    return Session.startWith(sId, filmName(), newFilm(await bringAll(aFiles, sId, true)), 'Empezar el vídeo')
  })
const startFrom = (oCard: Card, aFiles: File[]): Promise<void> =>
  open(async () => {
    const sId = newId()
    const aPhotos = await bringAll(aFiles.slice(0, oCard.slots === 1 ? 1 : MOST_CELLS), sId)
    return useTemplate(oCard, sId, aFiles.length === 1 && oCard.slots === 1 ? projectName(aFiles[0].name) : oCard.name, aPhotos)
  })
function leaveEditor(): void {
  go('menu')
  oSession.value = null
}

// The bar of the phone takes the colour of what is under it
watch(sScreen, (sNow) => document.querySelector('meta[name=theme-color]')?.setAttribute('content', sNow === 'editor' ? '#1e1e1e' : '#e6e6e6'))
onMounted(() => {
  // A photo dropped outside its place would otherwise be opened by the browser instead of the app
  addEventListener('dragover', (oEvent) => oEvent.preventDefault())
  addEventListener('drop', (oEvent) => oEvent.preventDefault())
})
</script>

<template>
  <MenuScreen v-if="sScreen === 'menu'" :opening="bOpening" @photo="startWith" @collage="startCollage" @film="startFilm" @open="(sId) => open(() => Session.open(sId))" @go="go" />
  <ProjectsScreen v-else-if="sScreen === 'projects'" @open="(sId) => open(() => Session.open(sId))" @leave="go('menu')" />
  <TemplatesScreen v-else-if="sScreen === 'templates'" :opening="bOpening" @use="startFrom" @leave="go('menu')" />
  <PrivacyScreen v-else-if="sScreen === 'privacy'" @leave="go('menu')" @lab="go('lab')" @ai="go('ai')" />
  <LabScreen v-else-if="sScreen === 'lab'" @leave="go('privacy')" />
  <AiScreen v-else-if="sScreen === 'ai'" @leave="go('privacy')" />
  <EditorScreen v-else-if="oSession" :key="oSession.id" class="dark" :session="oSession" @leave="leaveEditor" />
  <Transition name="notice">
    <p v-if="notice.text || waited" class="notice" :class="{ bad: notice.text && notice.bad, low: sScreen !== 'editor' }" :role="notice.text && notice.bad ? 'alert' : 'status'">{{ notice.text || waited }}</p>
  </Transition>
</template>

<style scoped>
.notice { position: fixed; z-index: 10; left: 50%; top: calc(env(safe-area-inset-top) + 62px); width: max-content; max-width: calc(100vw - 32px); transform: translateX(-50%); padding: 10px 16px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.9); color: #fff; font-size: var(--t-small); font-weight: 600; pointer-events: none; }
.notice.low { top: auto; bottom: calc(env(safe-area-inset-bottom) + 24px); }
.notice.bad { background: #7d1d17; }
/* Over the photo, and not over the panel that is beside it */
@media (min-width: 1000px) { .notice:not(.low) { left: calc(50% - 136px); max-width: min(620px, calc(100vw - 480px)); } }
.notice-enter-active, .notice-leave-active { transition: opacity var(--quick); }
.notice-enter-from, .notice-leave-to { opacity: 0; }
</style>
