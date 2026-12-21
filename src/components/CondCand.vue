<script setup>
/**
 * 变量格里的名字输入框。
 *
 * **行为跟投料表的名字格一致**（用户：「这边的行为需要和投料表那边单元格的一致」）：
 * 打字时弹出候选（化合物库 + 用过的试剂，带结构缩略图，跟 `.cmp-pick` 同一个长相），
 * 点一条 / 回车就填进去；↑↓ 选、Esc 收起。之前有一轮把候选菜单删成光板输入框，是误删，这里改回来。
 * 看结构仍是**双击名字格**（`EditorView.openVarCard` 出 `.cmp-pop` 那张卡）——跟投料表一个规矩。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { compoundDict, reagentDict } from '../store.js';
import { markPopupOpen, ignoreOutsideClick } from '../lib/popguard.js';
import { isCasLike, nameInfo } from '../lib/lookup.js';

const props = defineProps({
  modelValue: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  /** 这一槽的组分（配体 / 添加剂…）：候选里同组分的排前面 */
  role: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue', 'pick']);

const open = ref(false);
const hi = ref(0);
const q = ref('');
const wrap = ref(null);

const norm = (s) => String(s || '').trim().toLowerCase();

/** 候选：化合物库里按名字 / 编号找，再用「用过的试剂」补上（跟投料表名字格同一份数据、同一个长相） */
const items = computed(() => {
  const k = norm(q.value);
  if (!k) return [];
  const out = [];
  const seen = new Set();
  for (const c of compoundDict()) {
    const n = norm(c.name);
    const code = norm(c.code);
    const cas = norm(c.cas);
    if (!n.includes(k) && !code.includes(k) && !cas.includes(k)) continue;
    const id = `c${c.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ kind: 'cmp', id: c.id, code: c.code, name: c.name, cas: c.cas, formula: c.formula, mw: c.mw, structure_id: c.structure_id, role: c.kind });
  }
  for (const d of reagentDict()) {
    const n = norm(d.name);
    if (!n.includes(k)) continue;
    const id = `n${n}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ kind: 'rgt', name: d.name, role: d.role, mw: d.mw, conc: d.conc, density: d.density, solid: d.solid });
  }
  // 同组分的排前面（配体槽优先给配体）
  const same = props.role ? out.filter((x) => x.role === props.role) : [];
  const rest = out.filter((x) => !same.includes(x));
  return [...same, ...rest].slice(0, 8);
});

function show(v) {
  q.value = v;
  hi.value = 0;
  if (props.disabled) return;
  const t = String(v || '').trim();
  if (!t) { open.value = false; return; }
  markPopupOpen();
  open.value = true;
}

function onInput(ev) {
  emit('update:modelValue', ev.target.value);
  show(ev.target.value);
}
// 单击 / 聚焦**不弹候选**（跟投料表名字格一致：只有打字才出候选）
function onFocus() {
  /* 什么都不做 */
}
let casLookupSeq = 0;
async function onBlur() {
  open.value = false;
  const t = String(props.modelValue || '').trim();
  if (!isCasLike(t)) return;
  const local = compoundDict().find((c) => norm(c.cas) === norm(t));
  if (local && local.name) {
    emit('update:modelValue', local.name);
    return;
  }
  const seq = ++casLookupSeq;
  const info = await nameInfo(t);
  if (seq !== casLookupSeq) return;
  if (String(props.modelValue || '').trim() !== t) return;
  if (info && info.name) emit('update:modelValue', info.name);
}

function pick(it) {
  emit('update:modelValue', it.name || '');
  emit('pick', it);
  open.value = false;
}

function onKey(ev) {
  if (ev.isComposing) return;
  if (!open.value || !items.value.length) return;
  if (ev.key === 'Escape') { open.value = false; return; }
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    const n = items.value.length;
    hi.value = ev.key === 'ArrowDown' ? (hi.value + 1) % n : (hi.value - 1 + n) % n;
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    ev.stopPropagation();   // 别让外层「回车 = 填完退出」先跑了
    pick(items.value[Math.max(0, Math.min(hi.value, items.value.length - 1))]);
  }
}

function onDocDown(ev) {
  if (!open.value) return;
  if (ignoreOutsideClick()) return;
  if (wrap.value && wrap.value.contains(ev.target)) return;
  open.value = false;
}

onMounted(() => document.addEventListener('mousedown', onDocDown));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocDown));
</script>

<template>
  <span ref="wrap" class="cond-cand">
    <input
      class="cond-in"
      :value="modelValue"
      :disabled="disabled"
      :placeholder="placeholder"
      autocomplete="off"
      spellcheck="false"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      @keydown="onKey"
    />
    <!-- 候选：跟投料表名字格同一个 `.cmp-pick`（结构缩略图 + 编号 / 用过 + 名字 + 分子量） -->
    <div v-if="open && items.length" class="cmp-pick" @mousedown.prevent>
      <button
        v-for="(it, i) in items"
        :key="it.kind === 'cmp' ? `c${it.id}` : `n${it.name}`"
        type="button"
        :class="{ on: i === hi }"
        @click.stop="pick(it)"
        @mouseenter="hi = i"
      >
        <img v-if="it.structure_id" class="cmp-pick-fig" :src="`/api/compound-files/${it.structure_id}`" alt="" />
        <span v-else class="cmp-pick-fig cmp-pick-fig-empty" />
        <span class="cmp-pick-code mono">{{ it.kind === 'cmp' ? it.code || '—' : '用过' }}</span>
        <span class="cmp-pick-name">{{ it.name || '（未命名）' }}</span>
        <span class="cmp-pick-meta mono">
          <template v-if="it.kind === 'cmp'">{{ it.formula || '' }}<template v-if="it.mw"> · {{ Number(it.mw).toFixed(2) }}</template><template v-if="it.cas"> · CAS {{ it.cas }}</template></template>
          <template v-else>
            <template v-if="it.mw">MW {{ Number(it.mw).toFixed(2) }}</template>
            <template v-else-if="it.conc">{{ Number(it.conc).toFixed(2) }}M</template>
            <template v-if="it.role"> · {{ it.role }}</template>
          </template>
        </span>
      </button>
    </div>
  </span>
</template>
