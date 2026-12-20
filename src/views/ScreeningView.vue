<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from '../components/Icon.vue';
import AppModal from '../components/AppModal.vue';
import ExpPick from '../components/ExpPick.vue';
import ScreeningTable from '../components/ScreeningTable.vue';
import { api } from '../api.js';
import { sheetSchemeFmt, entryNameFmt } from '../lib/sheetprefs.js';
import { toast, confirm } from '../lib/feedback.js';
import { SOURCES, screeningSections, condModel, parseYieldInput } from '../lib/sctfields.js';
import { schemeParts } from '../lib/expScheme.js';
import { sctFootnotes } from '../lib/sctfootnotes.js';
import { entriesFromPicked } from '../lib/screenEntries.js';
import { entryName, entryLetter } from '../lib/entryname.js';
import { setPageMenu } from '../lib/pagemenu.js';
import {
  screeningRowLabel,
  openScreeningMenu,
  openScreeningRowMenu,
  openScreeningFieldMenu,
  openScreeningGroupMenu,
} from '../lib/sctmenu.js';
import DocGrip from '../components/DocGrip.vue';
import ScreeningNav from '../components/ScreeningNav.vue';

/**
 * 一张条件筛选表：行 = 自己挑的实验，列 = 一串「字段」。
 *
 * 每列可以设成**自动**（温度 / 投料 / 产率 / ee…，直接读记录，改了记录这边跟着变）
 * 或者**手动**（单元格自己填，比如「配体」「观察」）。表里只存「挑了哪些实验」+
 * 「手动列填了什么」+「列定义」，自动列一格都不存，所以永远不会跟记录脱节。
 */
const route = useRoute();
const router = useRouter();

const s = ref(null);
const rows = ref([]);
const loading = ref(true);
const saving = ref(false);
const pickOpen = ref(false);
const navRef = ref(null);
const tableRef = ref(null);
const titleEdit = ref(false);
const titleDraft = ref('');
const titleInput = ref(null);
const mergeOpen = ref(false);
const mergeList = ref([]);
const mergeId = ref(null);
const mergeBusy = ref(false);
const fnOpen = ref(false);
const fnDraft = ref({ std: { mark: '', text: '' }, yield: { mark: '', text: '' }, extra: [] });

const id = computed(() => Number(route.params.id));
const fields = computed(() => (Array.isArray(s.value?.vars) ? s.value.vars : []));
const ids = computed(() => rows.value.map((r) => r.exp_id));
const isManual = (f) => !f.source || f.source === 'manual';
/** 分节：没有 groups 的旧表 = 整张一个基准；有 groups 就每节一个基准（sctfields.screeningSections） */
const sections = computed(() => (s.value ? screeningSections(s.value, rows.value) : []));
const hasGroups = computed(() => sections.value.length > 1);
const groupName = (sec, i) => String(sec?.title || '').trim() || entryLetter(i).toUpperCase();
const sectionOfRow = (r) => sections.value.find((sec) => sec.rows.includes(r)) || null;

function setBaseRow(r) {
  if (!r || !s.value) return;
  const gs = Array.isArray(s.value.groups) ? s.value.groups : [];
  if (gs.length) {
    const g = gs.find((x) => String(x.id) === String(r.group));
    if (!g) return;
    g.base = { exp_id: r.exp_id, cond: r.cond ?? null };
  } else {
    s.value.base = { exp_id: r.exp_id, cond: r.cond ?? null };
  }
  save();
  void buildStandards();
}

function clearGroupBase(sec) {
  if (!s.value) return;
  const gs = Array.isArray(s.value.groups) ? s.value.groups : [];
  if (gs.length) {
    const g = gs.find((x) => String(x.id) === String(sec?.key));
    if (!g) return;
    g.base = { none: true };
  } else {
    s.value.base = { none: true };
  }
  save();
  void buildStandards();
}

function clearBase() {
  if (!s.value) return;
  const gs = Array.isArray(s.value.groups) ? s.value.groups : [];
  if (gs.length) gs.forEach((g) => { g.base = { none: true }; });
  else s.value.base = { none: true };
  save();
  void buildStandards();
}

