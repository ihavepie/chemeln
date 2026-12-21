<script setup>
import { computed, onBeforeUnmount, onMounted, onUpdated, reactive, ref } from 'vue';
import AppButton from './AppButton.vue';
import { store } from '../store.js';
import AppModal from './AppModal.vue';
import { CTX_SEP, openCtxMenu } from '../lib/ctxmenu.js';
import { keepNativeMenu } from '../lib/pagemenu.js';

/**
 * TLC 点板：**TLC 图直接当画板**（用户：「类似画板，圈定点的区域，圈定出来之后对应一个结构和产率」）。
 *
 * 在图上拖一个框圈住一个点 → 这一圈就是一条 mark：
 *   {x,y,w,h}(0–1 相对坐标) + name / compound_id（化合物库挑，也能手填）+ yield（%）
 *   + entry（'' = 整行 / 全部 Entry；0.. = 单条，某个 Entry）+ main（主化合物）
 * 「主化合物」那一圈按归属同步到筛选表 Yield：单条 → conds[i].yield_pct；整行 → 所有 Entry 同值。
 * 数据照旧存在 `attachments.spots_json`，由父组件存回接口 / 同步 yield。
 */
const props = defineProps({
  shots: { type: Array, default: () => [] },
  columns: { type: Array, default: () => [] },
  locked: Boolean,
});
const emit = defineEmits(['change']);

const sel = reactive({}); // { [shotId]: markIndex }
const drawing = ref(null);
const boardOpen = ref(false);
const activeId = ref(null);
const mainEl = ref(null);
const wireLines = ref([]);
let wireRaf = 0;

const marksOf = (shot) => {
  if (!Array.isArray(shot.spots)) shot.spots = [];
  return shot.spots;
};
const labelOf = (shot) => String(shot.note || '').trim() || String(shot.original_name || shot.filename || 'TLC');

/** 弹窗里一次只看一张图：左边选哪张，右边就是那张的画板。 */
const activeShot = computed(() => props.shots.find((s) => s.id === activeId.value) || props.shots[0] || null);
const totalMarks = computed(() => props.shots.reduce((n, s) => n + marksOf(s).length, 0));

function openBoard(shotId = null) {
  const want = shotId == null ? null : Number(shotId);
  if (want != null && props.shots.some((s) => s.id === want)) activeId.value = want;
  if (!props.shots.some((s) => s.id === activeId.value)) {
    // 头一次打开先看已经圈过点的那张；都没圈过就第一张
    activeId.value = (props.shots.find((s) => marksOf(s).length > 0) || props.shots[0])?.id ?? null;
  }
  ensureSelection(activeShot.value);
  boardOpen.value = true;
}

/** 开点板 / 换图时：有点就选第一个，编辑条从一开始就在，不会等点了框才把下面的卡片顶下去。 */
function ensureSelection(shot) {
  if (!shot) return;
  const n = marksOf(shot).length;
  if (!n) return;
  const i = sel[shot.id];
  if (i == null || i < 0 || i >= n) sel[shot.id] = 0;
}
function pickShot(shot) {
  activeId.value = shot.id;
  ensureSelection(shot);
}

const curMark = (shot) => {
  const i = sel[shot.id];
  const m = marksOf(shot);
  return i != null && i >= 0 && i < m.length ? m[i] : null;
};
const select = (shot, i) => { sel[shot.id] = i; };

const round4 = (v) => Math.round(v * 10000) / 10000;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const MIN_MARK = { w: 0.015, h: 0.012 };
const RESIZE_CORNERS = ['nw', 'ne', 'sw', 'se'];
const markStyle = (m) => ({
  left: `${(Number(m.x) || 0) * 100}%`,
  top: `${(Number(m.y) || 0) * 100}%`,
  width: `${(Number(m.w) || 0) * 100}%`,
  height: `${(Number(m.h) || 0) * 100}%`,
});
function yieldText(m) {
  const v = String(m?.yield ?? '').trim();
  if (!v) return '';
  return v.endsWith('%') ? v : `${v}%`;
}
function tagOf(m) {
  const n = String(m.note || '').trim() || String(m.name || '').trim() || '？';
  const y = yieldText(m);
  return (m.main ? '★ ' : '') + n + (y ? ` · ${y}` : '');
}

