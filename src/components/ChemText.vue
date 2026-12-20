<script setup>
import { computed } from 'vue';
import { splitScript } from '../lib/scheme.js';

/**
 * 化学式显示：字母 / 右括号后的数字 → 下标，+/- → 上标（跟反应式箭头上的字同一套 splitScript 规则）。
 * 只改显示；绑定值 / 数据库 / 导出的文字一律原样。
 * 原生 input 不能混排上下标，编辑时仍是原字符。
 */
const props = defineProps({ text: { type: [String, Number], default: '' } });
const parts = computed(() => splitScript(String(props.text ?? '')));
</script>

<template>
  <template v-for="(p, i) in parts" :key="i">
    <sub v-if="p.kind === 'sub'">{{ p.t }}</sub>
    <sup v-else-if="p.kind === 'sup'">{{ p.t }}</sup>
    <span v-else>{{ p.t }}</span>
  </template>
</template>