/** silent=true：写操作后的重读，不切「正在打开…」——不然按 Enter 保存那一下整张表会消失、页面跳一下 */
async function load(silent = false) {
  if (!silent) loading.value = true;
  try {
    const d = await api.screening(id.value);
    s.value = d.screening;
    // 老表（字段还是纯字符串 / 没有 source）按手动列接住，别丢
    s.value.vars = (s.value.vars || []).map((f, i) =>
      typeof f === 'string' ? { key: `old${i}`, label: f, source: 'manual' } : { ...f, source: f.source || 'manual' }
    );
    const gs = Array.isArray(s.value.groups) ? s.value.groups : [];
    s.value.groups = gs;
    const gids = gs.map((g) => String(g.id));
    rows.value = (d.rows || []).map((r) => {
      const g = gs.length && gids.includes(String(r.group)) ? String(r.group) : gs.length ? gids[0] : '';
      return { ...r, group: g, cells: { ...(r.cells || {}) } };
    });
    void buildStandards();
  } finally {
    if (!silent) loading.value = false;
  }
}

onMounted(() => load());
watch(id, () => load());

/* 详情页的右键按目标给三套菜单：行（基准 / Entry 名 / 另起一组 / 移出）、
   列头（字段名 / 删列）、分组头（改分组名 / 基准 / 并入上一组）；其他空白 = 表级菜单。
   输入框和选中文字里的右键由 ContextMenu 先让给系统，轮不到这里。 */
function rowByKey(k) {
  return rows.value.find((r) => `${r.exp_id}:${r.cond ?? ''}` === k) || null;
}
const allBaseNone = computed(
  () => sections.value.length > 0 && sections.value.every((sec) => !sec.baseRow)
);
function groupedRowLabel(r) {
  const sec = sectionOfRow(r);
  const i = sections.value.indexOf(sec);
  const base = screeningRowLabel(r, rows.value.indexOf(r));
  return hasGroups.value ? `${groupName(sec, i)} · ${base}` : base;
}

function openRowMenu(ev, r) {
  const sec = sectionOfRow(r);
  const localIndex = sec ? sec.rows.indexOf(r) : -1;
  openScreeningRowMenu(ev, {
    isBase: !!sec && sec.baseRow === r,
    grouped: hasGroups.value,
    canRename: r.cond != null,
    canSplit: localIndex > 0,
    onBase: () => setBaseRow(r),
    onClearBase: () => clearGroupBase(sec),
    onRename: () => renameEntry(r),
    onFootnote: () => openRowFootnote(r),
    onSplit: () => splitGroupFromRow(r),
    onOpen: () => router.push(`/e/${r.exp_id}`),
    onRemove: () => removeRow(rows.value.indexOf(r)),
  });
}

function openGroupMenu(ev, sec) {
  const si = sections.value.indexOf(sec);
  openScreeningGroupMenu(ev, {
    rows: sec.rows,
    rowLabel: (r) => screeningRowLabel(r, rows.value.indexOf(r)),
    baseNone: !sec.baseRow,
    canMerge: si > 0,
    onBase: setBaseRow,
    onNoBase: () => clearGroupBase(sec),
    onRename: () => renameGroup(sec),
    onMerge: () => mergeGroupIntoPrev(sec),
  });
}

function openFieldMenu(ev, f) {
  openScreeningFieldMenu(ev, {
    onRename: () => renameField(f),
    onRemove: () => removeField(f),
  });
}

let offPageMenu = null;
onMounted(() => {
  offPageMenu = setPageMenu((ev) => {
    if (!s.value || !ev.target?.closest?.('.sct-detail-card')) return false;
    const t = ev.target;
    const tr = t.closest('tr[data-sct-row]');
    if (tr) {
      const r = rowByKey(tr.dataset.sctRow);
      if (r) {
        openRowMenu(ev, r);
        return;
      }
    }
    const gr = t.closest('tr[data-group-id]');
    if (gr) {
      const sec = sections.value.find((x) => x.key === gr.dataset.groupId);
      if (sec) {
        openGroupMenu(ev, sec);
        return;
      }
    }
    const th = t.closest('th[data-field]');
    if (th) {
      const f = fields.value.find((x) => x.key === th.dataset.field);
      if (f) {
        openFieldMenu(ev, f);
        return;
      }
    }
    const flatRows = sections.value.flatMap((sec) => sec.rows);
    openScreeningMenu(ev, {
      rows: flatRows,
      rowLabel: groupedRowLabel,
      baseNone: allBaseNone.value,
      hasGroups: hasGroups.value,
      onBase: setBaseRow,
      onNoBase: clearBase,
      onRename: renameScreen,
      onDelete: removeScreen,
      onUngroup: ungroupAll,
      onFootnotes: openFootnotes,
    });
  });
});
onBeforeUnmount(() => offPageMenu?.());

