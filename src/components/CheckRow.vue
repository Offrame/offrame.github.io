<script setup lang="ts">
import type { Result } from '../lab/journal'
import { VERDICT_TEXT } from '../lab/verdict'

const { name, result, done, doing } = defineProps<{ name: string; result?: Result; done: number | null; doing: string }>()
</script>

<template>
  <li class="row" :aria-busy="done !== null">
    <div class="head">
      <h3>{{ name }}</h3>
      <span v-if="done !== null" class="state">{{ Math.round(done * 100) }} %</span>
      <span v-else-if="result" class="state" :class="result.verdict">{{ VERDICT_TEXT[result.verdict] }}</span>
      <span v-else class="state waiting">Sin hacer</span>
    </div>
    <p v-if="done !== null">{{ doing }}</p>
    <p v-else-if="result">{{ result.text }}</p>
    <div v-if="done !== null" class="track"><div class="fill" :style="{ transform: `scaleX(${done})` }" /></div>
  </li>
</template>

<style scoped>
.row { position: relative; padding: 14px 0; border-top: 1px solid var(--line); }
.head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s-2); }
h3 { font-size: var(--t-body); font-weight: 650; }
p { margin-top: 2px; font-size: var(--t-small); color: var(--ink-soft); }
.state { flex: none; font-size: var(--t-small); font-weight: 700; font-variant-numeric: tabular-nums; }
.good { color: var(--good); }
.tight { color: var(--tight); }
.bad { color: var(--bad); }
.waiting { font-weight: 400; color: var(--ink-soft); }
.track { height: 4px; margin-top: 10px; background: var(--ground); overflow: hidden; }
.fill { height: 100%; background: var(--accent); transform-origin: left; transition: transform var(--quick) linear; }
</style>
