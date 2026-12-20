<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { autoValue, screeningSections } from '../lib/sctfields.js';
import { entryNameFmt } from '../lib/sheetprefs.js';
import { entryName, entryLetter } from '../lib/entryname.js';
import { uiGet, uiSetIfChanged } from '../lib/uiprefs.js';
import ChemText from './ChemText.vue';
import { sctFootnotes } from '../lib/sctfootnotes.js';

/**
 * 一张条件筛选表的「三线表」本体（照文献里优化表的样子）。
 *
 * 详情页（`ScreeningView`）传 `editable` 才出现表头的「改 / ×」、行尾 ×、手动列的输入框。
 * 列定义来自 `screening.vars`，每一列要么自动（读记录）要么手动（`entries[].cells`）。
 * 一张表可以分多个小节（screening.groups，每节自己的基准）；没有 groups 的老表就是一个基准。
 */
const props = defineProps({
  screening: { type: Object, required: true },
  rows: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
  // 每组一段反应式 SVG（不带白底）：key = screeningSections 的 key（老表是空串）
  schemes: { type: Object, default: () => ({}) },
  // 文献表的表标题：`表 1　条件优化`（index 是这张表在本页的序号）
  index: { type: Number, default: 0 },
  caption: { type: String, default: '' },
});
const emit = defineEmits(['open', 'change', 'rename-field', 'remove-field', 'remove-row', 'yield', 'reorder-row', 'rename-group', 'rename-entry', 'edit-footnote', 'open-footnotes', 'add-row-footnote']);

const fields = computed(() => (Array.isArray(props.screening?.vars) ? props.screening.vars : []));
// 表头照文献用英文（这张表本来就照论文里的优化表做）；用户自己命名的「手动」列才保留原名
const EN_LABEL = {
  variation: 'Variations from the standard conditions',
  temperature: 'Temperature',
  solvent: 'Solvent',
  duration: 'Time',
  atmosphere: 'Atmosphere',
  addition: 'Additive',
  reagent: 'Reagents',
  yield: 'Yield',
  sel: 'Selectivity',
  product: 'Product',
  substrates: 'Substrate',
  appearance: 'Appearance',
  tlc_note: 'TLC',
  conclusion: 'Conclusion',
  notes: 'Notes',
  date: 'Date',
};
const labelOf = (f) => (f.labelCustom ? f.label : EN_LABEL[f.source] || f.label);
const isManual = (f) => !f.source || f.source === 'manual';
// 文献表的表头带单位（`Yield (%)`）；只有明确是百分比的来源才标，别的列不猜
const unitOf = (f) => (f.source === 'yield' || f.source === 'sel' ? '%' : '');
// 长文字的列要占宽，不然表头一带上「(%)」它们就被挤成两行
const WIDE = new Set(['variation', 'reagent', 'substrates', 'product', 'appearance', 'tlc_note', 'conclusion', 'notes']);
const isWide = (f) => WIDE.has(f.source);