/* ---- 标准条件（每组一个基准的反应式）----
   有结构就照记录页那套拼一张；拼不出来（库里没底物 / 产物）就这一组不画，别影响别的组。 */
const stdSvgs = ref({});
let stdSeq = 0;
let cmpsCache = null;
async function buildStandards() {
  const seq = ++stdSeq;
  stdSvgs.value = {};
  if (!s.value) return;
  const jobs = screeningSections(s.value, rows.value).filter((sec) => sec.baseRow?.exp);
  if (!jobs.length) return;
  try {
    if (!cmpsCache) cmpsCache = await api.compounds();
    if (seq !== stdSeq) return;
    const { composeSchemeSvg } = await import('../lib/scheme.js');
    const out = {};
    for (const sec of jobs) {
      const row = sec.baseRow;
      try {
        // 基准要是条件组的一行，先把槽值（催化剂 / 配体 / 添加剂…）换进「标准条件」里
        const parts = schemeParts(condModel(row.exp, row.cond_value), cmpsCache);
        if (!parts.reactants.length || !parts.product) continue;
        // 不铺白底：这张图是直接贴在纸面上的，白底会把三线表托成一块方格
        out[sec.key] = await composeSchemeSvg({
          reactants: parts.reactants,
          reactantIds: parts.reactantIds,
          product: parts.product,
          productId: parts.productId,
          above: parts.above,
          below: parts.below,
          background: false,
          fmt: sheetSchemeFmt.fmt,
        });
      } catch {
        /* 这一组画不出来就不画，别的组照常 */
      }
      if (seq !== stdSeq) return;
    }
    if (seq === stdSeq) stdSvgs.value = out;
  } catch {
    /* 化合物库没读到 / 方案库拿不到：不画反应式 */
  }
}

let timer = 0;
function screeningPayload() {
  return {
    title: s.value.title,
    vars: fields.value,
    entries: rows.value.map((r) => ({
      exp_id: r.exp_id,
      cond: r.cond ?? null,
      cells: r.cells,
      ...(r.group ? { group: r.group } : {}),
    })),
    groups: Array.isArray(s.value.groups) ? s.value.groups : [],
    base: s.value.base ?? null,
    footnotes: s.value.footnotes ?? null,
  };
}
async function saveNow() {
  clearTimeout(timer);
  saving.value = true;
  try {
    await api.saveScreening(id.value, screeningPayload());
  } catch (e) {
    toast(e.message || '保存失败', 'err');
  } finally {
    saving.value = false;
  }
}
/** 改一下就存（防抖 600ms）：这张表就几行，别让用户找保存按钮 */
function save() {
  clearTimeout(timer);
  saving.value = true;
  timer = setTimeout(saveNow, 600);
}

/* ---- 行 ---- */
async function addRows(picked) {
  pickOpen.value = false;
  // 有条件组的记录按条件展开（一行一个条件）；已经在这张表里的（同一条记录 + 同一个条件）跳过
  const entries = await entriesFromPicked(picked);
  const gs = Array.isArray(s.value.groups) ? s.value.groups : [];
  const target = gs.length ? String(gs[gs.length - 1].id) : '';
  let added = 0;
  for (const e of entries) {
    if (rows.value.some((r) => r.exp_id === e.exp_id && (r.cond ?? null) === (e.cond ?? null))) continue;
    rows.value.push({ ...e, exp: null, group: target });
    added += 1;
  }
  if (!added) return;
  await saveNow();
  await load(true);
}

/** 把另一张筛选表整张并进来：原有行不动，来源的每个分组成为一个新小节（基准也跟着带过来）；重复行跳过。 */
async function openMerge(preselect) {
  mergeOpen.value = true;
  mergeList.value = [];
  if (Number.isFinite(Number(preselect))) mergeId.value = Number(preselect);
  try {
    const list = await api.screenings(s.value?.project || '');
    mergeList.value = (Array.isArray(list) ? list : list?.items || []).filter((t) => Number(t.id) !== Number(id.value));
    if (!mergeList.value.some((t) => Number(t.id) === Number(mergeId.value))) mergeId.value = mergeList.value[0]?.id ?? null;
  } catch (e) {
    toast(e.message || '读不到筛选表', 'err');
  }
}

