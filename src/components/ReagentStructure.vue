<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import AppModal from './AppModal.vue';
import { loadStructureSvg, peekStructureSvg } from '../lib/structureview.js';

/** 试剂库表格里的结构缩略图：点了看大图；没有 SMILES 就显示 —。 */
const props = defineProps({
  smiles: { type: String, default: '' },
  name: { type: String, default: '' },
});

const svg = ref('');
const loading = ref(false);
const open = ref(false);
let seq = 0;

const dataUri = (s) => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(String(s || ''))))}`;
const uri = computed(() => (svg.value ? dataUri(svg.value) : ''));

async function ensure() {
  const key = String(props.smiles || '').trim();
  const mine = ++seq;
  if (!key) { svg.value = ''; loading.value = false; return; }
  const hit = peekStructureSvg(key);
  if (hit !== null) { svg.value = hit; loading.value = false; return; }
  loading.value = true;
  const got = await loadStructureSvg(key);
  if (mine !== seq) return;
  svg.value = got;
  loading.value = false;
}

watch(() => props.smiles, ensure);
onMounted(ensure);
</script>

<template>
  <button
    type="button"
    class="rl-struct"
    :disabled="!svg"
    :title="svg ? `看「${name || '结构'}」的大图` : loading ? '画结构中…' : '没有结构式（查不到或没核对过）'"
    @click.stop="open = true"
  >
    <img v-if="svg" :src="uri" alt="" loading="lazy" />
    <span v-else class="rl-struct-none">{{ loading ? '…' : '—' }}</span>
  </button>

  <AppModal
    v-if="open"
    :model-value="open"
    :title="name || '结构式'"
    :show-confirm="false"
    cancel-text="关闭"
    width="600px"
    @close="open = false"
  >
    <div class="rl-struct-big"><img :src="uri" alt="" /></div>
  </AppModal>
</template>
