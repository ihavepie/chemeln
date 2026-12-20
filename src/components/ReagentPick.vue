<script setup>
/**
 * 从试剂库选一个 —— 给「变量」那一行用。
 * 投料表里那份是「插一行」，这里只是回传挑中的条目，由调用方决定写进哪个变量槽
 * （以及当量默认值），所以不带任何行级状态。
 */
import { computed, ref, watch } from 'vue';
import AppModal from './AppModal.vue';
import { api } from '../api.js';
import { store } from '../store.js';
import { variantText } from '../lib/reagent.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '从试剂库选一个' },
});
const emit = defineEmits(['close', 'pick']);

const items = ref([]);
const q = ref('');
const loading = ref(false);

watch(() => props.open, async (v) => {
  if (!v) return;
  q.value = '';
  loading.value = true;
  try { items.value = await api.reagents(store.project); }
  catch { items.value = []; }
  finally { loading.value = false; }
});

const shown = computed(() => {
  const k = q.value.trim().toLowerCase();
  return items.value.filter((it) => !k
    || String(it.name || '').toLowerCase().includes(k)
    || String(it.role || '').includes(k));
});

function pick(it, v) {
  emit('pick', { item: it, variant: v || null });
  emit('close');
}
</script>

<template>
  <AppModal v-if="open" :model-value="open" :title="title" :show-footer="false" width="520px" @close="emit('close')">
    <input v-model="q" class="lib-search" placeholder="搜试剂名 / 组分…" spellcheck="false" />
    <div v-if="loading" class="lib-empty">读取中…</div>
    <div v-else-if="!shown.length" class="lib-empty">试剂库里没有匹配的条目。</div>
    <div v-else class="lib-list">
      <button v-for="it in shown" :key="it.name" type="button" class="lib-row" @click="pick(it)">
        <span class="lib-name">
          {{ it.name }}
          <span v-if="it.variants && it.variants.length" class="lib-vars">
            <span
              v-for="v in it.variants"
              :key="v.vkey || v.eq + '|' + v.role"
              class="lib-var"
              :class="{ 'is-on': it.defaultEq === v.eq, 'is-none': !v.eq }"
              role="button"
              tabindex="0"
              @click.stop="pick(it, v)"
              @keydown.enter.stop="pick(it, v)"
            >
              {{ variantText(v) }}<em v-if="v.n > 1">×{{ v.n }}</em>
            </span>
          </span>
        </span>
        <span class="lib-role">{{ it.role || '试剂' }}</span>
        <span class="lib-meta mono">
          <template v-if="it.conc">= {{ Number(it.conc).toFixed(2) }} M</template>
          <template v-else-if="it.mw != null">{{ Number(it.mw).toFixed(2) }}<template v-if="it.per_mmol_g"> · 1 mmol {{ it.per_mmol_g }} g</template><template v-if="it.per_mmol_ul"> / {{ it.per_mmol_ul }} µL</template></template>
        </span>
      </button>
    </div>
  </AppModal>
</template>