/* 从每个点框拉一条线到右侧对应的小卡（结构 / 产率 / 描述）；位置每次渲染 / resize 后按实际 DOM 量。 */
function collectWires() {
  wireRaf = 0;
  const root = mainEl.value;
  const shot = activeShot.value;
  if (!root || !shot) return;
  const rr = root.getBoundingClientRect();
  const out = [];
  marksOf(shot).forEach((m, i) => {
    const a = root.querySelector(`.tlc-mark[data-tlc-i="${i}"]`);
    const b = root.querySelector(`.tlc-callout[data-tlc-i="${i}"]`);
    if (!a || !b) return;
    const ar = a.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    out.push({
      x1: Math.round(ar.right - rr.left),
      y1: Math.round(ar.top + ar.height / 2 - rr.top),
      x2: Math.round(br.left - rr.left),
      y2: Math.round(br.top + br.height / 2 - rr.top),
      sel: sel[shot.id] === i,
      main: !!m.main,
    });
  });
  if (JSON.stringify(out) !== JSON.stringify(wireLines.value)) wireLines.value = out;
}
function scheduleWires() {
  if (wireRaf) return;
  wireRaf = requestAnimationFrame(collectWires);
}
onUpdated(scheduleWires);
onMounted(() => window.addEventListener('resize', scheduleWires));
onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleWires);
  if (wireRaf) cancelAnimationFrame(wireRaf);
});

/* ---- 在图上拖框圈点 ---- */
function startDraw(shot, ev) {
  if (props.locked || ev.button !== 0) return;
  const cv = ev.currentTarget;
  const rect = cv.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  ev.preventDefault();
  const sx = clamp01((ev.clientX - rect.left) / rect.width);
  const sy = clamp01((ev.clientY - rect.top) / rect.height);
  drawing.value = { shotId: shot.id, x: sx, y: sy, w: 0, h: 0 };
  const move = (e) => {
    const cx = clamp01((e.clientX - rect.left) / rect.width);
    const cy = clamp01((e.clientY - rect.top) / rect.height);
    drawing.value = {
      shotId: shot.id,
      x: Math.min(sx, cx),
      y: Math.min(sy, cy),
      w: Math.abs(cx - sx),
      h: Math.abs(cy - sy),
    };
  };
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    const d = drawing.value;
    drawing.value = null;
    if (!d || d.w < MIN_MARK.w || d.h < MIN_MARK.h) return; // 误点一下不算
    const marks = marksOf(shot);
    marks.push({
      x: round4(d.x), y: round4(d.y), w: round4(d.w), h: round4(d.h),
      name: '', compound_id: null, yield: null, entry: null, main: 0,
    });
    sel[shot.id] = marks.length - 1;
    emit('change', shot);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

/* ---- 点到已有的框上拖动：移动这个框；位置一直夹在图内 ---- */
function startMove(shot, i, ev) {
  if (props.locked || ev.button !== 0) return;
  const m = marksOf(shot)[i];
  const cv = ev.currentTarget.closest?.('.tlc-board-canvas');
  const rect = cv?.getBoundingClientRect();
  if (!m || !rect?.width || !rect?.height) return;
  select(shot, i);
  ev.preventDefault();
  const x0 = ev.clientX;
  const y0 = ev.clientY;
  const ox = Number(m.x) || 0;
  const oy = Number(m.y) || 0;
  const maxX = Math.max(0, 1 - (Number(m.w) || 0));
  const maxY = Math.max(0, 1 - (Number(m.h) || 0));
  let moved = false;
  const move = (e) => {
    if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 4) return;
    moved = true;
    m.x = round4(Math.max(0, Math.min(maxX, ox + (e.clientX - x0) / rect.width)));
    m.y = round4(Math.max(0, Math.min(maxY, oy + (e.clientY - y0) / rect.height)));
  };
  const cleanup = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    window.removeEventListener('blur', up);
  };
  const up = () => {
    cleanup();
    if (moved) emit('change', shot);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  window.addEventListener('blur', up);
}

