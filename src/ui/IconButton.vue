<script setup lang="ts">
import Icon from './Icon.vue'
import type { IconName } from './icons'

const { icon, label, size = 22, on = undefined, disabled = false } = defineProps<{ icon: IconName; label: string; size?: number; on?: boolean; disabled?: boolean }>()
</script>

<template>
  <button type="button" class="icon" :aria-label="label" :aria-pressed="on" :title="label" :disabled="disabled"><Icon :name="icon" :size="size" /></button>
</template>

<style scoped>
.icon { display: flex; align-items: center; justify-content: center; flex: none; width: 44px; height: 44px; border-radius: var(--r-control); transition: opacity var(--quick); }
.icon:disabled { opacity: 0.35; }
.icon:active:not(:disabled) { background: var(--well); }
</style>