const sections = computed(() => screeningSections(props.screening, props.rows));
const grouped = computed(() => sections.value.length > 1);
const groupName = (sec, i) => String(sec?.title || '').trim() || entryLetter(i).toUpperCase();
/** 每一行属于哪一节的基准（基准行是这一节自己的，不是整张表的） */
const rowBase = computed(() => {
  const m = new Map();
  for (const sec of sections.value) for (const r of sec.rows) m.set(r, sec.baseRow);
  return m;
});
const baseRowOf = (r) => rowBase.value.get(r) || null;
const hasBase = computed(() => sections.value.some((sec) => !!sec.baseRow));
// 不设基准：没有「标准条件」可比，「相对标准条件」那一列也没意义了 → 不显示
const visFields = computed(() => (hasBase.value ? fields.value : fields.value.filter((f) => f.source !== 'variation')));
// 有带单位的列（产率 / 选择性）才在标题后挂 [a]、表下挂 [b]，跟文献的脚注锚点对上
const hasUnit = computed(() => fields.value.some((f) => unitOf(f)));
const hasStd = computed(() => Object.values(props.schemes || {}).some(Boolean));
const footnotes = computed(() => sctFootnotes(props.screening?.footnotes, grouped.value));
const showStdFn = computed(() => hasStd.value && !!footnotes.value.std.text);
const showYieldFn = computed(() => hasUnit.value && !!footnotes.value.yield.text);
/** extra 脚注如果带了 row（exp_id:cond），就标到那一行的 Entry 号后面 */
const extraByRow = computed(() => {
  const m = new Map();
  for (const x of footnotes.value.extra) {
    if (!x.row) continue;
    if (!m.has(x.row)) m.set(x.row, []);
    m.get(x.row).push(x);
  }
  return m;
});
const rowFnItems = (r) => {
  const out = [];
  if (baseRowOf(r) === r && showStdFn.value) {
    out.push({ key: 'std', mark: footnotes.value.std.mark, text: footnotes.value.std.text });
  }
  for (const x of extraByRow.value.get(rowKey(r)) || []) {
    if (x.mark || x.text) out.push({ key: x.id, mark: x.mark, text: x.text });
  }
  return out;
};
const rowMarks = (r) => rowFnItems(r).map((x) => x.mark || '').join('');
const rowMarkTitle = (r) => {
  const out = [];
  if (baseRowOf(r) === r) out.push('基准条件');
  for (const x of rowFnItems(r)) if (x.key !== 'std' && x.text) out.push(x.text);
  return out.join(' · ') || '脚注';
};
const topScheme = computed(() => props.schemes[sections.value[0]?.key || ''] || '');
const colCount = computed(() => 2 + visFields.value.length + (props.editable ? 1 : 0));

const rowKey = (r) => `${r.exp_id}:${r.cond ?? ''}`;
const rowIndex = (r) => props.rows.indexOf(r);
const rowNo = (r) => rowIndex(r) + 1;

// 表头已经写了单位（产率 [%]），格子里就不再重复一个 %——文献里的数字是裸的
const cell = (f, r) => {
  if (isManual(f)) {
    const v = r.cells[f.key] || '';
    return unitOf(f) && typeof v === 'string' ? v.replace(/\s*%\s*$/, '') : v;
  }
  const br = baseRowOf(r);
  if (f.source === 'variation' && !br) return '';
  // 产率允许 ND / NR / Trace 这种文字（存在这一行 entry.cells[f.key] 上，优先于记录的数值）
  if (f.source === 'yield' && r.cells && r.cells[f.key]) return String(r.cells[f.key]);
  const v = autoValue(f.source, r.exp, br?.exp || null, r.cond_value, br?.cond_value ?? null);
  return unitOf(f) && typeof v === 'string' ? v.replace(/\s*%\s*$/, '') : v;
};
/** 「相对标准条件」那条文字拆成几段（内部 ` · ` 分隔，表上显示用 ` / `）；`none` / `same` 不当变化显示 */
const varTokens = (f, r) => {
  const t = cell(f, r);
  if (!t || t === 'none' || t === 'same') return [];
  return String(t).split(/\s+·\s+/).filter(Boolean);
};

/** 条件组 Entry 的名字：起过名字用名字，没起名按设置里的默认格式（{code} / {n} / {letter}） */
const condName = (r) =>
  String(r.cond_value?.label || '').trim() || entryName(entryNameFmt.fmt, r.exp?.code || '', Number(r.cond) || 0);

/* ---- 就地改名：双击 / 「改」/ 右键进入，Enter 或 blur 提交，Esc 取消（不弹 prompt） ---- */
const editingGroup = ref('');
const groupDraft = ref('');
const groupOriginal = ref('');
function beginGroupRename(sec) {
  const i = sections.value.indexOf(sec);
  editingGroup.value = String(sec.key);
  groupDraft.value = groupName(sec, i);
  groupOriginal.value = groupDraft.value;
  nextTick(() => {
    const el = document.querySelector('.sct-group-input');
    el?.focus();
    el?.select?.();
  });
}
function commitGroupRename(sec) {
  if (editingGroup.value !== String(sec.key)) return;
  const v = groupDraft.value.trim();
  editingGroup.value = '';
  if (v !== groupOriginal.value) emit('rename-group', sec, v);
}
function cancelGroupRename() {
  editingGroup.value = '';
}

