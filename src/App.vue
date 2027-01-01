<script setup lang="ts">
import { nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { newId } from './project/model'
import { projectName, takePhoto } from './project/photos'
import { Session } from './project/session'
import EditorScreen from './screens/EditorScreen.vue'
import LabScreen from './screens/LabScreen.vue'
import MenuScreen from './screens/MenuScreen.vue'
import PrivacyScreen from './screens/PrivacyScreen.vue'
import ProjectsScreen from './screens/ProjectsScreen.vue'
import { notice, say, sayError } from './ui/notice'

type Screen = 'menu' | 'projects' | 'privacy' | 'lab' | 'editor'
const sScreen = ref<Screen>('menu')
const oSession = shallowRef<Session | null>(null)
const bOpening = ref(false)

/** The light of the menu goes off when a photo is opened, and comes back when it is left. */
function go(sTo: Screen): void {
  const change = async (): Promise<void> => {
    sScreen.value = sTo
    await nextTick()
    scrollTo(0, 0)
  }
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(change)
  else void change()
}
async function open(work: () => Promise<Session>): Promise<void> {
  if (bOpening.value) return
  bOpening.value = true
  try {
    oSession.value = await work()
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
  <MenuScreen v-if="sScreen === 'menu'" :opening="bOpening" @photo="startWith" @open="(sId) => open(() => Session.open(sId))" @go="go" />
  <ProjectsScreen v-else-if="sScreen === 'projects'" @open="(sId) => open(() => Session.open(sId))" @leave="go('menu')" />
  <PrivacyScreen v-else-if="sScreen === 'privacy'" @leave="go('menu')" @lab="go('lab')" />
  <LabScreen v-else-if="sScreen === 'lab'" @leave="go('privacy')" />
  <EditorScreen v-else-if="oSession" :key="oSession.id" class="dark" :session="oSession" @leave="leaveEditor" />
  <Transition name="notice">
    <p v-if="notice.text" class="notice" :class="{ bad: notice.bad, low: sScreen !== 'editor' }" :role="notice.bad ? 'alert' : 'status'">{{ notice.text }}</p>
  </Transition>
</template>

<style scoped>
.notice { position: fixed; z-index: 10; left: 50%; top: calc(env(safe-area-inset-top) + 62px); width: max-content; max-width: calc(100vw - 32px); transform: translateX(-50%); padding: 10px 16px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.9); color: #fff; font-size: var(--t-small); font-weight: 600; pointer-events: none; }
.notice.low { top: auto; bottom: calc(env(safe-area-inset-bottom) + 24px); }
.notice.bad { background: #7d1d17; }
.notice-enter-active, .notice-leave-active { transition: opacity var(--quick); }
.notice-enter-from, .notice-leave-to { opacity: 0; }
</style>
