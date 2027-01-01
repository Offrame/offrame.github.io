<script setup lang="ts">
import { ICONS, type IconName } from './icons'

const { name, size = 22, weight = 1.9 } = defineProps<{ name: IconName; size?: number; weight?: number }>()
</script>

<template>
  <svg aria-hidden="true" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="weight" stroke-linecap="round" stroke-linejoin="round"><path :d="ICONS[name]" /></svg>
</template>

<style scoped>
svg { flex: none; display: block; }
</style>