async function doMerge() {
  if (mergeBusy.value) return;
  const sid = Number(mergeId.value);
  if (!sid) return toast('先选一张筛选表', 'err');
  mergeBusy.value = true;
  try {
    const src = await api.screening(sid);
    const srcSections = screeningSections(src.screening, src.rows || []);
    const keyOf = (r) => `${r.exp_id}:${r.cond ?? ''}`;
    const seen = new Set(rows.value.map(keyOf));
    const newGroups = [];
    const newRows = [];
    let skipped = 0;
    for (const sec of srcSections) {
      const fresh = sec.rows.filter((r) => !seen.has(keyOf(r)));
      skipped += sec.rows.length - fresh.length;
      if (!fresh.length) continue;
      const gid = newGroupId();
      let base = null;
      if (sec.base?.none) base = { none: true };
      else if (sec.baseRow && fresh.includes(sec.baseRow)) {
        base = { exp_id: sec.baseRow.exp_id, cond: sec.baseRow.cond ?? null };
      }
      newGroups.push({ id: gid, title: sec.title || '', base });
      for (const r of fresh) {
        seen.add(keyOf(r));
        newRows.push({ ...r, group: gid });
      }
    }
    if (!newRows.length) {
      mergeOpen.value = false;
      return toast(skipped ? `没有新行（${skipped} 行重复）` : '来源表是空的');
    }
    const hadGroups = Array.isArray(s.value.groups) && s.value.groups.length > 0;
    if (!hadGroups) {
      // 原来是一张整表的：先把原有行收成 A 节（基准照旧），来源的分组接在后面
      const g0 = { id: newGroupId(), title: '', base: s.value.base ?? null };
      rows.value.forEach((r) => { if (!r.group) r.group = g0.id; });
      s.value.groups = [g0, ...newGroups];
    } else {
      s.value.groups = [...s.value.groups, ...newGroups];
    }
    rows.value.push(...newRows);
    mergeOpen.value = false;
    await saveNow();
    await load(true);
    toast(`已合并：新增 ${newRows.length} 行，跳过 ${skipped} 行重复`);
  } catch (e) {
    toast(e.message || '合并失败', 'err');
  } finally {
    mergeBusy.value = false;
  }
}

function removeRow(i) {
  const r = rows.value[i];
  if (!r) return;
  rows.value.splice(i, 1);
  const gs = Array.isArray(s.value?.groups) ? s.value.groups : [];
  if (gs.length && !rows.value.some((x) => x.group === r.group)) {
    s.value.groups = gs.filter((g) => String(g.id) !== String(r.group));
  }
  save();
  void buildStandards();
}

const rkey = (r) => `${r.exp_id}:${r.cond ?? ''}`;

/** 排序前把「没设/default = 第一行」的基准固定到当前那一行，排序后基准不跟着跑 */
function pinDefaultBases() {
  for (const sec of sections.value) {
    if (!sec.baseRow || sec.base != null) continue;
    const b = { exp_id: sec.baseRow.exp_id, cond: sec.baseRow.cond ?? null };
    if (Array.isArray(s.value.groups) && s.value.groups.length) {
      const g = s.value.groups.find((x) => String(x.id) === String(sec.key));
      if (g) g.base = b;
    } else {
      s.value.base = b;
    }
  }
}

/** 拖 Entry 列排序：目标在同组就只换顺序；拖到别组行上就归到那组。空掉的组顺手清掉。 */
function reorderRow({ from, to, after }) {
  const fi = rows.value.findIndex((r) => rkey(r) === from);
  const target = rows.value.find((r) => rkey(r) === to);
  if (fi < 0 || !target) return;
  pinDefaultBases();
  const [item] = rows.value.splice(fi, 1);
  const ti = rows.value.indexOf(target);
  if (ti < 0) {
    rows.value.splice(fi, 0, item);
    return;
  }
  if (item.group !== target.group) item.group = target.group;
  rows.value.splice(after ? ti + 1 : ti, 0, item);
  const gs = Array.isArray(s.value.groups) ? s.value.groups : [];
  if (gs.length) {
    const live = new Set(rows.value.map((r) => String(r.group)));
    const kept = gs.filter((g) => live.has(String(g.id)));
    if (kept.length !== gs.length) s.value.groups = kept;
  }
  save();
  void buildStandards();
}