/** 拖四角改框的大小：对边不动，夹在图内且不小于画框阈值。 */
function startResize(shot, i, corner, ev) {
  if (props.locked || ev.button !== 0) return;
  const m = marksOf(shot)[i];
  const cv = ev.currentTarget.closest?.('.tlc-board-canvas');
  const rect = cv?.getBoundingClientRect();
  if (!m || !rect?.width || !rect?.height) return;
  select(shot, i);
  ev.preventDefault();
  const x0 = ev.clientX;
  const y0 = ev.clientY;
  const ox = Number(m.x) || 0;
  const oy = Number(m.y) || 0;
  const ow = Number(m.w) || 0;
  const oh = Number(m.h) || 0;
  let moved = false;
  const move = (e) => {
    if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 2) return;
    moved = true;
    const dx = (e.clientX - x0) / rect.width;
    const dy = (e.clientY - y0) / rect.height;
    let x1 = ox;
    let y1 = oy;
    let x2 = ox + ow;
    let y2 = oy + oh;
    if (corner.includes('w')) x1 = Math.max(0, Math.min(x2 - MIN_MARK.w, ox + dx));
    if (corner.includes('e')) x2 = Math.min(1, Math.max(x1 + MIN_MARK.w, ox + ow + dx));
    if (corner.includes('n')) y1 = Math.max(0, Math.min(y2 - MIN_MARK.h, oy + dy));
    if (corner.includes('s')) y2 = Math.min(1, Math.max(y1 + MIN_MARK.h, oy + oh + dy));
    m.x = round4(x1);
    m.y = round4(y1);
    m.w = round4(x2 - x1);
    m.h = round4(y2 - y1);
  };
  const cleanup = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    window.removeEventListener('blur', up);
  };
  const up = () => {
    cleanup();
    if (moved) emit('change', shot);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  window.addEventListener('blur', up);
}

/* ---- 结构：从化合物库挑，或者手填名字 ---- */
const compoundOpts = computed(() => store.boot?.compoundDict || []);
const compoundMap = computed(() => new Map(compoundOpts.value.map((c) => [Number(c.id), c])));
function compoundOf(m) {
  if (m && m.compound_id != null && m.compound_id !== '') return compoundMap.value.get(Number(m.compound_id)) || null;
  const nm = String(m?.name || '').trim();
  if (!nm) return null;
  return compoundOpts.value.find((c) => String(c.name || '').trim() === nm || String(c.code || '').trim() === nm) || null;
}
const structUrl = (m) => {
  const c = compoundOf(m);
  return c && c.structure_id ? `/api/compound-files/${c.structure_id}` : '';
};
const compoundCode = (m) => {
  const c = compoundOf(m);
  return c ? `${c.code ? `${c.code} · ` : ''}${c.name || ''}` : '';
};
function nameMatch(m) {
  const c = compoundOpts.value.find(
    (x) => String(x.name || '').trim() === String(m.name || '').trim() || String(x.code || '').trim() === String(m.name || '').trim()
  );
  m.compound_id = c ? c.id : null;
}
function onName(shot, m, ev) {
  m.name = ev.target.value;
  nameMatch(m);
  emit('change', shot);
}
function onResolve(shot, m) {
  nameMatch(m);
  emit('change', shot);
}
function onPickCompound(shot, m, ev) {
  const c = compoundMap.value.get(Number(ev.target.value));
  if (c) {
    m.compound_id = c.id;
    m.name = c.name || c.code || '';
  }
  emit('change', shot);
}
function onYield(shot, m, ev) {
  m.yield = ev.target.value;
  emit('change', shot);
}
function onNote(shot, m, ev) {
  m.note = ev.target.value;
  emit('change', shot);
}
function onEntry(shot, m, ev) {
  m.entry = ev.target.value === '' ? null : Number(ev.target.value);
  emit('change', shot);
}
function setMarkMain(shot, m, on) {
  if (props.locked) return;
  if (on) marksOf(shot).forEach((x) => { x.main = 0; });
  m.main = on ? 1 : 0;
  emit('change', shot);
}
function onMain(shot, m, ev) {
  setMarkMain(shot, m, !!ev.target.checked);
}
/** 点板里某一圈 / 右侧小卡的右键：设 / 取消主化合物、删掉这一圈（右键先选中这一圈再出菜单） */
function markMenu(ev, shot, i) {
  if (keepNativeMenu(ev)) return;
  const m = marksOf(shot)[i];
  if (!m) return;
  select(shot, i);
  openCtxMenu(
    ev,
    [
      { key: 'main', label: m.main ? '取消主化合物' : '设为主化合物', icon: 'check', disabled: props.locked },
      CTX_SEP,
      { key: 'del', label: '删掉这一圈', icon: 'trash', danger: true, disabled: props.locked, hint: props.locked ? '已锁定' : '' },
    ],
    (key) => {
      if (key === 'main') setMarkMain(shot, m, !m.main);
      else if (key === 'del') delMark(shot);
    }
  );
}
function delMark(shot) {
  if (props.locked) return;
  const i = sel[shot.id];
  if (i == null || i < 0) return;
  marksOf(shot).splice(i, 1);
  sel[shot.id] = -1;
  emit('change', shot);
}

