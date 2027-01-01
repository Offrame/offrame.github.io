<script setup lang="ts">
/* What needs an answer before going on. The element of the browser itself holds the focus and closes with Esc. */
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import IconButton from './IconButton.vue'

/** With `busy`, a touch outside by mistake does not throw away what is being done. */
const { title, busy = false } = defineProps<{ title: string; busy?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const oDialog = useTemplateRef('dialog')
onMounted(() => oDialog.value?.showModal())
onBeforeUnmount(() => oDialog.value?.close())
</script>

<template>
  <dialog ref="dialog" :aria-label="title" @cancel.prevent="busy || emit('close')" @click.self="busy || emit('close')">
    <div class="body">
      <header>
        <h2>{{ title }}</h2>
        <IconButton icon="close" label="Cerrar" @click="emit('close')" />
      </header>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
dialog { width: 100%; max-width: 560px; max-height: 92dvh; margin: auto auto 0; padding: 0; border: 0; border-radius: var(--r-panel) var(--r-panel) 0 0; background: var(--paper); color: var(--ink); overscroll-behavior: contain; }
dialog[open] { animation: rise var(--slow) var(--ease); }
dialog::backdrop { background: rgb(0 0 0 / 0.55); }
.body { display: flex; flex-direction: column; gap: 10px; padding: 12px var(--edge) calc(env(safe-area-inset-bottom) + 20px); }
header { display: flex; align-items: center; justify-content: space-between; margin-right: -10px; }
h2 { font-size: 1.5rem; font-weight: 750; font-stretch: 110%; letter-spacing: -0.01em; }
@keyframes rise { from { transform: translateY(40%); opacity: 0; } }
@media (min-width: 1000px) { dialog { margin: auto; max-width: 480px; border-radius: var(--r-panel); } }
</style>