/** 筛选表 Yield 列直接填 → 写回那条记录 / 那个条件的 yield_pct，再重新拉一遍这张表 */
async function setYield(r, raw, fkey) {
  if (!r || !fkey) return;
  const p = parseYieldInput(raw);
  if (p.kind === 'invalid') {
    toast('产率填数字，或 ND / NR / Trace', 'err');
    await load(true);
    return;
  }
  try {
    const hadText = !!(r.cells && r.cells[fkey]);
    if (p.kind === 'text') {
      if (!r.cells) r.cells = {};
      r.cells[fkey] = p.text;       // 筛选表里的文字产率：挂在这条 entry 的 cells 上
      await saveNow();
    } else if (hadText) {
      delete r.cells[fkey];         // 改回数字 / 清空 → 撤掉文字覆盖
      await saveNow();
    }
    const v = p.kind === 'number' ? p.value : null;
    if (r.cond != null) {
      const e = await api.experiment(r.exp_id);
      const cs = Array.isArray(e.conds) ? e.conds : [];
      if (!cs[r.cond]) return;
      cs[r.cond] = { ...cs[r.cond], yield_pct: v };
      await api.saveExperiment(r.exp_id, { conds: cs });
    } else {
      await api.saveExperiment(r.exp_id, { yield_pct: v });
    }
    await load(true);
  } catch (e) {
    toast(e.message || '产率保存失败', 'err');
  }
}

/** 改条件行的 Entry 名（存在那条记录的 conds[i].label；清空 = 用默认名） */
function renameEntry(r) {
  tableRef.value?.beginEntryRename(r);
}
async function applyEntryRename(r, label) {
  if (!r || r.cond == null) return;
  try {
    const e = await api.experiment(r.exp_id);
    const cs = Array.isArray(e.conds) ? e.conds : [];
    if (!cs[r.cond]) return;
    cs[r.cond] = { ...cs[r.cond], label: String(label ?? '').trim() };
    await api.saveExperiment(r.exp_id, { conds: cs });
    await load(true);
  } catch (e) {
    toast(e.message || 'Entry 名保存失败', 'err');
  }
}

let groupSeq = 0;
function newGroupId() {
  const gs = Array.isArray(s.value?.groups) ? s.value.groups : [];
  let id = '';
  do {
    id = `g${Date.now().toString(36)}${(groupSeq++).toString(36)}`;
  } while (gs.some((g) => String(g.id) === id));
  return id;
}

/** 从这一行起（到本组末尾）另起一个子表；新组的第一行就是它的基准 */
function splitGroupFromRow(r) {
  if (!r || !s.value) return;
  let gs = s.value.groups;
  if (!Array.isArray(gs) || !gs.length) {
    const gid = newGroupId();
    s.value.groups = gs = [{ id: gid, title: '', base: s.value.base ?? null }];
    rows.value.forEach((x) => { x.group = gid; });
  }
  const g = gs.find((x) => String(x.id) === String(r.group));
  if (!g) return;
  const sec = sections.value.find((x) => x.key === String(g.id));
  const at = sec ? sec.rows.indexOf(r) : -1;
  if (at <= 0) return;
  const nid = newGroupId();
  for (const x of sec.rows.slice(at)) x.group = nid;
  gs.splice(gs.indexOf(g) + 1, 0, { id: nid, title: '', base: null });
  save();
  void buildStandards();
}

function mergeGroupIntoPrev(sec) {
  const gs = Array.isArray(s.value?.groups) ? s.value.groups : [];
  const i = gs.findIndex((g) => String(g.id) === String(sec?.key));
  if (i <= 0) return;
  const prev = gs[i - 1];
  for (const r of sec.rows) r.group = String(prev.id);
  gs.splice(i, 1);
  save();
  void buildStandards();
}

function renameGroup(sec) {
  tableRef.value?.beginGroupRename(sec);
}
function applyGroupRename(sec, title) {
  if (!sec || !s.value) return;
  const g = (s.value.groups || []).find((x) => String(x.id) === String(sec.key));
  if (!g) return;
  g.title = String(title ?? '').trim();
  save();
}

