<script setup>
/**
 * 「核对」小浮层 —— 变量行里那颗「核对」复用投料表同一张卡（`.check-menu`）。
 * 看这个名字在试剂库里记的 MW / 密度 / 固液，能当场改（写回试剂库，下次同名直接带出）。
 */
import { computed, ref } from 'vue';
import { api } from '../api.js';
import { loadBoot, reagentDict } from '../store.js';
import { saneDensity } from '../lib/reagent.js';
import { toast } from '../lib/feedback.js';

const props = defineProps({
  name: { type: String, default: '' },
  up: { type: Boolean, default: false },
});
const emit = defineEmits(['close']);

const lib = computed(() => {
  const v = props.name.trim().toLowerCase();
  if (!v) return null;
  return reagentDict().find((x) => String(x.name || '').trim().toLowerCase() === v) || null;
});
const mw = computed(() => (lib.value && lib.value.mw != null ? Number(lib.value.mw) : null));
const density = computed(() => (lib.value && lib.value.density != null ? lib.value.density : ''));
const solid = computed(() => !!(lib.value && lib.value.solid));
const busy = ref(false);

async function patch(p, okMsg) {
  const key = props.name.trim().toLowerCase();
  if (!key) return;
  try {
    await api.reagentPatch(key, p);
    await loadBoot();
    if (okMsg) toast(okMsg, 'ok', 2000);
  } catch (e) {
    toast(e.message || '没存上（只对这条记录生效）', 'warn');
  }
}

function setSolid(v) {
  if (solid.value === !!v) return;
  void patch({ solid: v ? 1 : 0 }, v ? '已记成固体：以后不按密度折体积' : '已记成液体：按密度折体积');
}

function setDensity(raw) {
  const v = saneDensity(String(raw ?? '').replace(',', '.'));
  if (v == null) return;
  void patch({ density: v }, `密度记成 ${v}，以后同名试剂自动带上`);
}

async function recheck() {
  const key = props.name.trim();
  if (!key) return;
  busy.value = true;
  try {
    await api.reagentsVerify(key, true);
    await loadBoot();
    toast('已按 PubChem 重查', 'ok', 2000);
  } catch (e) {
    toast(e.message || '查不到', 'warn');
  } finally {
    busy.value = false;
  }
}

function goLib() {
  const name = props.name.trim();
  if (!name) return;
  window.open(`${location.origin}/#/reagents?q=${encodeURIComponent(name)}`, '_blank');
  emit('close');
}
</script>

<template>
  <div class="check-menu" :class="{ 'is-up': up }" @click.stop>
    <div class="check-name">
      <span class="check-nm">{{ name }}</span>
      <span class="check-meta mono">{{ mw != null ? `MW ${mw.toFixed(2)}` : 'MW 空着' }}</span>
    </div>
    <div class="check-line">
      <span class="check-cap">密度</span>
      <input
        class="check-num mono"
        inputmode="decimal"
        :value="density"
        placeholder="缺"
        @click.stop
        @change="setDensity($event.target.value)"
      />
      <span class="check-hint">
        {{ solid ? '按固体记（不折体积）'
          : saneDensity(density) ? '会按密度折成 mL / µL'
            : '缺密度：填上才折体积' }}
      </span>
    </div>
    <div class="check-line">
      <span class="check-cap">形态</span>
      <button type="button" class="check-chip" :class="{ on: solid }" @click="setSolid(1)">固体</button>
      <button type="button" class="check-chip" :class="{ on: !solid }" @click="setSolid(0)">液体</button>
    </div>
    <div class="check-acts">
      <button type="button" class="check-act" :disabled="busy" @click="recheck">按 PubChem 重查</button>
      <button type="button" class="check-act" @click="goLib">去试剂库</button>
    </div>
  </div>
</template>