const editingField = ref('');
const fieldDraft = ref('');
const fieldOriginal = ref('');
function beginFieldRename(f) {
  editingField.value = f.key;
  fieldDraft.value = labelOf(f);
  fieldOriginal.value = fieldDraft.value;
  nextTick(() => {
    const el = document.querySelector('.sct-th-input');
    el?.focus();
    el?.select?.();
  });
}
function commitFieldRename(f) {
  if (editingField.value !== f.key) return;
  const v = fieldDraft.value.trim();
  editingField.value = '';
  if (!v || v === fieldOriginal.value) return;
  emit('rename-field', f, v);
}
function cancelFieldRename() {
  editingField.value = '';
}

const editingEntry = ref('');
const entryDraft = ref('');
const entryOriginal = ref('');
function beginEntryRename(r) {
  if (r.cond == null) return;
  editingEntry.value = rowKey(r);
  entryDraft.value = condName(r);
  entryOriginal.value = entryDraft.value;
  nextTick(() => {
    const el = document.querySelector('.sct-entry-input');
    el?.focus();
    el?.select?.();
  });
}
function commitEntryRename(r) {
  if (editingEntry.value !== rowKey(r)) return;
  const v = entryDraft.value.trim();
  editingEntry.value = '';
  if (v !== entryOriginal.value) emit('rename-entry', r, v);
}
function cancelEntryRename() {
  editingEntry.value = '';
}

/* ---- 脚注文字就地编辑：双击脚注行，或双击 Entry 号后的角标 ---- */
const editingFn = ref('');
const fnDraft = ref('');
const fnOriginal = ref('');
function beginFnText(key, text) {
  editingFn.value = String(key);
  fnDraft.value = String(text ?? '');
  fnOriginal.value = fnDraft.value;
  nextTick(() => {
    const el = document.querySelector('.sct-fn-textedit');
    el?.focus();
    el?.select?.();
  });
}
function commitFnText(key) {
  if (editingFn.value !== String(key)) return;
  const v = fnDraft.value.trim();
  editingFn.value = '';
  if (v === fnOriginal.value) return;
  emit('edit-footnote', String(key), v);
}
function cancelFnText() {
  editingFn.value = '';
}
function dblclickRowFn(r) {
  if (editingFn.value) return;
  const list = rowFnItems(r);
  if (list.length === 1) beginFnText(list[0].key, list[0].text);
  else if (list.length > 1) emit('open-footnotes');
}

/* ---- 拖拽改列宽：宽度按表存到 uiprefs（`colw:sct<id>`），按百分比记（窗口变了也铺满） ---- */
const tableEl = ref(null);
const colWidths = reactive({});
const colList = computed(() => ['entry', 'code', ...visFields.value.map((f) => f.key), ...(props.editable ? ['x'] : [])]);
const hasColW = computed(
  () => colList.value.length > 0 && colList.value.every((k) => Number.isFinite(Number(colWidths[k])) && Number(colWidths[k]) > 0)
);
const colStyle = (k) => (hasColW.value && colWidths[k] ? `width:${colWidths[k]}%` : '');

function loadColWidths() {
  for (const k of Object.keys(colWidths)) delete colWidths[k];
  const saved = props.screening?.id ? uiGet('colw:sct' + props.screening.id, null) : null;
  if (saved && typeof saved === 'object') {
    for (const [k, v] of Object.entries(saved)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && n < 100) colWidths[k] = n;
    }
  }
}
watch(() => props.screening?.id, loadColWidths, { immediate: true });