/** 脚注：标准条件 / 产率·选择性两个固定引用 + 可以自己添加的脚注；默认文字来自 sctfootnotes。 */
let fnExtraSeq = 0;
function openFootnotes() {
  const f = sctFootnotes(s.value?.footnotes, hasGroups.value);
  fnDraft.value = { std: { ...f.std }, yield: { ...f.yield }, extra: f.extra.map((e) => ({ ...e })) };
  fnOpen.value = true;
}
function nextFnMark(list) {
  const used = new Set();
  for (const x of list) {
    for (const m of String(x?.mark || '').toLowerCase().match(/[a-z]/g) || []) used.add(m);
  }
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(97 + i);
    if (!used.has(c)) return c;
  }
  return '';
}
function newFnExtra(mark, text, row = '') {
  return { id: `fn${Date.now().toString(36)}${fnExtraSeq++}`, mark, text, row };
}
function addFnExtra(row = '') {
  const ch = nextFnMark([fnDraft.value.std, fnDraft.value.yield, ...fnDraft.value.extra]);
  fnDraft.value.extra.push(newFnExtra(ch ? `[${ch}]` : '', '', row));
}
const fnRowOptions = computed(() => rows.value.map((r, i) => ({ key: rkey(r), label: screeningRowLabel(r, i) })));
/** 行右键「给这一行加脚注」：在已开的脚注草稿里加一条，位置直接预选这一行 */
function openRowFootnote(r) {
  openFootnotes();
  addFnExtra(rkey(r));
}
/** 双击 Entry 数字：不弹窗，直接给这一行挂下一个字母角标；文字到表下双击它写 */
function quickAddRowFootnote(r) {
  if (!s.value) return;
  const f = sctFootnotes(s.value.footnotes, hasGroups.value);
  const ch = nextFnMark([f.std, f.yield, ...f.extra]);
  if (!ch) return toast('脚注字母已经用完了', 'err');
  f.extra.push(newFnExtra(`[${ch}]`, '', rkey(r)));
  s.value.footnotes = {
    std: { ...f.std },
    yield: { ...f.yield },
    extra: f.extra.map((e) => ({ ...e })),
  };
  save();
}
function removeFnExtra(id) {
  fnDraft.value.extra = fnDraft.value.extra.filter((e) => e.id !== id);
}
/** 表下脚注文字双击就地改完 → 写回 s.footnotes（std / yield / extra 的 text） */
function applyFootnoteText(key, text) {
  if (!s.value) return;
  const f = sctFootnotes(s.value.footnotes, hasGroups.value);
  if (key === 'std') f.std.text = text;
  else if (key === 'yield') f.yield.text = text;
  else {
    const x = f.extra.find((e) => String(e.id) === String(key));
    if (!x) return;
    x.text = text;
  }
  s.value.footnotes = {
    std: { ...f.std },
    yield: { ...f.yield },
    extra: f.extra.map((e) => ({ ...e })),
  };
  save();
}

function saveFootnotes() {
  const d = fnDraft.value;
  s.value.footnotes = {
    std: { mark: String(d.std.mark ?? '').trim(), text: String(d.std.text ?? '').trim() },
    yield: { mark: String(d.yield.mark ?? '').trim(), text: String(d.yield.text ?? '').trim() },
    extra: (d.extra || [])
      .map((e) => ({ id: String(e.id || ''), mark: String(e.mark ?? '').trim(), text: String(e.text ?? '').trim(), row: String(e.row || '') }))
      .filter((e) => e.mark || e.text),
  };
  fnOpen.value = false;
  save();
}

async function ungroupAll() {
  const gs = Array.isArray(s.value?.groups) ? s.value.groups : [];
  if (!gs.length) return;
  const ok = await confirm({
    title: '取消全部分组？',
    body: '所有行合回一张表，只保留第一组的基准。',
    confirmText: '取消分组',
  });
  if (!ok) return;
  s.value.base = gs[0]?.base ?? null;
  s.value.groups = [];
  rows.value.forEach((r) => { r.group = ''; });
  save();
  void buildStandards();
}

/* ---- 字段 ---- */
const fieldOpen = ref(false);
const newLabel = ref('');
const newSource = ref('manual');

function openField() {
  newLabel.value = '';
  newSource.value = 'manual';
  fieldOpen.value = true;
}

function confirmField() {
  const label = newLabel.value.trim();
  if (!label) return toast('字段名不能为空', 'err');
  const key = `f${Date.now().toString(36)}`;
  s.value.vars = [...fields.value, { key, label, source: newSource.value, num: newSource.value === 'yield' }];
  fieldOpen.value = false;
  save();
}

