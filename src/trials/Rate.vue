<script setup lang="ts">
/* How good it is cannot be measured: it is asked. */
import { judge, MARKS, type Trial } from '../lab/trials'

const { trial, what, ask } = defineProps<{ trial: Trial; what: string; ask: string }>()
const WORDS = { bien: 'Bien', regular: 'Regular', mal: 'Mal' }
</script>

<template>
  <div class="rate" role="radiogroup" :aria-label="ask">
    <span>{{ ask }}</span>
    <button v-for="sMark in MARKS" :key="sMark" type="button" role="radio" :aria-checked="trial.marks?.[what] === sMark" @click="judge(trial, what, sMark)">{{ WORDS[sMark] }}</button>
  </div>
</template>

<style scoped>
.rate { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
span { flex: 1 1 100%; font-weight: 600; }
button { min-height: 44px; padding: 0 14px; border-radius: var(--r-control); background: var(--ground); font-weight: 600; }
button[aria-checked='true'] { background: var(--ink); color: var(--paper); }
</style>