/* ---- 拖手柄排序（照 pointdrag 的经验：6px 阈值 / 虚影跟手 / 起拖时的几何快照 / 边缘自动滚 / 拦原生 dragstart） ---- */
const dragKey = ref('');
const dropKey = ref('');
const dropPos = ref('');
let rowDragClean = null;
function endRowDrag() {
  const f = rowDragClean;
  rowDragClean = null;
  f?.();
}
function scrollParentOf(el) {
  let p = el?.parentElement || null;
  while (p) {
    const ov = getComputedStyle(p).overflowY;
    if ((ov === 'auto' || ov === 'scroll') && p.scrollHeight > p.clientHeight + 4) return p;
    p = p.parentElement;
  }
  return null;
}
function makeRowGhost(rowEl) {
  const r = rowEl.getBoundingClientRect();
  const t = document.createElement('table');
  t.className = 'sct-table sct-row-ghost drag-ghost';
  t.style.width = `${r.width}px`;
  t.style.height = `${r.height}px`;
  t.style.left = `${r.left}px`;
  t.style.top = `${r.top}px`;
  const cg = [...(tableEl.value?.children || [])].find((x) => x.tagName === 'COLGROUP');
  if (cg) t.appendChild(cg.cloneNode(true));
  const tb = document.createElement('tbody');
  const g = rowEl.cloneNode(true);
  g.removeAttribute('data-sct-row');
  g.classList.remove('is-row-dragging', 'is-drop-before', 'is-drop-after');
  if (!cg) {
    t.style.tableLayout = 'fixed';
    [...rowEl.children].forEach((td, i) => {
      if (g.children[i]) g.children[i].style.width = `${td.getBoundingClientRect().width}px`;
    });
  }
  tb.appendChild(g);
  t.appendChild(tb);
  document.body.appendChild(t);
  return t;
}
function startRowDrag(r, ev) {
  if (!props.editable || ev.button !== 0) return;
  const rowEl = ev.currentTarget?.closest?.('tr[data-sct-row]');
  if (!rowEl || !tableEl.value) return;
  if (rowDragClean) endRowDrag();
  ev.preventDefault();
  ev.stopPropagation();
  const x0 = ev.clientX;
  const y0 = ev.clientY;
  const sp = scrollParentOf(rowEl);
  const snapScroll = sp ? sp.scrollTop : 0;
  const groupOf = (x) => String(x?.group ?? '');
  const groupByKey = new Map(props.rows.map((x) => [rowKey(x), groupOf(x)]));
  const snap = [...tableEl.value.querySelectorAll('tbody tr[data-sct-row]')].map((el, i) => {
    const q = el.getBoundingClientRect();
    const key = el.dataset.sctRow;
    return { key, idx: i, group: groupByKey.get(key) || '', top: q.top, bottom: q.bottom, height: q.height };
  });
  const srcIdx = snap.findIndex((x) => x.key === rowKey(r));
  const srcGroup = groupByKey.get(rowKey(r)) || '';
  const st = { moved: false, x: x0, y: y0, ghost: null, raf: 0, hold: 0, pending: null };

  function hit() {
    if (!st.moved) return;
    const yy = st.y + (sp ? sp.scrollTop - snapScroll : 0);
    let hitRow = snap.find((x) => yy >= x.top && yy <= x.bottom);
    if (!hitRow) {
      let bestD = Infinity;
      for (const x of snap) {
        const d = Math.abs(yy - (x.top + x.bottom) / 2);
        if (d < bestD) { bestD = d; hitRow = x; }
      }
    }
    if (!hitRow || hitRow.key === rowKey(r)) {
      st.pending = null;
      if (st.hold) { clearTimeout(st.hold); st.hold = 0; }
      if (dropKey.value) dropKey.value = '';
      return;
    }
    // 同组内按方向：往下拖只要进到下面一行就算「到它后面」（不熬到中线）；往上同理，省得差半行不换位。
    // 跨组仍用中线分 before/after，可以精确放进另一组的第 1 位。
    const after = hitRow.group === srcGroup ? hitRow.idx > srcIdx : yy > hitRow.top + hitRow.height / 2;
    if (dropKey.value === hitRow.key && (dropPos.value === 'after') === after) {
      st.pending = null;
      if (st.hold) { clearTimeout(st.hold); st.hold = 0; }
      return;
    }
    const cand = { key: hitRow.key, after };
    if (!dropKey.value) {
      dropKey.value = cand.key;
      dropPos.value = after ? 'after' : 'before';
      st.pending = null;
      return;
    }
    // 落点要稳定 110ms 才换，过边界不抖/不跳（pointdrag 的 hold）。
    st.pending = cand;
    if (st.hold) return;
    st.hold = window.setTimeout(() => {
      st.hold = 0;
      const c = st.pending;
      st.pending = null;
      if (!c || !st.moved) return;
      dropKey.value = c.key;
      dropPos.value = c.after ? 'after' : 'before';
    }, 110);
  }
  function tick() {
    if (!st.moved) return;
    if (sp) {
      const sr = sp.getBoundingClientRect();
      if (st.y < sr.top + 64) sp.scrollTop -= 16;
      else if (st.y > sr.bottom - 64) sp.scrollTop += 16;
      hit();
    }
    st.raf = requestAnimationFrame(tick);
  }
  const move = (e) => {
    if (!st.moved) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
      st.moved = true;
      dragKey.value = rowKey(r);
      document.body.classList.add('is-row-reordering');
      st.ghost = makeRowGhost(rowEl);
      st.raf = requestAnimationFrame(tick);
    }
    st.x = e.clientX;
    st.y = e.clientY;
    if (st.ghost) st.ghost.style.transform = `translate3d(${e.clientX - x0}px, ${e.clientY - y0}px, 0)`;
    hit();
  };
  const blockNative = (e) => e.preventDefault();
  function cleanup() {
    window.removeEventListener('mousemove', move, true);
    window.removeEventListener('mouseup', up, true);
    window.removeEventListener('blur', cancel, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('dragstart', blockNative, true);
    if (st.raf) cancelAnimationFrame(st.raf);
    if (st.hold) { clearTimeout(st.hold); st.hold = 0; }
    if (st.ghost) {
      const g = st.ghost;
      g.style.transition = 'opacity 120ms ease';
      g.style.opacity = '0';
      window.setTimeout(() => g.remove(), 140);
    }
    document.body.classList.remove('is-row-reordering');
    dragKey.value = '';
    dropKey.value = '';
    dropPos.value = '';
  }
  function up() {
    const to = dropKey.value;
    const after = dropPos.value === 'after';
    const did = st.moved && !!to;
    rowDragClean = null;
    cleanup();
    if (did) emit('reorder-row', { from: rowKey(r), to, after });
  }
  function cancel() {
    rowDragClean = null;
    cleanup();
  }
  function onKey(e) {
    if (e.key === 'Escape') cancel();
  }
  window.addEventListener('mousemove', move, true);
  window.addEventListener('mouseup', up, true);
  window.addEventListener('blur', cancel, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('dragstart', blockNative, true);
  rowDragClean = cleanup;
}

let drag = null;
function onColMove(ev) {
  if (!drag) return;
  const dx = ev.clientX - drag.startX;
  if (!drag.moved && Math.abs(dx) < 3) return;
  drag.moved = true;
  const d = Math.min(Math.max((dx / drag.tw) * 100, drag.minPct - drag.base), drag.otherBase - drag.minPct);
  colWidths[drag.key] = +(drag.base + d).toFixed(3);
  colWidths[drag.otherKey] = +(drag.otherBase - d).toFixed(3);
}
function onColUp() {
  window.removeEventListener('mousemove', onColMove);
  window.removeEventListener('mouseup', onColUp);
  document.body.classList.remove('is-col-resizing');
  if (drag?.moved && props.screening?.id) {
    const out = {};
    for (const k of colList.value) if (Number.isFinite(Number(colWidths[k]))) out[k] = colWidths[k];
    uiSetIfChanged('colw:sct' + props.screening.id, out);
  }
  drag = null;
}
function startColResize(ev, key) {
  const table = tableEl.value;
  if (!table) return;
  ev.preventDefault();
  ev.stopPropagation();
  const seenCol = new Set();
  const ths = [...table.querySelectorAll('th[data-col]')].filter((th) => {
    const k = th.dataset.col;
    if (!k || seenCol.has(k)) return false;
    seenCol.add(k);
    return true;
  });
  const tw = table.getBoundingClientRect().width;
  if (!tw) return;
  // 先把所有列固化成当前 %（不然自动布局 + 百分比混着会跳）；每列只量一份（多组会重复表头）
  for (const th of ths) {
    const k = th.dataset.col;
    if (k) colWidths[k] = Math.round((th.getBoundingClientRect().width / tw) * 100000) / 1000;
  }
  const keys = colList.value.filter((k) => k !== 'x');
  const i = keys.indexOf(key);
  if (i < 0) return;
  // 只在字段之间换空间；最后一列吃左边那列（x 列不参与）
  const otherKey = keys[i + 1] || keys[i - 1];
  if (!otherKey) return;
  drag = {
    key,
    otherKey,
    base: colWidths[key],
    otherBase: colWidths[otherKey],
    startX: ev.clientX,
    tw,
    minPct: (44 / tw) * 100,
    moved: false,
  };
  document.body.classList.add('is-col-resizing');
  window.addEventListener('mousemove', onColMove);
  window.addEventListener('mouseup', onColUp);
}
onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onColMove);
  window.removeEventListener('mouseup', onColUp);
  document.body.classList.remove('is-col-resizing');
  if (rowDragClean) endRowDrag();
});