function renameField(f) {
  tableRef.value?.beginFieldRename(f);
}
function applyFieldRename(f, label) {
  const v = String(label ?? '').trim();
  if (!v) return;
  s.value.vars = fields.value.map((x) => (x.key === f.key ? { ...x, label: v, labelCustom: true } : x));
  save();
}

function removeField(f) {
  s.value.vars = fields.value.filter((x) => x.key !== f.key);
  for (const r of rows.value) delete r.cells[f.key];
  save();
}

function renameScreen() {
  titleDraft.value = s.value.title || '';
  titleEdit.value = true;
  nextTick(() => {
    titleInput.value?.focus();
    titleInput.value?.select?.();
  });
}
function cancelScreenRename() {
  titleEdit.value = false;
}
function commitScreenRename() {
  if (!titleEdit.value) return;
  const title = String(titleDraft.value || '').trim();
  titleEdit.value = false;
  if (!title || title === s.value.title) return;
  s.value.title = title;
  save();
  setTimeout(() => navRef.value?.load?.(), 800);
}

async function removeScreen() {
  const ok = await confirm({
    title: `删掉「${s.value.title}」？`,
    body: '只是这张表没了，记录本身不受影响。',
    confirmText: '删掉',
    danger: true,
  });
  if (!ok) return;
  await api.deleteScreening(id.value);
  router.push('/screenings');
}

/** 左侧栏右键「合并到当前表…」→ 开合并弹窗并预先选中那张来源表 */
function onNavMerge(sid) {
  void openMerge(Number(sid));
}

/** 左侧栏的右键菜单改了当前这张（基准 / 表名 / 删除）→ 这边也跟着重读，别让内存里还是旧值 */
function onNavChanged(p) {
  if (!p || Number(p.id) !== Number(id.value)) return;
  if (p.action === 'deleted') {
    router.replace('/screenings');
    return;
  }
  void load(true);
}

</script>