defineExpose({ open: openBoard });
</script>

<template>
  <div v-if="shots.length" class="tlc-board noprint">
    <div class="tlc-board-bar">
      <span class="lbl">TLC 点板</span>
      <span class="tlc-board-stat">{{ shots.length }} 张图 · {{ totalMarks }} 个点</span>
      <AppButton class="tlc-board-open" @click="openBoard()">打开点板</AppButton>
    </div>
  </div>

  <AppModal
    :model-value="boardOpen"
    title="TLC 点板"
    width="min(920px, 94vw)"
    :show-footer="false"
    @close="boardOpen = false"
  >
    <div v-if="activeShot" class="tlc-dlg">
      <p class="tlc-dlg-hint">拖框圈点；「主化合物」同步到筛选表 Yield。</p>
      <div class="tlc-dlg-grid">
        <div class="tlc-dlg-tabs" role="tablist" aria-label="TLC 图">
          <button
            v-for="shot in shots"
            :key="shot.id"
            type="button"
            role="tab"
            :aria-selected="activeShot.id === shot.id"
            class="tlc-dlg-tab"
            :class="{ 'is-on': activeShot.id === shot.id }"
            @click="pickShot(shot)"
          >
            <span class="tlc-dlg-tab-t">{{ labelOf(shot) }}</span>
            <span class="tlc-dlg-tab-n">{{ marksOf(shot).length }} 个点</span>
          </button>
        </div>

        <div ref="mainEl" class="tlc-dlg-main">
          <div class="tlc-dlg-view">
          <div class="tlc-board-wrap">
            <div class="tlc-board-canvas" :class="{ 'is-locked': locked }" @mousedown="startDraw(activeShot, $event)">
              <img :src="`/api/files/${activeShot.id}`" alt="" draggable="false" />
              <div
                v-for="(m, i) in marksOf(activeShot)"
                :key="i"
                class="tlc-mark"
                :class="{ 'is-sel': sel[activeShot.id] === i, 'is-main': m.main }"
                :style="markStyle(m)"
                :data-tlc-i="i"
                title="拖动移动；拖角改大小"
                @mousedown.stop="startMove(activeShot, i, $event)"
                @contextmenu="markMenu($event, activeShot, i)"
              >
                <span class="tlc-mark-tag">{{ tagOf(m) }}</span>
                <template v-for="corner in RESIZE_CORNERS" :key="corner">
                  <span
                    v-if="sel[activeShot.id] === i && !locked"
                    class="tlc-mark-handle"
                    :class="`is-${corner}`"
                    @mousedown.stop.prevent="startResize(activeShot, i, corner, $event)"
                  ></span>
                </template>
              </div>
              <div v-if="drawing && drawing.shotId === activeShot.id" class="tlc-mark is-draw" :style="markStyle(drawing)"></div>
            </div>
          </div>
          <p v-if="!marksOf(activeShot).length" class="tlc-board-empty">拖框圈点</p>
          </div>

          <div class="tlc-dlg-side">
          <div v-if="curMark(activeShot)" class="tlc-mark-edit">
            <div class="tlc-mark-row">
              <span class="tlc-edit-k">结构</span>
              <input
                class="tlc-compound-in"
                :value="curMark(activeShot).name"
                placeholder="化合物名（库 / 手填）"
                list="tlc-compound-datalist"
                :disabled="locked"
                @input="onName(activeShot, curMark(activeShot), $event)"
                @change="onResolve(activeShot, curMark(activeShot))"
              />
              <select class="tlc-compound-sel" :value="curMark(activeShot).compound_id == null ? '' : String(curMark(activeShot).compound_id)" :disabled="locked" @change="onPickCompound(activeShot, curMark(activeShot), $event)">
                <option value="">从化合物库选…</option>
                <option v-for="c in compoundOpts" :key="c.id" :value="String(c.id)">{{ c.code ? `${c.code} · ` : '' }}{{ c.name }}</option>
              </select>
              <img v-if="structUrl(curMark(activeShot))" :src="structUrl(curMark(activeShot))" class="tlc-struct-t" alt="" />
              <span class="tlc-struct-code">{{ compoundCode(curMark(activeShot)) }}</span>
              <button v-if="!locked" type="button" class="tlc-mark-del" title="删掉这一圈" @click="delMark(activeShot)">删掉这一圈</button>
            </div>
            <div class="tlc-mark-row">
              <span class="tlc-edit-k">产率</span>
              <input class="tlc-y-in" inputmode="decimal" :value="curMark(activeShot).yield ?? ''" placeholder="—" :disabled="locked" @input="onYield(activeShot, curMark(activeShot), $event)" />
              <span class="tlc-y-pct">%</span>
              <span class="tlc-edit-k tlc-edit-k2">归属</span>
              <select class="tlc-entry-sel" :value="curMark(activeShot).entry == null ? '' : String(curMark(activeShot).entry)" :disabled="locked" @change="onEntry(activeShot, curMark(activeShot), $event)">
                <option value="">{{ columns.length ? '整行（全部 Entry）' : '整条记录' }}</option>
                <option v-for="(col, ci) in columns" :key="ci" :value="String(ci)">{{ col }}</option>
              </select>
              <label class="tlc-main-lb">
                <input type="checkbox" :checked="!!curMark(activeShot).main" :disabled="locked" @change="onMain(activeShot, curMark(activeShot), $event)" />
                主化合物
              </label>
            </div>
            <div class="tlc-mark-row">
              <span class="tlc-edit-k">描述</span>
              <input
                class="tlc-desc-in"
                :value="curMark(activeShot).note || ''"
                placeholder="主产物 / 拖尾 / 副产物"
                :disabled="locked"
                @input="onNote(activeShot, curMark(activeShot), $event)"
              />
            </div>
          </div>

            <div v-if="marksOf(activeShot).length" class="tlc-callouts">
              <button
                v-for="(m, i) in marksOf(activeShot)"
                :key="i"
                type="button"
                class="tlc-callout"
                :class="{ 'is-sel': sel[activeShot.id] === i, 'is-main': m.main }"
                :data-tlc-i="i"
                @click="select(activeShot, i)"
                @contextmenu="markMenu($event, activeShot, i)"
              >
                <span class="tlc-callout-struct">
                  <img v-if="structUrl(m)" :src="structUrl(m)" alt="" />
                  <span v-else>—</span>
                </span>
                <span class="tlc-callout-body">
                  <span class="tlc-callout-name">{{ m.name || `点 ${i + 1}` }}</span>
                  <span class="tlc-callout-meta">产率 <b>{{ yieldText(m) || '—' }}</b></span>
                  <span v-if="m.note" class="tlc-callout-note">{{ m.note }}</span>
                </span>
              </button>
            </div>
          </div>

          <svg v-if="wireLines.length" class="tlc-wires" aria-hidden="true">
            <line
              v-for="(w, i) in wireLines"
              :key="i"
              class="tlc-wire"
              :class="{ 'is-sel': w.sel, 'is-main': w.main }"
              :x1="w.x1"
              :y1="w.y1"
              :x2="w.x2"
              :y2="w.y2"
            />
          </svg>
        </div>
      </div>

      <div class="tlc-dlg-foot">
        <span class="tlc-dlg-state">改动会自动保存</span>
        <AppButton @click="boardOpen = false" variant="primary">完成</AppButton>
      </div>
    </div>
  </AppModal>

  <datalist id="tlc-compound-datalist">
    <option v-for="c in compoundOpts" :key="`dl-${c.id}`" :value="c.name">{{ c.code }}</option>
  </datalist>
</template>