defineExpose({ beginGroupRename, beginFieldRename, beginEntryRename });
</script>

<template>
  <div class="scope-wrap sct-plain">
    <p v-if="index || caption" class="sct-cap">
      <span v-if="index" class="sct-cap-no">Table {{ index }}.</span><span v-if="caption" class="sct-cap-ti">{{ caption }}</span><sup
        v-if="showStdFn && footnotes.std.mark"
        class="sct-cap-fn"
      >{{ footnotes.std.mark }}</sup>
    </p>
    <!-- 一组时反应式压在整个表上方；多组时每组的反应式跟在自己的分组头下（一个表，虚线分节） -->
    <div v-if="!grouped && topScheme" class="sct-std">
      <div class="sct-std-scheme" v-html="topScheme" />
    </div>
    <table ref="tableEl" class="sct-table" :class="{ 'has-colw': hasColW }">
      <colgroup v-if="hasColW">
        <col v-for="k in colList" :key="k" :style="colStyle(k)" />
      </colgroup>
      <tbody>
        <template v-for="(sec, si) in sections" :key="sec.key || 'one'">
          <tr v-if="grouped" class="sct-group-row" :class="{ 'is-first': si === 0 }" :data-group-id="sec.key">
            <td :colspan="colCount">
              <input
                v-if="editingGroup === String(sec.key)"
                v-model="groupDraft"
                :size="Math.max(1, [...groupDraft].length + 1)"
                class="sct-inline sct-group-input"
                aria-label="分组名"
                @click.stop
                @mousedown.stop
                @keydown.enter.prevent.stop="commitGroupRename(sec)"
                @keydown.esc.prevent.stop="cancelGroupRename"
                @blur="commitGroupRename(sec)"
              />
              <span v-else class="sct-group-name" title="双击修改分组名" @dblclick="beginGroupRename(sec)">{{ groupName(sec, si) }}</span>
              <span v-if="!sec.baseRow" class="sct-group-nobase" title="本组未设基准">—</span>
            </td>
          </tr>
          <tr v-if="grouped && schemes[sec.key]" class="sct-std-row">
            <td :colspan="colCount"><div class="sct-std" v-html="schemes[sec.key]" /></td>
          </tr>
          <tr class="sct-subhead">
          <th class="sct-c-entry" data-col="entry">
            Entry
            <span class="sct-col-grip" title="拖动列宽" @mousedown="startColResize($event, 'entry')" @click.stop />
          </th>
          <th class="sct-c-fix" data-col="code">
            Code
            <span class="sct-col-grip" title="拖动列宽" @mousedown="startColResize($event, 'code')" @click.stop />
          </th>
          <th
            v-for="f in visFields"
            :key="f.key"
            class="sct-field"
            :data-col="f.key"
            :data-field="f.key"
            :class="{ 'sct-num': f.num, 'sct-wide': isWide(f) }"
          >
            <div class="sct-th">
              <span class="sct-th-label">
                <input
                  v-if="editingField === f.key"
                  v-model="fieldDraft"
                  :size="Math.max(4, [...fieldDraft].length + 1)"
                  class="sct-inline sct-th-input"
                  aria-label="字段名"
                  @click.stop
                  @mousedown.stop
                  @keydown.enter.prevent.stop="commitFieldRename(f)"
                  @keydown.esc.prevent.stop="cancelFieldRename"
                  @blur="commitFieldRename(f)"
                />
                <template v-else>
                  {{ labelOf(f) }}<template v-if="unitOf(f)"> [{{ unitOf(f) }}]</template><sup
                    v-if="showYieldFn && footnotes.yield.mark"
                    class="sct-th-fn"
                  >{{ footnotes.yield.mark }}</sup>
                </template>
              </span>
              <span v-if="isManual(f)" class="sct-th-src">manual</span>
              <span v-if="editable" class="sct-th-acts">
                <button class="sct-var-x" title="改字段名" @click="beginFieldRename(f)">改</button>
                <button class="sct-var-x is-del" title="删这一列" @click="emit('remove-field', f)">×</button>
              </span>
            </div>
            <span class="sct-col-grip" title="拖动列宽" @mousedown="startColResize($event, f.key)" @click.stop />
          </th>
          <th v-if="editable" class="sct-c-x" data-col="x"></th>
        </tr>
          <tr
            v-for="r in sec.rows"
            :key="`${sec.key}:${rowKey(r)}`"
            :class="{
              'is-base': sec.baseRow === r,
              'is-row-dragging': dragKey === rowKey(r),
              'is-drop-before': dropKey === rowKey(r) && dropPos === 'before',
              'is-drop-after': dropKey === rowKey(r) && dropPos === 'after',
            }"
            :data-sct-row="rowKey(r)"
          >
            <td class="sct-c-entry"><button type="button" class="sct-row-grip" title="拖动排序" aria-label="拖动排序" @mousedown="startRowDrag(r, $event)" @click.stop>⠿</button><span class="sct-entry-no" title="双击给这一行加脚注" @dblclick.stop="emit('add-row-footnote', r)">{{ rowNo(r) }}<sup v-if="rowMarks(r)" class="sct-base-fn" :title="rowMarkTitle(r) + ' · 双击编辑脚注'" @dblclick.stop="dblclickRowFn(r)">{{ rowMarks(r) }}</sup></span></td>
            <td class="sct-c-fix sct-sub">
              <button v-if="r.exp" class="linklike" @click="emit('open', r)"><ChemText :text="r.exp.code" /></button>
              <span v-else class="mono muted">#{{ r.exp_id }}</span>
              <template v-if="editingEntry === rowKey(r)">
                <span class="sct-cond">· </span><input
                  v-model="entryDraft"
                  :size="Math.max(4, [...entryDraft].length + 1)"
                  class="sct-inline sct-entry-input"
                  aria-label="Entry 名"
                  @click.stop
                  @mousedown.stop
                  @keydown.enter.prevent.stop="commitEntryRename(r)"
                  @keydown.esc.prevent.stop="cancelEntryRename"
                  @blur="commitEntryRename(r)"
                />
              </template>
              <span v-else-if="r.cond != null" class="sct-cond" :title="condName(r)" @dblclick="beginEntryRename(r)">· <ChemText :text="condName(r)" /></span>
              <span v-if="r.exp && r.exp.title" class="sct-title"><ChemText :text="r.exp.title" /></span>
            </td>
            <td
              v-for="f in visFields"
              :key="f.key"
              class="sct-field"
              :class="{ 'sct-num': f.num, 'sct-wide': isWide(f), 'is-manual': isManual(f), 'is-var': f.source === 'variation' }"
            >
              <input
                v-if="editable && isManual(f)"
                :value="r.cells[f.key]"
                class="sct-cell"
                @input="(e) => { r.cells[f.key] = e.target.value; emit('change'); }"
              />
              <!-- Yield 列直接在筛选表里填：写回这一行对应的条件 yield_pct / 记录的 yield_pct -->
              <input
                v-else-if="editable && f.source === 'yield'"
                class="sct-cell sct-yield-in"
                inputmode="decimal"
                :value="cell(f, r)"
                placeholder="—"
                title="产率 %；写回这一行对应的条件或记录"
                @change="emit('yield', r, $event.target.value, f.key)"
              />
              <template v-else-if="f.source === 'variation'">
                <!-- 基准行的号旁挂脚注 [a]（对应表下 Standard conditions 那条），这格不再写 standard conditions 文字 -->
                <span v-if="varTokens(f, r).length" class="sct-var">
                  <ChemText :text="varTokens(f, r).join(' / ')" />
                </span>
                <span v-else class="sct-auto sct-var-quiet">{{ cell(f, r) === 'same' ? 'same' : '—' }}</span>
              </template>
              <span v-else class="sct-auto" :class="{ 'sct-wrap': f.source === 'reagent' }">
                <ChemText v-if="cell(f, r)" :text="cell(f, r)" />
                <template v-else>—</template>
              </span>
            </td>
            <td v-if="editable" class="sct-c-x">
              <button class="sct-row-x" title="从表里移出" @click="emit('remove-row', rowIndex(r))">×</button>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
    <!-- 文献表下面那行小字脚注：上标字母 + 小字，锚点跟标题的 [a]、表头的 [b] 对上 -->
    <p class="sct-note" title="双击空白处添加脚注" @dblclick.self="emit('open-footnotes')">
      <span v-if="showStdFn" class="sct-note-item" :class="{ 'is-editing': editingFn === 'std' }" title="双击修改脚注" @dblclick="editingFn ? null : beginFnText('std', footnotes.std.text)"><sup v-if="footnotes.std.mark">{{ footnotes.std.mark }}</sup><textarea v-if="editingFn === 'std'" v-model="fnDraft" class="sct-fn-textedit" rows="2" @click.stop @dblclick.stop @mousedown.stop @keydown.enter.exact.prevent.stop="commitFnText('std')" @keydown.esc.prevent.stop="cancelFnText" @blur="commitFnText('std')" /><template v-else> {{ footnotes.std.text }}</template></span>
      <span v-if="showYieldFn" class="sct-note-item" :class="{ 'is-editing': editingFn === 'yield' }" title="双击修改脚注" @dblclick="editingFn ? null : beginFnText('yield', footnotes.yield.text)"><sup v-if="footnotes.yield.mark">{{ footnotes.yield.mark }}</sup><textarea v-if="editingFn === 'yield'" v-model="fnDraft" class="sct-fn-textedit" rows="2" @click.stop @dblclick.stop @mousedown.stop @keydown.enter.exact.prevent.stop="commitFnText('yield')" @keydown.esc.prevent.stop="cancelFnText" @blur="commitFnText('yield')" /><template v-else> {{ footnotes.yield.text }}</template></span>
      <span v-for="x in footnotes.extra" :key="x.id" class="sct-note-item" :class="{ 'is-editing': editingFn === x.id }" title="双击修改脚注" @dblclick="editingFn ? null : beginFnText(x.id, x.text)"><sup v-if="x.mark">{{ x.mark }}</sup><textarea v-if="editingFn === x.id" v-model="fnDraft" class="sct-fn-textedit" rows="2" @click.stop @dblclick.stop @mousedown.stop @keydown.enter.exact.prevent.stop="commitFnText(x.id)" @keydown.esc.prevent.stop="cancelFnText" @blur="commitFnText(x.id)" /><template v-else> {{ x.text }}</template></span>
    </p>
  </div>
</template>