<template>
  <div class="panes sct-panes">
    <ScreeningNav :active-id="id" ref="navRef" @changed="onNavChanged" @merge-request="onNavMerge" @footnotes="openFootnotes" />
    <div class="single">
    <div class="inner">
      <DocGrip />
      <div v-if="loading" class="empty-note">正在打开…</div>
      <template v-else-if="s">
        <div class="page-card sct-detail-card">
        <div class="scr-head">
          <input
            v-if="titleEdit"
            ref="titleInput"
            v-model="titleDraft"
            :size="Math.max(4, [...titleDraft].length + 1)"
            class="page-title scr-title-input"
            aria-label="表名"
            @keydown.enter.prevent.stop="commitScreenRename"
            @keydown.esc.prevent.stop="cancelScreenRename"
            @blur="commitScreenRename"
          />
          <h1 v-else class="page-title" title="双击改名" @dblclick="renameScreen">{{ s.title }}</h1>
          <button class="btn btn-sm btn-ghost" @click="renameScreen"><Icon name="edit" :size="12" /> 改名</button>
          <span class="spacer" />
          <span class="scr-save">{{ saving ? '保存中…' : '已保存' }}</span>
          <button class="btn btn-sm btn-ghost" @click="openField"><Icon name="plus" :size="12" /> 加字段</button>
          <button class="btn btn-sm btn-ghost" @click="pickOpen = true"><Icon name="plus" :size="12" /> 加实验</button>
          <button class="btn btn-sm btn-ghost" :disabled="mergeBusy" @click="openMerge"><Icon name="compare" :size="12" /> 合并表</button>
          <button class="btn btn-sm btn-ghost" @click="openFootnotes"><Icon name="edit" :size="12" /> 脚注</button>
          <button class="btn btn-sm btn-ghost scr-del" @click="removeScreen"><Icon name="trash" :size="12" /> 删表</button>
        </div>
        <div v-if="!rows.length" class="empty-note">空表。点「加实验」添加行。</div>

        <template v-else>
          <!-- 能画出结构就把基准条件的式子画出来（箭头上下已经写着试剂 / 溶剂 / 温度），画不出来退回一行字 -->
          <ScreeningTable
            ref="tableRef"
            :screening="s"
            :rows="rows"
            :schemes="stdSvgs"
            editable
            @open="(r) => router.push(`/e/${r.exp_id}`)"
            @change="save()"
            @rename-field="applyFieldRename"
            @remove-field="removeField"
            @remove-row="removeRow"
            @yield="setYield"
            @reorder-row="reorderRow"
            @rename-group="applyGroupRename"
            @rename-entry="applyEntryRename"
            @edit-footnote="applyFootnoteText"
            @open-footnotes="openFootnotes"
            @add-row-footnote="quickAddRowFootnote"
          />
        </template>
        </div>
      </template>
      <div v-else class="empty-note">这张筛选表不存在。</div>
    </div>

    <ExpPick :model-value="pickOpen" :exclude="ids" title="挑几条实验加进这张表" @close="pickOpen = false" @confirm="addRows" />

    <AppModal
      :model-value="fieldOpen"
      title="加一个字段"
      confirm-text="加"
      width="440px"
      @close="fieldOpen = false"
      @confirm="confirmField"
    >
      <div class="sct-form">
        <label class="sct-form-label">字段名</label>
        <input v-model="newLabel" class="input" placeholder="比如：配体、添加剂、观察" @keyup.enter="confirmField" />
      </div>
      <div class="sct-form">
        <label class="sct-form-label">内容</label>
        <div class="sct-src">
          <button
            v-for="opt in [{ key: 'manual', label: '手动填写' }, ...SOURCES]"
            :key="opt.key"
            type="button"
            class="sct-src-chip"
            :class="{ 'is-on': newSource === opt.key }"
            @click="newSource = opt.key"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </AppModal>
    <AppModal
      :model-value="mergeOpen"
      title="合并另一张筛选表"
      confirm-text="合并"
      width="460px"
      :show-confirm="mergeList.length > 0"
      @close="mergeOpen = false"
      @confirm="doMerge"
    >
      <div v-if="mergeList.length" class="sct-merge-list">
        <label
          v-for="t in mergeList"
          :key="t.id"
          class="sct-merge-opt"
          :class="{ 'is-on': Number(mergeId) === Number(t.id) }"
        >
          <input v-model="mergeId" type="radio" name="sct-merge" :value="t.id" />
          <span class="sct-merge-t">{{ t.title || '未命名条件筛选' }}</span>
          <span class="sct-merge-n">{{ t.entryCount }} 条</span>
        </label>
      </div>
      <p v-else class="empty-note">没有其他筛选表。</p>
    </AppModal>
    <AppModal
      :model-value="fnOpen"
      title="脚注"
      confirm-text="保存"
      width="760px"
      @close="fnOpen = false"
      @confirm="saveFootnotes"
    >
      <div class="sct-fn-edit">
        <div class="sct-fn-row">
          <span class="sct-fn-k">标准条件</span>
          <input v-model="fnDraft.std.mark" class="input sct-fn-mark" placeholder="[a]" aria-label="标准条件角标" />
          <textarea v-model="fnDraft.std.text" class="input sct-fn-text" rows="2" aria-label="标准条件脚注说明" />
        </div>
        <div class="sct-fn-row">
          <span class="sct-fn-k">产率 / 选择性</span>
          <input v-model="fnDraft.yield.mark" class="input sct-fn-mark" placeholder="[b]" aria-label="产率选择性角标" />
          <textarea v-model="fnDraft.yield.text" class="input sct-fn-text" rows="2" aria-label="产率选择性脚注说明" />
        </div>
        <div v-for="(ef, i) in fnDraft.extra" :key="ef.id" class="sct-fn-row">
          <span class="sct-fn-k">脚注 {{ i + 1 }}</span>
          <input v-model="ef.mark" class="input sct-fn-mark" placeholder="[c]" :aria-label="`补充脚注${i + 1}角标`" />
          <textarea v-model="ef.text" class="input sct-fn-text" rows="2" :aria-label="`补充脚注${i + 1}说明`" />
          <select v-model="ef.row" class="input sct-fn-anchor" :aria-label="`补充脚注${i + 1}位置`" title="这条脚注标到哪一行">
            <option value="">通用（不绑行）</option>
            <option v-for="opt in fnRowOptions" :key="opt.key" :value="opt.key">{{ opt.label }}</option>
          </select>
          <button type="button" class="sct-fn-del" @click="removeFnExtra(ef.id)">删除</button>
        </div>
        <div class="sct-fn-addrow">
          <button type="button" class="btn btn-sm btn-ghost" @click="addFnExtra()">＋ 添加脚注</button>
        </div>
        <p class="sct-fn-hint">在单元格文字里写 ^{[c]} 可在文字右上角标出该角标。</p>
      </div>
    </AppModal>
    </div>
  </div>
</template>
