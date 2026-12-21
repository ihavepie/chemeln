<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import Icon from './Icon.vue';
import AppModal from './AppModal.vue';
import { toast, confirm as confirmDialog } from '../lib/feedback.js';
import { api } from '../api.js';
import { applyNumeric } from '../lib/numinput.js';
import { ROLES, ROLE_ALIAS, ROLE_EN, amountDecimals, amountText, derive, eqLabel, eqNum, mwText as mwFmt, normalizeEqInput, num, parseMwCell, roleTone, round, rowKind, saneDensity, setAmountDecimals, setVolumeDecimals, totals, variantText, vesselHint, volText, volumeDecimals } from '../lib/reagent.js';
import { uiSetIfChanged } from '../lib/uiprefs.js';
import { compoundDict, reagentDict, store } from '../store.js';
import { isCasLike, nameInfo } from '../lib/lookup.js';
import { analyzeSmiles } from '../lib/chem.js';
import { markPopupOpen, ignoreOutsideClick } from '../lib/popguard.js';

const props = defineProps({
  model: { type: Object, required: true },
  notify: { type: Function, required: true },
  locked: { type: Boolean, default: false },
  /** 每个变量槽在条件组里有几个候选：`{Cat: 3}` —— 变量行后面显示「N 个候选」 */
  varCounts: { type: Object, default: () => ({}) },
  /** 每个变量槽的候选名单（按条件组顺序）：`{Cat: ['Pd(OPiv)2','dppe']}` —— 变量行那格显示摘要 */
  varCandidates: { type: Object, default: () => ({}) },
  // 变量行「挪下去」：开了变量块的时候，标成变量的那几行不在投料表里显示（值在下面的变量行里）
  dropVarRows: { type: Boolean, default: false },
  /** 说明格那颗「核对」要不要出现（设置页按记录类型配的功能开关） */
  showCheck: { type: Boolean, default: true },
});
const emit = defineEmits(['recipe', 'promote-var', 'focus-var', 'var-toggled']);

const roleMenuFor = ref(-1);

/* 化合物库：输名字时给带结构缩略图的候选，链上了则悬停看结构 */
const cmpInfo = ref(new Map());
const picker = reactive({ open: false, row: null, items: [], index: 0, q: '', updatedAt: 0 });
const preview = reactive({ open: false, row: null, pinned: false });
/* 没挂库里化合物、但想看看它长什么样的行（LDA / BnBr / THF 这些）：双击名字格时按名字去
   PubChem 查 SMILES，再用 lib/chem.js 在本地画一张。查过的不再重复查（内存缓存）。 */
const extPreview = reactive({ row: null, loading: false, info: null, svg: '', error: '' });
const extCache = new Map();

/** 查回来的 MW 跟这一行填的差超过 5% 就不算可信（名字查结构最常踩的就是撞同义词） */
const extMwMismatch = (r) => {
  const got = Number(extPreview.info && extPreview.info.mw);
  const want = Number(r && r.mw);
  if (!got || !want) return false;
  return Math.abs(got - want) > want * 0.05;
};

const svgDataUri = (svg) =>
  `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(String(svg || ''))))}`;

/* 双击「试剂」格：弹窗里搜化合物库（比长下拉好翻） */
const browse = reactive({ open: false, row: null, q: '', items: [], index: 0, updatedAt: 0 });
let browseTimer = null;

async function openBrowse(r) {
  markPopupOpen();
  browse.row = r;
  browse.q = '';
  browse.index = 0;
  browse.open = true;
  try {
    const items = await api.compounds({});
    mergeCompounds(items);
    browse.items = items.slice(0, 30);
    browse.updatedAt = Date.now();
  } catch {
    browse.items = [];
  }
}

function browseClose() {
  browse.open = false;
  browse.row = null;
  browse.items = [];
  browse.q = '';
}

function onBrowseInput() {
  clearTimeout(browseTimer);
  browseTimer = setTimeout(async () => {
    try {
      const items = await api.compounds({ q: browse.q.trim() });
      mergeCompounds(items);
      browse.items = items.slice(0, 30);
      browse.index = 0;
      browse.updatedAt = Date.now();
    } catch {
      browse.items = [];
    }
  }, 160);
}

/** 行内候选里用鼠标点：列表刚刷新过（可能只是手抖点到）就不响应 */
function pickInline(r, c) {
  if (tooSoon(picker.updatedAt)) return;
  if (c._dict) return applyDict(r, c);
  applyCompound(r, c);
}

/** 从「用过的试剂」里选：只填名字和 MW/浓度，不建化合物关联 */
function applyDict(r, d) {
  r.name = d.name || '';
  if (!String(r.mwText || '').trim()) {
    if (num(d.conc)) r.mwText = `${round(d.conc, 2)}M`;
    else if (num(d.mw) !== null) r.mwText = Number(d.mw).toFixed(2);
    if (String(r.mwText || '').trim()) onMw(r);
  }
  // 词库里记着的组分 / 密度也一起带出来（密度只给溶剂，固体带密度会算出 µL）
  if (d.role && (!r.role || r.role === '试剂')) r.role = d.role;
  if (d.solid) r.solid = 1;                       // 词库标成固体的（TsCl 这类）不按密度折体积
  if (!d.solid && num(r.density) === null && r.role === '溶剂' && saneDensity(d.density)) r.density = saneDensity(d.density);
  pickerClose();
  props.notify();
}

function browsePick(c) {
  if (!browse.row) return;
  if (tooSoon(browse.updatedAt)) return;
  applyCompound(browse.row, c);
  browseClose();
}

function browseKey(ev) {
  if (!browse.items.length) return;
  if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    browse.index = (browse.index + 1) % browse.items.length;
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    browse.index = (browse.index - 1 + browse.items.length) % browse.items.length;
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    browsePick(browse.items[browse.index]);
  }
}
let pickerTimer = null;

function mergeCompounds(list) {
  const m = new Map(cmpInfo.value);
  for (const c of list || []) if (c && c.id) m.set(Number(c.id), c);
  cmpInfo.value = m;
}

watch(compoundDict, (list) => mergeCompounds(list), { immediate: true });

const cmpById = (id) => cmpInfo.value.get(Number(id)) || null;


function pickerClose() {
  picker.open = false;
  picker.row = null;
  picker.items = [];
  picker.index = 0;
}

/** 列表刚刚刷新过（用户可能只是想点一下）时，短暂忽略点击 */
const tooSoon = (t) => Date.now() - t < 220;

/** 化合物库之外的「用过的试剂」：库里搜不到的临时试剂，靠这份词典下次还能带出 MW */
function dictHits(q) {
  const k = String(q || '').trim().toLowerCase();
  if (!k) return [];
  return reagentDict()
    .filter((d) => d && (
      String(d.name || '').toLowerCase().includes(k)
      || String(d.full_name || '').toLowerCase().includes(k)
      || String(d.cas || '').toLowerCase().includes(k)
    ))
    .map((d) => ({ _dict: true, name: d.name, mw: d.mw, conc: d.conc, density: d.density, role: d.role, solid: d.solid }));
}

async function pickerSearch(q) {
  let items = [];
  try {
    items = await api.compounds({ q });
    mergeCompounds(items);
  } catch {
    items = [];
  }
  // 化合物库优先，后面补上词典里那些「只在这本记录里出现过」的试剂
  const names = new Set(items.map((c) => String(c.name || '').trim().toLowerCase()));
  const extra = dictHits(q).filter((d) => !names.has(d.name.trim().toLowerCase()));
  picker.items = items.slice(0, 8).concat(extra).slice(0, 8);
  picker.index = 0;
  picker.updatedAt = Date.now();
  markPopupOpen();
  picker.open = true;
}

/** 化合物库里的类型 → 投料表的组分（底物行固定是底物） */
const KIND_TO_ROLE = { 底物: '底物', 催化剂: '催化剂', 配体: '配体', 中间体: '试剂', 产物: '试剂' };

function applyCompound(r, c) {
  r.compound_id = c.id;
  r.name = c.name || c.code || '';
  const role = KIND_TO_ROLE[c.kind];
  if (role && !isBaseRow(r)) r.role = role;
  // 明确选了哪个化合物，分子量就按它的来（同名化合物分子量可能不一样；
  // 手填过 MW 的不动）。以前这里只在 mwText 为空时才填，换同名化合物 MW 不变。
  if (!r._mwManual && c.mw) {
    r.mwText = Number(c.mw).toFixed(2);
    onMw(r);
  }
  r._looked = '';       // 换了化合物，下次「按名字查」重新查
  r._miss = false;
  mergeCompounds([c]);
  pickerClose();
  props.notify();
}

/** 把这一行引用的化合物解绑：名字、结构、MW 一起清掉，行本身留着。
    只清空输入框的话 compound_id 还在，点一下那格照样弹出原来那张结构卡。 */
function unlinkCompound(r) {
  if (!r.compound_id) return;
  const c = cmpById(r.compound_id);
  const same = (a, b) => {
    const x = String(a || '').trim().toLowerCase();
    return !!x && x === String(b || '').trim().toLowerCase();
  };
  // 名字是跟着化合物带进来的才一起清；自己改过的名字留着
  if (c && (same(r.name, c.name) || same(r.name, c.code))) r.name = '';
  delete r.compound_id;
  // MW 是化合物的，用量是拿 MW 算出来的 —— 都跟着作废；当量、mmol 保留
  r.mwText = '';
  r.mw = null;
  r.conc = null;
  r.mass_mg = null;
  r.volume_ul = null;
  r.amountText = '';
  unpinPreview();
  props.notify();
}

/** 点一下那一格才显示结构：不跟随鼠标，不会扫过就乱弹 */
async function pinPreview(r) {
  if (!r.compound_id) {
    unpinPreview();          // 点到没挂库的行：把上一张结构卡收掉
    return;
  }
  // `compoundDict` 是**按当前课题过滤**的（共用课题 / 别的课题的化合物不在里面）。
  // 记录里挂别课题的化合物很常见，查不到就按 id 补拉一次，否则结构卡永远弹不出来（用户报过）。
  if (!cmpById(r.compound_id)) {
    try {
      const c = await api.compound(r.compound_id);
      if (!c || !c.id) {
        unpinPreview();
        return;
      }
      mergeCompounds([c]);
    } catch {
      unpinPreview();
      return;
    }
  }
  // 记的是「哪一行」而不是「哪个化合物」——两行挂同一个化合物时只弹一行
  markPopupOpen();
  preview.row = r;
  preview.pinned = true;
  preview.open = true;
}

/**
 * 双击名字格 = 弹结构卡。但在 `<input>` 上双击浏览器会顺手选中一个词（看着像整行被选中了），
 * 所以先把光标折叠到末尾、再清一次 window 选中，才弹卡。
 */
function onNameCellDblClick(r, ev) {
  const el = ev.target
  try {
    if (el && el.tagName === 'INPUT' && typeof el.setSelectionRange === 'function') {
      const end = String(el.value || '').length
      el.setSelectionRange(end, end)
    }
  } catch {
    /* 不是文本控件就算了 */
  }
  try {
    window.getSelection?.()?.removeAllRanges?.()
  } catch {
    /* 同上 */
  }
  if (r.compound_id) pinPreview(r);
  else pinExternalPreview(r);
}

/**
 * 没挂库里化合物的行（LDA / BnBr / THF…）：按名字联网查一次，拿到 SMILES 就在本地画结构。
 * 为什么不用 PubChem 那张图：那张是它的排版、跟本项目的观感两套；用 SMILES 本地画更统一。
 */
async function pinExternalPreview(r) {
  const name = String(r.name || '').trim();
  if (!name) {
    unpinPreview();
    return;
  }
  markPopupOpen();
  preview.row = r;
  preview.pinned = true;
  preview.open = true;
  extPreview.row = r;
  const key = name.toLowerCase();
  const hit = extCache.get(key);
  if (hit) {
    Object.assign(extPreview, hit);
    return;
  }
  Object.assign(extPreview, { loading: true, info: null, svg: '', error: '' });
  try {
    const info = await api.lookup({ q: name });
    let svg = '';
    if (info && info.smiles) {
      const parsed = await analyzeSmiles(info.smiles);
      svg = (parsed && parsed.svg) || '';
    }
    const got = { loading: false, info, svg, error: svg ? '' : info && info.found ? '查到了，但没拿到结构式' : '没查到（要联网）' };
    extCache.set(key, got);
    if (extPreview.row === r) Object.assign(extPreview, got);
  } catch (e) {
    const got = { loading: false, info: null, svg: '', error: '查不到（' + String(e.message || e).slice(0, 40) + '）' };
    extCache.set(key, got);
    if (extPreview.row === r) Object.assign(extPreview, got);
  }
}

/** 点这一格才显示结构卡；点在输入框、按钮、已经弹出的卡上不算（以前点进名字框也会弹一张，把下面的行挡住） */
function onNameCellClick(r, ev) {
  if (ev.target.closest?.('input, button, .cmp-pop, .cmp-pick')) return;
  pinPreview(r);
}

function unpinPreview() {
  preview.pinned = false;
  preview.open = false;
  preview.row = null;
  extPreview.row = null;
  extPreview.loading = false;
  extPreview.info = null;
  extPreview.svg = '';
  extPreview.error = '';
}
const roleMenuUp = ref(false);
const dragOrd = ref(null);
const dropMark = ref(null);
const collapsed = ref(new Set());

const rows = computed(() => props.model.rows);
const steps = computed(() => props.model.steps);
const sum = computed(() => totals(rows.value));
/** 体系总体积 → 建议的瓶 / 磁子 / 转速（只是提示） */
const vessel = computed(() => vesselHint({ liquidUl: sum.value.liquidUl, solventUl: sum.value.solventUl }));

// 行顺序完全按 model.rows 来（可以拖 ⠿ 自己排）；想按「固体 → 液体 → 溶剂」整理时
// 点表尾的「按相态整理」，那一下才真的动数据和存盘顺序。
// 相态：溶剂 3、液体 2、固体 1。**别用 rowKind()**——液体也带质量（质量是按密度折出来的），
// rowKind 会把 HFIP 判成固体（踩过）。这里只认「按体积量的证据」：浓度 / 体积。
const isLiquidRow = (r) => {
  if (isSolvent(r)) return true;
  if (num(r.conc)) return true;
  return num(r.volume_ul) !== null;
};
const phaseRank = (r) => {
  if (isSolvent(r)) return 3;
  return isLiquidRow(r) ? 2 : 1;
};
const rowsOf = (i) => rows.value.filter((r) => r.step === i + 1);
/** 画出来的行：变量行被「挪到」投料表下面的变量块里，这里就不再画（数据还在，取消变量就回来） */
const shownRows = (i) => rowsOf(i).filter((r) => !(props.dropVarRows && r.variable));

/**
 * 「用量」显示几位小数：自适应(0) → 2 → 3 → 4 循环。
 * 按量级自适应用来看，称量时 4.9625 g 和 4.96 g 是两回事（用户要过 4 位）。
 * 存在页面设置里（`reagentPrec`），改完把每行重算一遍，页面上立刻变。
 */
const PREC_STEPS = [0, 2, 3, 4];
const precOpen = ref(false);
/** 按钮上写「质量 · 体积」两个档位（自适应写 `自`），两样都是自适应时只写「小数位」 */
const precLabel = computed(() => {
  const m = amountDecimals();
  const v = volumeDecimals();
  if (!m && !v) return '小数位';
  return `${m || '自'}·${v || '自'}`;
});
const precRows = computed(() => [
  { key: 'mass', label: '质量（g）', cur: amountDecimals() },
  { key: 'vol', label: '体积（mL / µL）', cur: volumeDecimals() },
]);
function setPrec(key, n) {
  if (key === 'mass') {
    setAmountDecimals(n);
    uiSetIfChanged('reagentPrec', n);
  } else {
    setVolumeDecimals(n);
    uiSetIfChanged('reagentPrecVol', n);
  }
  // 只重排「用量」的写法：每行都 syncAmount 一遍（recomputeAll 会跳过第一行，第一行的量就不跟着变）
  for (const r of rows.value) syncAmount(r);
  props.notify();
}

/** 按相态整理：每一步内部「固体 → 液体 → 溶剂」，同相态之间保持现有顺序 */
function sortByPhase() {
  const maxStep = Math.max(1, ...rows.value.map((r) => Number(r.step) || 1));
  const out = [];
  for (let s = 1; s <= maxStep; s++) {
    const group = rows.value.filter((r) => (Number(r.step) || 1) === s);
    const sorted = group
      .map((r, i) => ({ r, i, rank: phaseRank(r) }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .map((x) => x.r);
    out.push(...sorted);
  }
  props.model.rows = out;
  props.notify();
  toast('已按「固体 → 液体 → 溶剂」整理', 'ok', 1800);
}

/** 组分这一列直接显示英文缩写（数据里存的仍是中文，颜色/统计都按中文走） */
const roleLabel = (r) => ROLE_EN[r.role] || r.role || '';
const ROLE_BY_EN = Object.fromEntries(Object.entries(ROLE_EN).map(([zh, en]) => [en.toLowerCase(), zh]));

/** 手输时中文、英文都认：能对上就存回中文，对不上就按自定义组分存 */
function setRoleText(r, raw) {
  // 手输角色也算「设了角色」：同角色已有变量行时跟着继承（下面照旧走原来的匹配逻辑）
  const text = String(raw || '').trim();
  if (!text) {
    r.role = '';
    return;
  }
  const lower = text.toLowerCase();
  r.role = ROLE_EN[text] ? text : ROLE_ALIAS[lower] || ROLE_BY_EN[lower] || text;
  if (!r.variable) r.variable = inheritedVar(r.role, r);
  props.notify();
}
/** v1 的「底物行」= 第 1 步的第一行（不是整表第一行） */
const baseRow = computed(() => rowsOf(0)[0] || null);
const isBaseRow = (r) => baseRow.value === r;
/** 表里真正显示的第一行（rows 的顺序按 position，可能不是第一步在前） */
const firstRow = computed(() => rowsOf(0)[0] || rows.value[0] || null);

/** 只有一步时，整条「第 1 步」标题行都不显示（用户说多余）——时间写条件那行的「时间节点」就够了。
 *  但 条件 / 之后 / 加料 / 搅拌 只要写过一样就还露出来，不然那些字会藏进看不见的地方。
 *  起止时间不算：单步时它就只是把「时间节点」再抄一遍。 */
const singleStep = computed(() => steps.value.length <= 1);
const stepHasExtras = (s) =>
  !!(
    String(s.label || '').trim() ||
    String(s.condition || '').trim() ||
    String(s.workup || '').trim() ||
    String(s.addition || '').trim() ||
    String(s.stir || '').trim()
  );
const showStepHead = (s) => !singleStep.value || stepHasExtras(s);
/** 第二行（之后 / 加料 / 搅拌 / 起止）只在真填过东西时露出来——新记录不摆一堆空格子 */
const stepHasMore = (s) =>
  !!(String(s.workup || '').trim() || String(s.addition || '').trim() || String(s.stir || '').trim() || String(s.start || '').trim() || String(s.end || '').trim());

/** 溶剂行：只有「量」有意义，分子量 / 当量 / mmol 都不算，也不许按当量自动折体积 */
const isSolvent = (r) => r && r.role === '溶剂';

function syncAmount(r) {
  if (isSolvent(r)) {
    r.mass_mg = null;
    r.mmol = null;
    r.eq = '';
    r.amountText = amountText(r);
    return;
  }
  const next = derive(r);
  r.mass_mg = next.mass_mg ?? null;
  r.volume_ul = next.volume_ul ?? null;
  r.amountText = amountText(next);
}

function recomputeAll() {
  const b = num(props.model.base) || 0;
  rows.value.forEach((r, i) => {
    if (isSolvent(r)) return;
    // 「第一行 = 底物，按反应规模倒推 mmol / 当量」只对**底物行**成立：
    // 以前只看 i === 0，于是新加的第一行会被硬塞成 1 当量、直接写进库（用户报的就是这个）
    if (i === 0 && String(r.role || '').trim() === '底物') {
      // 还没写名字 / 没挂库的行只是一格空白：别替它填「1 当量 + 规模 mmol」，
      // 否则只改一下反应规模，一行空试剂就被自动保存落库了
      if (!String(r.name || '').trim() && !r.compound_id) return;
      if (!b || num(r.mmol) === b) return;
      r.mmol = b;
      if (!eqNum(r.eq)) r.eq = 1;
      syncAmount(r);
      return;
    }
    if (eqNum(r.eq) === null || !b) return;
    r.mmol = round(b * eqNum(r.eq), 4);
    syncAmount(r);
  });
}

function setBase(raw) {
  props.model.base = num(raw);
  recomputeAll();
  props.notify();
}

function onMw(r) {
  const v = parseMwCell(r.mwText);
  r.mw = v.mw;
  r.conc = v.conc;
  if (v.conc) r.mwText = `${round(v.conc, 3)}M`;
  // 名字一带出分子量，就把 mmol 折出来——不然「用量」那格永远空着，
  // 得手动去碰一下当量才动（用户报过：填了名字、分子量有了，用量还是空）
  healRow(r);
  syncAmount(r);
  props.notify();
}

/** 只补「空着」的行：当量有数、规模有数、mmol 还空 → 折出 mmol 和用量。已填好的行不动 */
function healRow(r) {
  if (isSolvent(r) || num(r.mmol) !== null) return;
  const b = num(props.model.base) || 0;
  const e = eqNum(r.eq);
  if (!b || e === null) return;
  r.mmol = round(b * e, 4);
}

/** MW 那一格：没在编辑时一律「两位小数」（280.4 → 280.40、168 → 168.00） */
function mwDisplay(r) {
  if (r._mwEditing) return r.mwText;
  return mwFmt(r) || r.mwText || '';
}

/** 当量的写法：**小于 1 的用百分数**（0.1 → 10%），1 以上写数字；正在编辑的那格保留原文 */
function eqDisplay(r) {
  const raw = String(r.eq ?? '').trim();
  if (r._eqEditing || !raw) return raw;
  if (raw.endsWith('%')) return raw;
  const x = num(raw);
  if (x !== null && x > 0 && x < 1) return `${round(x * 100, 2)}%`;
  // 1 以上写一位小数（1 → 1.0、2 → 2.0），列表里对得齐
  if (x !== null) return x.toFixed(1);
  return raw;
}

function onEq(r) {
  if (isSolvent(r)) return props.notify();
  // 催化剂 / 配体里直接打 `20` 当成 `20%`（跟变量格同一套规则）
  r.eq = normalizeEqInput(r.eq, r.role);
  const eq = eqNum(r.eq);
  const b = num(props.model.base) || 0;
  if (eq !== null && b) {
    r.mmol = round(b * eq, 4);
    syncAmount(r);
  }
  props.notify();
}

function onMmol(r) {
  const mmol = num(r.mmol);
  if (mmol === null) return props.notify();
  const b = num(props.model.base) || 0;
  if (isBaseRow(r)) {
    props.model.base = mmol;
    r.eq = 1;
    recomputeAll();
  } else if (b) {
    r.eq = round(mmol / b, 3);
  }
  syncAmount(r);
  props.notify();
}

/** 把「1.8023 g / 7.5 mL」解析成质量或体积，并反算 mmol / 当量。
 *  rewrite=false 时（边打字边算）不回写输入框里的文字，免得跟输入打架。 */
function applyAmount(r, { rewrite = true } = {}) {
  const m = /^\s*([\d.]+)\s*(mg|g|ml|l|µl|ul)?\s*$/i.exec(r.amountText || '');
  if (!m) return false;
  const v = Number(m[1]);
  // 溶剂按体积量：写「30」或「30 mL」都当 30 mL（以前没单位就被当成克、还判失败）
  if (r.role === '溶剂' && (!m[2] || /^(ml|l|µl|ul)$/i.test(m[2]))) {
    const ul = /^l$/i.test(m[2] || '') ? v * 1e6 : /^(µl|ul)$/i.test(m[2] || '') ? v : v * 1000;
    r.volume_ul = ul;
    r.mass_mg = null;
    r.mmol = null;
    r.eq = '';
    // 只有失焦 / 回车才把「3」规整成「3 mL」；边打字不动，否则光标乱跳、字会被吃成「3mL23」
    if (rewrite) r.amountText = amountText(r);
    props.notify();
    return true;
  }
  const unit = (m[2] || 'g').toLowerCase();
  let mmol = null;
  // 「解析出来的数」跟已经记着的质量/体积其实一样（差别只在显示时四舍五入）→ 别重算，
  // 否则 0.0867 g ÷ 433.57 这种反算会把 mmol 拖成 0.1999677…（点一下用量就跳的元凶）
  const sameAmount = (mg, ul) => {
    if (mg != null && num(r.mass_mg) != null && Math.abs(num(r.mass_mg) - mg) < 0.05) return true;
    if (ul != null && num(r.volume_ul) != null && Math.abs(num(r.volume_ul) - ul) < 0.5) return true;
    return false;
  };
  if (unit === 'g' && num(r.mw) && sameAmount(v * 1000, null)) {
    if (rewrite) r.amountText = amountText(r);
    return true;
  }
  if (unit === 'mg' && num(r.mw) && sameAmount(v, null)) {
    if (rewrite) r.amountText = amountText(r);
    return true;
  }
  if (unit === 'g' && num(r.mw)) {
    r.mass_mg = v * 1000;
    r.volume_ul = null;   // 手填「0.0062 g」= 按质量称的，别再按密度折成 µL
    mmol = (v * 1000) / num(r.mw);
  } else if (unit === 'mg' && num(r.mw)) {
    r.mass_mg = v;
    r.volume_ul = null;
    mmol = v / num(r.mw);
  } else if ((unit === 'ml' || unit === 'l') && num(r.conc)) {
    const ul = unit === 'l' ? v * 1e6 : v * 1000;
    r.volume_ul = ul;
    r.mass_mg = null;
    mmol = (ul / 1000) * num(r.conc);
  } else {
    return false;
  }
  const mmol4 = round(mmol, 4);      // 反应规模只留 4 位，别把 0.19996770943 写进去
  r.mmol = mmol4;
  const b = num(props.model.base) || 0;
  if (isBaseRow(r)) {
    props.model.base = mmol4;
    r.eq = 1;
    recomputeAll();
  } else if (b) {
    r.eq = round(mmol4 / b, 3);
  }
  if (rewrite) r.amountText = amountText(r);
  return true;
}

function onAmount(r) {
  // 只是点进这一格再点出去（没动过字）：**不要再反算一遍**。
  // 反算读的是显示出来的四舍五入结果（0.0867 g），除掉 MW 得 0.1999677…，
  // 反应规模被写成这个数、下面每一行的 mmol 跟着抖（用户报过：点一下用量就变了）。
  if (!r._amtDirty) return props.notify();
  r._amtDirty = false;
  applyAmount(r);
  props.notify();
}

/* ---- 边打字边算（不用等失焦） ---- */

/* 中文输入法组字过程中不要动数据：每个 composition 的中间态都会触发 input，
   顺手去查词库 / 开候选，会把半成品拼进名字里（出现过「RuP ho sRuPhos」这种乱条目）。
   组字结束后再按最终值走一次。 */
let composing = false;
let nameTimer = null;
function onComposeStart() {
  composing = true;
}
function onComposeEnd(ev, r) {
  composing = false;
  onNameInput(ev, r);
}

/** 名字格子失焦：取消延时填充，直接按最终值补全（+ 联网核对） */
/**
 * 「同一个变量槽只该有一行」：`[Cat]` 已经有一行了，再加一行同类试剂，那第二行的名字
 * 其实是**这个槽的另一个候选**，不是「同一锅里的第二个催化剂」。
 * 所以名字填完（blur / 选角色后）就把它交给条件表，并从投料表删掉——不然投料表和条件表
 * 各说一套，看着割裂（用户原话）。
 */
function slotRows(slot, self) {
  return props.model.rows.filter((x) => x !== self && x.variable && x.variable === slot);
}
function maybePromote(r) {
  const slot = String(r.variable || '').trim();
  const name = String(r.name || '').trim();
  if (!slot || !name) return false;
  if (!slotRows(slot, r).length) return false;   // 这个槽只有它自己 → 它就是标准条件，留着
  emit('promote-var', { slot, name });
  const i = props.model.rows.indexOf(r);
  if (i >= 0) props.model.rows.splice(i, 1);
  roleMenuFor.value = -1;
  props.notify();
  return true;
}

function onNameBlur(r) {
  if (maybePromote(r)) return;
  clearTimeout(nameTimer);
  onName(r, true);
  verifyName(r);
}

function onNameInput(ev, r) {
  if (composing || ev.isComposing) return;
  r.name = ev.target.value;

  const q = String(r.name || '').trim();
  clearTimeout(pickerTimer);
  if (!q) {
    clearTimeout(nameTimer);
    pickerClose();
    return;
  }
  picker.row = r;
  picker.q = q;
  pickerTimer = setTimeout(() => void pickerSearch(q), 180);

  // 词库（分子量 / 组分）等名字「停手」再填：边打边填会拿半截名字去匹配，
  // 打「AcOH」时第一下先命中库里的「A」，分子量就按 89.09 记下来了（用户报过：
  // 还没打完就记录上去了）。停手 500ms 或失焦才真正补全。
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => {
    if (String(r.name || '').trim() === q) onName(r);
  }, 500);
}

function onMwInput(ev, r) {
  applyNumeric(ev.target, 'Mmg/ol');
  r.mwText = ev.target.value;
  r._mwManual = true;          // 手填过的 MW 不再被「换名字→自动带 MW」覆盖
  const v = parseMwCell(r.mwText);
  r.mw = v.mw;
  r.conc = v.conc;
  syncAmount(r);
  props.notify();
}

function onEqInput(ev, r) {
  applyNumeric(ev.target, '%');     // 当量可以写 `10%`（摩尔百分数）
  r.eq = ev.target.value;
  const eq = eqNum(r.eq);
  const b = num(props.model.base) || 0;
  if (eq !== null && b) {
    r.mmol = round(b * eq, 4);
    syncAmount(r);
  }
  props.notify();
}

function onMmolInput(ev, r) {
  applyNumeric(ev.target, '');
  r.mmol = ev.target.value;
  const mmol = num(r.mmol);
  if (mmol !== null) {
    const b = num(props.model.base) || 0;
    if (isBaseRow(r)) {
      props.model.base = mmol;
      r.eq = 1;
      recomputeAll();
    } else if (b) {
      r.eq = round(mmol / b, 3);
    }
    syncAmount(r);
  }
  props.notify();
}

function onAmountInput(ev, r) {
  applyNumeric(ev.target, 'mgLlUµu');
  r.amountText = ev.target.value;
  r._amtDirty = true;      // 真的手动改过这格
  applyAmount(r, { rewrite: false });
  props.notify();
}

/**
 * 库里、词典里都没有的试剂：拿名字去 PubChem 查一次（服务端代查 + 本地缓存）。
 * 查到了就把 MW / 密度填进空着的格子；查不到什么都不做，绝不能挡住录数据。
 */
async function lookupName(r, key0) {
  const key = String(key0 || r.name || '').trim();
  if (!key || r.compound_id) return;
  if (r._mwManual) return;                         // 手填过就不动
  if (r._looked === key) return;                   // 同一个名字只查一次
  r._looked = key;
  const info = await nameInfo(key);
  if (r._mwManual) return;                         // 查的时候用户自己填了
  if (String(r.name || '').trim().toLowerCase() !== key.toLowerCase()) return;   // 名字又改了，这次结果作废
  if (!info || !info.found) {
    // 查不到（断网 / 自造缩写 / 金属配合物）：不弹 toast，只在放大镜上点一个小点提示
    r._miss = true;
    const d = reagentDict().find((x) => String(x.name || '').toLowerCase() === key.toLowerCase());
    if (d && (num(d.conc) !== null || num(d.mw) !== null)) {
      r.mwText = num(d.conc) ? `${round(d.conc, 2)}M` : Number(d.mw).toFixed(2);
      onMw(r);
      if (d.role && (!r.role || r.role === '试剂')) r.role = d.role;
      props.notify();
    }
    return;
  }
  r._miss = false;
  if (isCasLike(key)) {
    // CAS 不当别名：让服务端按 synonyms 查一个可读别名，并把试剂库里的实际名字 / CAS 一起补上
    try {
      const v = await api.reagentsVerify(key, false, r.role || '');
      if (String(r.name || '').trim().toLowerCase() !== key.toLowerCase()) return;   // 等的时候又改了
      if (v && v.ok && v.display_name) r.name = String(v.display_name).trim();
    } catch {
      /* 这一步没成也继续用 nameInfo 的 MW */
    }
  }
  let mw = num(info.mw);
  // OPSIN 只回 SMILES：拿它在本地算分子式 / MW（openchemlib，不用联网）
  if (mw === null && info.smiles) {
    try {
      const a = await analyzeSmiles(info.smiles);
      if (num(a && a.mw) !== null) mw = a.mw;
    } catch {
      /* 算不出来就算了，手填就行 */
    }
  }
  if (mw !== null) {
    r.mwText = Number(mw).toFixed(2);
    onMw(r);
  }
  // 只有「溶剂」这一行才自动带密度（固体试剂带密度会算出 µL 这种没意义的用量），
  // 而且必须落在合理区间，见 lib/reagent.js 的 saneDensity
  if (num(r.density) === null && r.role === '溶剂' && info.props && saneDensity(String(info.props.density || '').replace(/[^\d.]/g, ''))) {
    r.density = saneDensity(String(info.props.density || '').replace(/[^\d.]/g, ''));
  }
  props.notify();
}

/* ---- 「核对」小浮层（说明格里那颗小字）----
   说明格里平时只有备注，鼠标移上去露一个「核对」：点开能看见这个词条在试剂库里记的
   MW / 密度 / 形态（固体还是液体），当场能改——液体才按密度折体积，
   固体（TsCl 这种）密度是结晶密度，折出来的 µL 是错的。 */
const checkRow = ref(null);
const checkBusy = ref(false);
/** 浮层往哪边弹：表格底部那几行下面没地方，就翻到上面去 */
const checkUp = ref(false);
function hasName(r) {
  return !!String(r && r.name ? r.name : '').trim();
}
function openCheck(r, ev) {
  const same = checkRow.value === r;
  markPopupOpen();
  checkRow.value = same ? null : r;
  if (same) return;
  // 注意：`currentTarget` 在事件派发结束就变成 null，所以**当场**抓，别等到 nextTick
  const cell = ev && ev.currentTarget ? ev.currentTarget.closest('td') : null;
  const box = cell ? cell.getBoundingClientRect() : null;
  checkUp.value = !!box && window.innerHeight - box.bottom < 210;   // 下面放不下就往上翻
}
function onDocDown(ev) {
  if (ignoreOutsideClick()) return;
  if (!checkRow.value) return;
  if (ev.target.closest?.('.check-menu, .note-check')) return;
  checkRow.value = null;
}
onMounted(() => document.addEventListener('mousedown', onDocDown));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocDown));

/** 标成固体 / 液体：写进试剂库（以后打这个名字都按这个来），并把这一行重算一遍 */
async function setSolid(r, solid) {
  const key = String(r.name || '').trim().toLowerCase();
  r.solid = solid ? 1 : 0;
  syncAmount(r);
  props.notify();
  if (!key) return;
  try {
    await api.reagentPatch(key, { solid: solid ? 1 : 0 });
    toast(solid ? '已记成固体：以后不按密度折体积' : '已记成液体：按密度折体积', 'ok', 2200);
  } catch (e) {
    toast(e.message || '没存上（只对这条记录生效）', 'warn');
  }
}

/** 手填密度（核对浮层里那一格）：写这一行 + 记进试剂库；填完按液体重算用量 */
async function setDensity(r, raw) {
  const key = String(r.name || '').trim().toLowerCase();
  const v = saneDensity(String(raw ?? '').replace(',', '.'));
  r.density = v;
  if (v != null) r.solid = 0;      // 有密度就按液体折体积
  syncAmount(r);
  props.notify();
  if (!key || v == null) return;
  try {
    await api.reagentPatch(key, { density: v });
    toast(`密度记成 ${v}，以后同名试剂自动带上`, 'ok', 2200);
  } catch (e) {
    toast(e.message || '没存上（只对这条记录生效）', 'warn');
  }
}

/** 去试剂库看这个词条的完整信息（新标签页，别把当前记录顶掉） */
function openReagentLib(r) {
  const name = String(r.name || '').trim();
  if (!name) return;
  window.open(`${location.origin}/#/reagents?q=${encodeURIComponent(name)}`, '_blank');
}

/** 名字格失焦：没手填过 MW 就按名字核对一次（缓存命中很快，不会每次都发请求） */
function verifyName(r) {
  const key = String(r.name || '').trim();
  if (!key || r.compound_id || r._mwManual) return;
  void lookupName(r, key);
}

/** 手动重查（名字格右侧的小放大镜）：以 PubChem 为准，覆盖手填值和词典里的旧值 */
async function recheck(r) {
  const key = String(r.name || '').trim();
  if (!key) return toast('先填试剂名', 'warn');
  let info = null;
  try {
    // 走服务端 verify：一次把实际名字 / CAS / MW / 密度 / 固液都核对并写回试剂库
    info = await api.reagentsVerify(key, true, r.role || '');
  } catch (e) {
    return toast(`核对失败：${e.message || '网络不通'}`, 'err', 3400);
  }
  if (!info || !info.ok) {
    if (info && info.state === 'error') return toast(`「${key}」没查成：${info.reason || '网络不通'}`, 'warn', 3400);
    r._miss = true;
    return toast(`PubChem 里没有「${key}」：直接手填 MW，下次打这个名字就会自动带出来`, 'warn', 3600);
  }
  r._miss = false;
  if (isCasLike(key) && info.display_name) {
    const alias = String(info.display_name).trim();
    if (alias && alias.toLowerCase() !== key) r.name = alias;
  }
  const changed = [];
  if (num(info.mw) !== null) {
    r.mwText = Number(info.mw).toFixed(2);
    r._mwManual = false;
    onMw(r);
    changed.push(`MW ${round(Number(info.mw), 2)}`);
  }
  const mp = String(info.mp || '').replace(/[−–—]/g, '-');
  if (info.solid === true) {
    r.solid = 1;
    changed.push(mp ? `熔点 ${mp}，按固体记（不折体积）` : '按固体记（不折体积）');
  } else if (info.solid === false) {
    r.solid = 0;
    if (num(info.density) !== null) {
      r.density = Number(info.density);
      changed.push(`密度 ${round(Number(info.density), 3)}`);
    }
  }
  if (info.full_name) changed.push('实际名字');
  if (info.cas) changed.push(`CAS ${info.cas}`);
  props.notify();
  toast(changed.length ? `已按 PubChem 更新：${changed.join(' · ')}` : '查到了，但没有 MW/密度', changed.length ? 'ok' : 'warn');
}

/** 试剂名填的是化合物库里的编号 / 名称 → 带出 MW 并记下关联 */
const sameKey = (a, b) => {
  const x = String(a || '').trim().toLowerCase();
  return !!x && x === String(b || '').trim().toLowerCase();
};
/** 这个化合物自己的名字 / 编号是不是就是这段字 */
const isOwnName = (c, key) => !!c && (sameKey(c.code, key) || sameKey(c.name, key) || sameKey(c.cas, key));

/** 名字改了，原来挂的化合物就不再代表这一行：摘掉关联，
 *  分子量是它带进来的也一起作废（手填的不动），别留一张对不上的结构卡。 */
function dropStaleLink(r, c) {
  delete r.compound_id;
  if (!r._mwManual && c && c.mw != null && sameKey(r.mwText, Number(c.mw).toFixed(2))) {
    r.mwText = '';
    r.mw = null;
    r.conc = null;
    r.mass_mg = null;
    r.volume_ul = null;
    r.amountText = '';
  }
  unpinPreview();
}

function onName(r, commit = false) {
  const key = String(r.name || '').trim().toLowerCase();
  // 名字都被删空了 → 就把引用的化合物一起解绑，别留一张点得开的结构卡
  if (!key) {
    if (r.compound_id) return unlinkCompound(r);
    return props.notify();
  }
  // **已经明确挂了库的行，名字还是它自己的名字时，不要再按名字重新认一遍**：
  // 两个化合物可以同名（比如「丙炔基氨基环丁酮」有 sub/G 和 1 两个），
  // 按名字 find 只会命中排在前面的那个，用户刚选的底物就被换回另一个（用户报过：
  // 「改底物会默认变回这个」）。只在确实换了名字时才重新认。
  const linked = r.compound_id ? cmpById(r.compound_id) : null;
  if (linked && isOwnName(linked, key)) return props.notify();
  const hits = compoundDict().filter((c) => isOwnName(c, key));
  // 编号是唯一的，优先按编号认；只有同名时别瞎认一个，交给「从化合物库选一个」
  const hit = hits.find((c) => sameKey(c.code, key)) || (hits.length === 1 ? hits[0] : null);
  if (linked && commit && !hit) dropStaleLink(r, linked);
  if (hit) {
    if (isCasLike(key) && hit.name) r.name = hit.name;
    r.compound_id = hit.id;
    if (!r._mwManual && hit.mw) {
      r.mwText = Number(hit.mw).toFixed(2);
      onMw(r);
      return;
    }
  } else if (!r._mwManual) {
    // 化合物库里没有 → 先按「用过的试剂」词库秒填（名字 / 分子量 / 密度 / 组分角色），
    // 再让 PubChem 去核对（查不到也不影响：词库的值已经在了）
    const d = reagentDict().find((x) =>
      [x.name, x.full_name, x.cas].some((v) => String(v || '').trim().toLowerCase() === key)
    );
    if (d) {
      if (!sameKey(d.name, key)) r.name = d.name;
      if (num(d.conc) !== null) { r.mwText = `${round(d.conc, 2)}M`; onMw(r); }
      else if (num(d.mw) !== null) { r.mwText = Number(d.mw).toFixed(2); onMw(r); }
      // 固体（词库里标了 solid 的）：密度不参与折体积
      if (d.solid) r.solid = 1;
      // 密度不再只管「溶剂」：HFIP 这种液体添加剂也按体积量（否则只能写 g）
      if (!d.solid && num(r.density) === null && saneDensity(d.density)) r.density = saneDensity(d.density);
      // 角色只在还没挑过的时候才替他填（用户自己选的组分不被覆盖）
      if (d.role && (!r.role || r.role === '试剂')) r.role = d.role;
    }
    void lookupName(r);
  }
  props.notify();
}

/**
 * 把这一行标成「变量」/取消，或改占位符。
 * 默认占位符按组分猜（配体 L / 碱 B / 添加剂 A / 催化剂 Cat / 溶剂 S）；
 * 已经设过的话点一下问是否改字，取消就再点一次菜单里的「变量 [x]」。
 */
const VAR_GUESS = { 配体: 'L', 碱: 'B', 添加剂: 'A', 催化剂: 'Cat', 氧化剂: 'Ox', 溶剂: 'S', 还原剂: 'Red' };
async function toggleVariable(r) {
  closeRoleMenu();
  if (r.variable) {
    const keep = await confirmDialog({
      title: `取消「[${r.variable}]」这个变量？`,
      body: '取消后这一行回到固定组分，反应式上就直接写它的名字。',
      confirmText: '取消变量',
    });
    if (!keep) return;
    r.variable = '';
    emit('var-toggled', '');   // 取消变量：让上面把「只是候选、没填结果」的条件行收掉
  } else {
    r.variable = freeVarSlot(r.role, r);
    // 标成变量 = 这一行**从投料表挪进下面的变量块**，表里当场就没了。不吭一声看着像「点一下试剂就消失」
    // （用户报过），所以明说一句它去哪了。
    toast(`已设为变量 [${r.variable}]：这一行挪到下面的变量块`, 'info', 2400);
    // 一次只筛一样：交给 EditorView 把别的变量（试剂行 / 温度这类字段）收掉
    emit('var-toggled', r.variable);
  }
  props.notify?.();
}

/** 给这一行挑一个没人用过的变量占位符（同时开两个变量时，同组的第二行不能也叫 `[A]`） */
function freeVarSlot(role, self) {
  const taken = new Set(
    (props.model.rows || [])
      .filter((x) => x !== self)
      .map((x) => String(x.variable || '').trim())
      .filter(Boolean)
  );
  const base = VAR_GUESS[role] || 'X';
  if (!taken.has(base)) return base;
  for (const ch of 'BCDEFGHJKLMNPQRSTUVWYZ') if (!taken.has(ch)) return ch;
  let i = 2;
  while (taken.has(`${base}${i}`)) i += 1;
  return `${base}${i}`;
}

/** 同角色的新行**不再自动**标成变量：现在可以同时开多个变量，自动继承会撞占位符（同一槽两行） */
function inheritedVar() {
  return '';
}

function setRole(r, role) {
  r.role = role;
  // 同角色的变量跟着走：这一行还没标变量、而别的同角色行是变量 → 继承占位符
  if (!r.variable) r.variable = inheritedVar(role, r);
  roleMenuFor.value = -1;
  if (maybePromote(r)) return;
  props.notify();
}

/** 投料行：把库里的值摊成一行（跟 EditorView 里那份 toRow 同构，字段少一点） */
function toRow(r) {
  const row = {
    step: Math.max(1, Number(r.step) || 1),
    role: r.role || '',
    name: r.name || '',
    mw: r.mw ?? null,
    conc: r.conc ?? null,
    density: r.density ?? null,
    eq: r.eq ?? null,
    mmol: null,
    mass_mg: null,
    // 用量要接住：从试剂库挑「2 mL」那种用量小签、或者传进来的用量，不能一律清空
    //（以前写死 null，选完溶剂量是空的）
    volume_ul: r.volume_ul ?? null,
    note: r.note || '',
    compound_id: null,
  };
  row.mwText = mwFmt(row) || '';
  row.amountText = r.amountText || (row.volume_ul ? volText(row.volume_ul) : '');
  return row;
}

/** 从「试剂库」挑一个：一次把名字 / 组分 / 分子量 / 浓度·密度 填好，再按当前规模算用量 */
const libOpen = ref(false);
const libItems = ref([]);
const libQ = ref('');
const libLoading = ref(false);

async function openLib() {
  libOpen.value = true;
  libQ.value = '';
  libLoading.value = true;
  try {
    libItems.value = await api.reagents(store.project);
  } catch {
    libItems.value = [];
  } finally {
    libLoading.value = false;
  }
}

const libShown = computed(() => {
  const k = libQ.value.trim().toLowerCase();
  return libItems.value.filter((it) => !k || String(it.name || '').toLowerCase().includes(k) || String(it.role || '').includes(k));
});

/**
 * 从试剂库插一行。eq 默认取这个试剂**用得最多的那个当量**（10% / 0.18 / 2…），
 * 不是硬写 1 —— 不然选个 Pd(OPiv)2 会被填成 1.0 eq 这种离谱值。
 * 点某颗当量小签时就用那颗（`v`）。
 */
function pickFromLib(it, v) {
  const role = (v && v.role) || it.role || '试剂';
  if (role === '溶剂') {
    const ul = (v && v.ul != null ? v.ul : it.defaultUl) ?? null;
    const row = toRow({ step: steps.value.length, role, name: it.name, mw: null, eq: '', mmol: null, volume_ul: ul, amountText: ul ? volText(ul) : '', note: '' });
    props.model.rows.push(row);
    libOpen.value = false;
    props.notify();
    return;
  }
  const eqRaw = v && v.eq !== '' && v.eq != null ? v.eq : it.defaultEq;
  const eq = eqRaw === '' || eqRaw == null ? 1 : (/^[\d.]+$/.test(String(eqRaw)) ? Number(eqRaw) : String(eqRaw));
  const row = toRow({
    step: steps.value.length,
    role,
    name: it.name,
    mw: num(it.mw),
    conc: num(it.conc),
    density: saneDensity(it.density),
    eq,
    note: '',
  });
  props.model.rows.push(row);
  onEq(row);              // 按当前反应规模算 mmol / 用量
  libOpen.value = false;
  props.notify();
}

function addRow(step) {
  const role = '试剂';
  // **当量不预填 1**：以前一加行就是 1 eq，自动保存又很快，人还没改就已经落库了一条「1 当量」的假数据
  // （用户：「添加试剂一进去还是先显示 1 当量，我可能要改的时候已经存进去了」）。现在空着，填了才算。
  const row = {
    step: step || steps.value.length, role, eq: '', mwText: '', amountText: '', name: '', note: '',
    variable: inheritedVar(role, null),   // 同角色已经是变量的，新行默认也当变量
  };
  healRow(row);
  props.model.rows.push(row);
  props.notify();
}

/** 溶剂也是投料表的一行（以前单独摆在「条件」里，用户想直接在这里加） */
function addSolvent() {
  // 溶剂行不填分子量 / 当量，只填量（mL / µL）
  props.model.rows.push({
    step: steps.value.length, role: '溶剂', eq: '', mmol: null, mw: null, mwText: '', amountText: '', name: '', note: '',
    variable: inheritedVar('溶剂', null),
  });
  props.notify();
}

function removeRow(r) {
  const i = props.model.rows.indexOf(r);
  if (i < 0) return;
  props.model.rows.splice(i, 1);
  if (preview.row === r) unpinPreview();
  roleMenuFor.value = -1;
  props.notify();
}

/** 再开一步：投料表按步分段，反应式会自动画成两段箭头（第一步的产物写在「第 1 步」那行的产物格） */
function addStep() {
  // 新的一步：条件 / 中间体 / 这一步的结果格子都先摆空（结果表是一步一行，字段得先有）
  props.model.steps.push({
    label: '', condition: '', workup: '', start: '', end: '', addition: '', stir: '',
    product_name: '',
    temperature: '', duration: '', atmosphere: '', apparatus: '', light: '',
    product_compound_id: null, product_mw: '', product_mass: '', yield_pct: '', appearance: '', dr_ee: '',
  });
  props.notify();
}

function removeStep(i) {
  if (props.model.steps.length <= 1) return;
  props.model.steps.splice(i, 1);
  props.model.rows = props.model.rows
    .map((r) => (r.step === i + 1 ? { ...r, step: Math.max(1, i) } : r.step > i + 1 ? { ...r, step: r.step - 1 } : r))
    .filter((r) => r.step <= props.model.steps.length);
  props.notify();
}

function toggleCollapse(i) {
  const s = new Set(collapsed.value);
  if (s.has(i)) s.delete(i);
  else s.add(i);
  collapsed.value = s;
}

function onStepField(i, key, value) {
  props.model.steps[i][key] = value;
  props.notify();
}

/** 起止时间：只收数字和冒号（9:15 / 09:15:20） */
function onStepTime(ev, i, key) {
  applyNumeric(ev.target, ':');
  onStepField(i, key, ev.target.value);
}

/** 「1a」「THF」这种短名字，用来起头说明这是哪一行 */
const rowLabel = (r) => (r.name || '').trim() || (r.role || '这一行');

/** 一行实际的换算：mmol + (MW 或 浓度) → 克 / 毫升 */
/**
 * 底部那行算式：跟单元格里显示的用量**说同一件事**（走 lib/reagent 的 derive + amountText），
 * 有密度就一路除到体积（HFIP 41 µL），没有密度才写克；末位跟单元格一样四舍五入。
 */
function amountMath(r, mmol) {
  if (mmol === null) return '';
  const conc = num(r.conc);
  if (conc) return `${round(mmol, 3)} mmol ÷ ${round(conc, 3)} M = ${amountText({ conc, mmol })}`;
  const mw = num(r.mw);
  if (!mw) return '';
  const shown = amountText(derive({ mmol, mw, density: r.density }));
  const d = saneDensity(r.density);
  return d
    ? `${round(mmol, 3)} mmol × ${round(mw, 2)} ÷ ${round(d, 2)} = ${shown}`
    : `${round(mmol, 3)} mmol × ${round(mw, 2)} = ${shown}`;
}

function toggleRoleMenu(r, ev) {
  const idx = rows.value.indexOf(r);
  if (roleMenuFor.value === idx) {
    roleMenuFor.value = -1;
    return;
  }
  const rect = ev.currentTarget.getBoundingClientRect();
  // 下面放不下就往上开（菜单 11 个胶囊，约 110–150px）
  roleMenuUp.value = rect.bottom + 150 > window.innerHeight;
  markPopupOpen();
  roleMenuFor.value = idx;
}

function closeRoleMenu() {
  if (roleMenuFor.value !== -1) roleMenuFor.value = -1;
}

function onDocClick(ev) {
  if (precOpen.value && !ev.target.closest?.('.prec-wrap')) precOpen.value = false;
  if (ignoreOutsideClick()) return;   // 刚弹出来的那一下点击不算「点外面」
  if (preview.pinned && !ev.target.closest?.('.cmp-pop') && !ev.target.closest?.('.name-cell')) unpinPreview();
  if (picker.open && !ev.target.closest?.('.cmp-pick') && !ev.target.closest?.('[data-f="name"]')) pickerClose();
  if (roleMenuFor.value === -1) return;
  if (ev.target.closest?.('.role-menu') || ev.target.closest?.('.role-caret')) return;
  closeRoleMenu();
}

function onDocKey(ev) {
  if (ev.key !== 'Escape') return;
  closeRoleMenu();
  if (preview.open) unpinPreview();
}

onMounted(() => {
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKey);
  // 打开记录时顺手把「有当量、有分子量、mmol 却空着」的行补算一次
  // （老记录 / 手填名字的行常常卡在这个状态，用量那格一直空）
  let healed = false;
  const b = num(props.model.base) || 0;
  if (b) {
    for (const r of rows.value) {
      if (isSolvent(r) || num(r.mmol) !== null) continue;
      const e = eqNum(r.eq);
      if (e === null) continue;
      r.mmol = round(b * e, 4);
      syncAmount(r);
      healed = true;
    }
  }
  if (healed) props.notify();
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick);
  document.removeEventListener('keydown', onDocKey);
});

function hintFor(r, field) {
  const mmol = num(r.mmol);
  const mw = num(r.mw);
  const conc = num(r.conc);
  const eq = eqNum(r.eq);
  const base = num(props.model.base);
  const name = rowLabel(r);

  if (field === 'mwcell') {
    const math = amountMath(r, mmol);
    if (math) return `${name}：${math}`;
    return `${name}：填分子量（如 120.15）或浓度（如 2 M）`;
  }

  if (field === 'eq') {
    if (isBaseRow(r)) return `${name}：基准行，${round(mmol ?? base ?? 0, 3)} mmol 就是反应规模`;
    if (eq !== null && base) {
      const mmolOut = base * eq;
      const extra = amountMath({ ...r, mmol: mmolOut }, mmolOut);
      return `${name}：${round(base, 3)} mmol × ${round(eq, 3)} eq = ${round(mmolOut, 4)} mmol${extra ? ` → ${extra.split(' = ').pop()}` : ''}`;
    }
    return `${name}：${eq === null ? '未填当量' : eqLabel(r.eq)}，规模 ${base ? `${round(base, 3)} mmol` : '未填'}`;
  }

  if (field === 'mmol') {
    const math = amountMath(r, mmol);
    if (math) return `${name}：${math}`;
    return `${name}：${mmol === null ? '未填 mmol' : `${round(mmol, 3)} mmol`}${mw || conc ? '' : '（需填分子量或浓度方可计算用量）'}`;
  }

  if (field === 'amount') {
    if (isSolvent(r)) {
      return `${name}：溶剂直接填量（mL / µL 都能写，比如 3 mL）`;
    }
    if (mmol === null) return `${name}：先填当量或 mmol，用量将自动计算`;
    const math = amountMath(r, mmol);
    return math ? `${name}：${math}` : `${name}：${round(mmol, 3)} mmol`;
  }

  return '';
}

/** 没聚焦时显示基准行（底物）的算式，而不是一句空话 */
const defaultHint = computed(() => {
  const b = baseRow.value;
  if (!b) return '';
  const name = rowLabel(b);
  const mmol = num(b.mmol) ?? num(props.model.base);
  const math = amountMath(b, mmol);
  if (math) return `${name}：${math}`;
  if (mmol !== null) return `${name}：规模 ${round(mmol, 3)} mmol（填写分子量后自动计算用量）`;
  return '';
});

const focus = ref(null);
const focusHint = (r, field) => {
  focus.value = { r, field };
};
const blurHint = () => {
  focus.value = null;
};
const footInfo = computed(() => (focus.value ? hintFor(focus.value.r, focus.value.field) : defaultHint.value));

function onKeydown(ev, r, field) {
  if (props.locked) return;
  if (ev.isComposing || composing) return;   // 输入法正在选字，按键归它

  // 化合物候选列表打开时，方向键 / 回车先给它
  if (field === 'name' && picker.open && picker.row === r && picker.items.length) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      picker.index = (picker.index + 1) % picker.items.length;
      return;
    }
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      picker.index = (picker.index - 1 + picker.items.length) % picker.items.length;
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      applyCompound(r, picker.items[picker.index]);
      return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      pickerClose();
      return;
    }
  }

  // 回车 = 「这一格填完了」：提交并退出，不再自己跳下一行 / 新建一行。
  // 想往下走用 Tab；确实要再加一行就用 ⌘↩。
  if (ev.key === 'Enter') {
    ev.preventDefault();
    if (ev.metaKey || ev.ctrlKey) {
      addRow(r.step);
      return;
    }
    ev.target.blur();
    props.notify();
    return;
  }

  if ((ev.metaKey || ev.ctrlKey) && (ev.key === 'Backspace' || ev.key === 'Delete')) {
    ev.preventDefault();
    removeRow(r);
  }
}

function onDragStart(ev, r) {
  if (props.locked) return;
  dragOrd.value = rows.value.indexOf(r);
  ev.dataTransfer.effectAllowed = 'move';
  ev.dataTransfer.setData('text/plain', String(dragOrd.value));
}

function onDragOver(ev, r) {
  if (dragOrd.value === null) return;
  ev.preventDefault();
  const rect = ev.currentTarget.getBoundingClientRect();
  dropMark.value = { ord: rows.value.indexOf(r), before: ev.clientY < rect.top + rect.height / 2, step: r.step };
}

function onDrop(ev) {
  if (dragOrd.value === null || !dropMark.value) return;
  ev.preventDefault();
  const from = dragOrd.value;
  const mark = dropMark.value;
  const list = props.model.rows;
  const [moved] = list.splice(from, 1);
  let ins = mark.ord;
  if (from < mark.ord) ins -= 1;
  if (!mark.before) ins += 1;
  moved.step = mark.step;
  list.splice(Math.max(0, Math.min(list.length, ins)), 0, moved);
  dragOrd.value = null;
  dropMark.value = null;
  props.notify();
}
</script>

<template>
  <section class="sec sec-tight">
    <div class="block-head block-head-flat">
      <span class="lbl">投料表</span>
      <span class="spacer" />
      <!-- 反应规模跟表格绑在一起（放这儿 = 这张表的规模），但不跟 组分 / 试剂 那些表头挤一行 -->
      <label class="scale-inline">
        <span>反应规模</span>
        <input
          type="text"
          inputmode="decimal"
          :value="model.base ?? ''"
          placeholder="0.00"
          :disabled="locked"
          @input="setBase($event.target.value)"
        />
        <span class="unit">mmol</span>
      </label>
    </div>

    <!-- 「条件」在投料表**上面**：纸质记录里也是先写反应条件、再列投料，少一截来回找。
         一步以上时条件照样在上面，只是**一步一块**（第 N 步 + 本步内容 + 这一步的条件行）；
         投料表本身还是一张，两步之间只用虚线分开。 -->
    <template v-if="$slots.cond">
      <div v-if="singleStep" class="cond-above">
        <slot name="cond" :step="0" />
      </div>
      <div v-for="(s, si) in singleStep ? [] : steps" :key="`cb${si}`" class="step-cond-block" :data-step="si + 1">
        <div class="step-line step-line-head">
          <span class="step-no">第 {{ si + 1 }} 步</span>
          <input class="step-label" :value="s.label" placeholder="本步内容" :disabled="locked" @change="onStepField(si, 'label', $event.target.value)" />
          <span class="step-rule" />
          <button type="button" class="step-add noprint" title="在这一步加一行投料" @click="addRow(si + 1)"><Icon name="plus" :size="11" /></button>
          <button type="button" class="step-del noprint" title="删除这一步" @click="removeStep(si)"><Icon name="x" :size="11" /></button>
        </div>
        <div class="cond-above"><slot name="cond" :step="si" /></div>
      </div>
    </template>

    <!-- 一张表：两步的行都在里面，中间只用虚线分开（用户：改回一张表，投料表内部就是虚线分隔） -->
    <table class="rtable" id="rtable">
      <colgroup>
        <col class="c-grip" /><col class="c-role" /><col class="c-name" /><col class="c-mw" />
        <col class="c-eq" /><col class="c-mmol" /><col class="c-amt" /><col class="c-note" /><col class="c-del" />
      </colgroup>
      <thead>
        <tr>
          <th class="grip-cell" />
          <th>组分</th><th>试剂</th><th class="n">MW / 浓度</th>
          <th class="n">当量</th><th class="n">mmol</th><th class="n">用量</th><th>说明</th><th class="noprint" />
        </tr>
      </thead>
      <tbody @drop="onDrop" @dragover.prevent>
        <template v-for="(s, si) in steps" :key="si">
          <!-- 单步的步骤头（只有写过 条件 / 之后 / 加料 / 搅拌 才露）；
               一步以上的「第 N 步」在上面条件那块里，表里只留一条虚线 -->
          <tr
            v-if="singleStep && showStepHead(s)"
            class="step-head"
            :class="{ 'step-bare': singleStep }"
            :data-step="si + 1"
          >
            <td colspan="9" class="step-cell">
              <div class="step-line step-line-head">
                <button type="button" class="step-caret noprint" @click="toggleCollapse(si)"><Icon name="chevron" :size="11" /></button>
                <span class="step-no">第 {{ si + 1 }} 步</span>
                <input class="step-label" :value="s.label" placeholder="本步内容" :disabled="locked" @change="onStepField(si, 'label', $event.target.value)" />
                <!-- 一步以上：跟「变量」那条虚线一个路子——一条虚线把这一步和下一步分开
                     （这一步的产物（中间体）写在下面「结果」表对应那一行里，这里不再重复一次） -->
                <template v-if="steps.length > 1">
                  <span class="step-rule" />
                </template>
                <template v-else>
                  <template v-if="s.condition">
                    <span class="step-tag">条件</span>
                    <input class="step-cond" :value="s.condition" :disabled="locked" @change="onStepField(si, 'condition', $event.target.value)" />
                  </template>
                  <template v-if="s.workup">
                    <span class="step-tag">之后</span>
                    <input class="step-after" :value="s.workup" :disabled="locked" @change="onStepField(si, 'workup', $event.target.value)" />
                  </template>
                </template>
                <span class="step-spacer" />
                <button type="button" class="step-add noprint" title="在这一步加一行投料" @click="addRow(si + 1)"><Icon name="plus" :size="11" /></button>
                <button type="button" class="step-del noprint" title="删除这一步" @click="removeStep(si)"><Icon name="x" :size="11" /></button>
              </div>
              <!-- 老记录里填过「之后 / 加料 / 搅拌 / 起止」的，这一行还留着（平时不出现） -->
              <div v-if="stepHasMore(s)" class="step-line step-line-sub noprint-wrap">
                <template v-if="s.workup">
                  <span class="step-tag">之后</span>
                  <input class="step-after" :value="s.workup" :disabled="locked" @change="onStepField(si, 'workup', $event.target.value)" />
                </template>
                <template v-if="s.addition">
                  <span class="step-tag">加料</span>
                  <input class="step-addmode" :value="s.addition" :disabled="locked" @change="onStepField(si, 'addition', $event.target.value)" />
                </template>
                <template v-if="s.stir">
                  <span class="step-tag">搅拌</span>
                  <input class="step-stir" :value="s.stir" :disabled="locked" @change="onStepField(si, 'stir', $event.target.value)" />
                </template>
                <span class="step-spacer" />
                <span v-if="s.start || s.end" class="step-time">
                  <input class="step-time-in" :value="s.start" placeholder="起" :disabled="locked" @input="onStepTime($event, si, 'start')" />
                  <span class="step-time-sep">→</span>
                  <input class="step-time-in" :value="s.end" placeholder="止" :disabled="locked" @input="onStepTime($event, si, 'end')" />
                </span>
              </div>
            </td>
          </tr>

          <!-- 一步以上：两步之间就一条虚线（不重复步骤头、也不重复表头） -->
          <tr v-if="!singleStep && si" class="step-divider" :data-step="si + 1">
            <td colspan="9">
              <div class="step-divider-in">
                <span class="step-divider-lbl">第 {{ si + 1 }} 步</span>
                <span class="step-divider-rule" />
              </div>
            </td>
          </tr>

          <template v-if="!collapsed.has(si)">
            <tr
              v-for="r in shownRows(si)"
              :key="rows.indexOf(r)"
              class="reag-row"
              :class="{
                base: isBaseRow(r),
                'has-cmp': r.compound_id,
                'is-var': !!r.variable,
                'step-multi': rowsOf(si).length > 1,
                'menu-open': roleMenuFor === rows.indexOf(r),
              }"
              :data-step="si + 1"
              :data-tone="roleTone(r.role)"
              @dragover="onDragOver($event, r)"
            >
              <td class="grip-cell">
                <span class="grip" draggable="true" title="拖动调整加料顺序" @dragstart="onDragStart($event, r)">⠿</span>
              </td>
              <td class="role-cell">
                <div class="role-wrap">
                  <input
                    class="role-input"
                    data-f="role"
                    :value="roleLabel(r)"
                    placeholder="Rgt"
                    :disabled="locked"
                    spellcheck="false"
                    @change="setRoleText(r, $event.target.value); notify()"
                  />
                  <button
                    v-if="!locked"
                    type="button"
                    class="role-caret noprint"
                    title="从固定组分里选"
                    @mousedown.prevent
                    @click.stop="toggleRoleMenu(r, $event)"
                  >
                    <Icon name="down" :size="11" />
                  </button>
                </div>
                <!-- 点菜单空白处也算「有反应」：直接关掉，别让那一下像是没点到 -->
                <!-- 菜单面板上 `@mousedown.prevent`：不然按住胶囊就会顺手选中表格里的字，
                     鼠标一抖那一下就成了拖选、click 不触发（用户报「有时候点不生效」） -->
                <div
                  v-if="roleMenuFor === rows.indexOf(r)"
                  class="qmenu role-menu"
                  :class="{ up: roleMenuUp }"
                  @mousedown.prevent
                  @click.stop="closeRoleMenu"
                >
                  <button
                    v-for="role in ROLES"
                    :key="role"
                    type="button"
                    class="qchip"
                    :data-tone="roleTone(role)"
                    :aria-selected="role === r.role"
                    @click="setRole(r, role)"
                  >
                    {{ role }}<span class="role-en">{{ ROLE_EN[role] }}</span>
                  </button>
                  <!-- 这一组分是「变量」（筛配体时配体拎出来）：反应式上写成 [L]，条件组每行填它的取值 -->
                  <button
                    type="button"
                    class="qchip is-var"
                    :aria-selected="!!r.variable"
                    :title="r.variable ? '取消变量，回到固定组分' : '把这一行标成变量：反应式写 [占位符]'"
                    @click.stop="toggleVariable(r)"
                  >
                    {{ r.variable ? `变量 [${r.variable}]` : '设为变量' }}<span class="role-en">var</span>
                  </button>
                </div>

              </td>
              <td class="name-cell" @click="onNameCellClick(r, $event)" @dblclick.stop="onNameCellDblClick(r, $event)">
                <input
                  data-f="name"
                  :value="r.name"
                  :title="r.compound_id && cmpById(r.compound_id) ? `${r.name}（库里 ${cmpById(r.compound_id).code || '无编号'}）` : r.name || ''"
                  :placeholder="isBaseRow(r) ? '起始原料' : '试剂名称'"
                  :disabled="locked"
                  @input="onNameInput($event, r)"
                  @compositionstart="onComposeStart"
                  @compositionend="onComposeEnd($event, r)"
                  @change="onName(r, true)"
                  @keydown="onKeydown($event, r, 'name')"
                  @blur="onNameBlur(r)"
                />
                <!-- 「从化合物库选一个」藏在右边那颗六边形小按钮里（`.name-browse`）。
                     看结构卡 = **双击名字格**（`onNameCellDblClick`）；别再往这一格加小按钮，
                     它跟 PubChem 那颗（`.rcheck`）会撞位置（用户圈出来要求移除，2026-11-24）。 -->
                <button
                  v-if="!locked && !r.compound_id"
                  type="button"
                  class="name-browse noprint"
                  title="从化合物库选一个（也可以直接输名字）"
                  @click.stop="openBrowse(r)"
                >
                  <Icon name="molecule" :size="13" />
                </button>
                <button
                  v-if="!locked && String(r.name || '').trim() && !r.compound_id"
                  type="button"
                  class="name-lookup noprint"
                  :class="{ 'is-miss': r._miss }"
                  title="按名字去 PubChem 查 MW / 密度"
                  @click.stop="recheck(r)"
                >
                  <Icon name="search" :size="12" />
                </button>

                <!-- 结构式预览：这一行链了库里的化合物，鼠标移上来就显示 -->
                <div
                  v-if="preview.open && preview.row === r && cmpById(r.compound_id)"
                  class="cmp-pop"
                  :class="{ 'is-pinned': preview.pinned }"
                >
                  <button v-if="preview.pinned" type="button" class="cmp-pop-x" title="关闭" @click.stop="unpinPreview">
                    <Icon name="x" :size="11" />
                  </button>
                  <div class="cmp-pop-fig">
                    <img
                      v-if="cmpById(r.compound_id).structure_id"
                      :src="`/api/compound-files/${cmpById(r.compound_id).structure_id}`"
                      alt=""
                    />
                    <span v-else class="hint">（没有结构图）</span>
                  </div>
                  <div class="cmp-pop-meta">
                    <b>{{ cmpById(r.compound_id).code || '—' }}</b>
                    <span>{{ cmpById(r.compound_id).name || '（未命名）' }}</span>
                    <!-- 分子式那一行右边顺手放「移除」：引错了化合物就摘掉关联，行留着 -->
                    <div class="cmp-pop-line">
                      <span class="mono">
                        {{ cmpById(r.compound_id).formula || '' }}
                        <template v-if="cmpById(r.compound_id).mw">· MW {{ round(cmpById(r.compound_id).mw, 2) }}</template>
                      </span>
                      <button v-if="!locked" type="button" class="cmp-pop-unlink" title="解绑这个化合物，行留着" @click.stop="unlinkCompound(r)">
                        移除
                      </button>
                    </div>
                    <div v-if="cmpById(r.compound_id).cas" class="cmp-pop-line">
                      <span class="mono">CAS {{ cmpById(r.compound_id).cas }}</span>
                    </div>
                  </div>
                </div>

                <!-- 外部试剂的结构（按名字联网查 SMILES → 本地画）：LDA / BnBr 这种没挂库的 -->
                <div
                  v-if="preview.open && preview.row === r && extPreview.row === r"
                  class="cmp-pop is-pinned"
                >
                  <button type="button" class="cmp-pop-x" title="关闭" @click.stop="unpinPreview">
                    <Icon name="x" :size="11" />
                  </button>
                  <div class="cmp-pop-fig">
                    <img v-if="extPreview.svg" :src="svgDataUri(extPreview.svg)" alt="" />
                    <span v-else class="hint">{{ extPreview.loading ? '查结构中…' : extPreview.error || '没有结构' }}</span>
                  </div>
                  <div class="cmp-pop-meta">
                    <b>{{ r.name || '—' }}</b>
                    <span>{{ (extPreview.info && (extPreview.info.name || extPreview.info.formula)) || '（外部数据库）' }}</span>
                    <div class="cmp-pop-line">
                      <span class="mono">
                        {{ (extPreview.info && extPreview.info.formula) || '' }}
                        <template v-if="extPreview.info && extPreview.info.mw">· MW {{ extPreview.info.mw }}</template>
                      </span>
                      <span class="cmp-pop-src" :class="{ warn: extMwMismatch(r) }">
                        {{ extMwMismatch(r) ? `小心：MW 对不上（这行 ${r.mw}）` : 'PubChem' }}
                      </span>
                    </div>
                    <div v-if="extPreview.info && Array.isArray(extPreview.info.cas) && extPreview.info.cas.length" class="cmp-pop-line">
                      <span class="mono">CAS {{ extPreview.info.cas[0] }}</span>
                    </div>
                  </div>
                </div>

                <!-- 输名字时的候选（带结构缩略图，最多 8 条） -->
                <div v-if="picker.open && picker.row === r" class="cmp-pick" @mousedown.prevent>
                  <button
                    v-for="(c, ci) in picker.items"
                    :key="c._dict ? `d:${c.name}` : c.id"
                    type="button"
                    :class="{ on: ci === picker.index }"
                    @click.stop="pickInline(r, c)"
                    @mouseenter="picker.index = ci"
                  >
                    <img v-if="c.structure_id" class="cmp-pick-fig" :src="`/api/compound-files/${c.structure_id}`" alt="" />
                    <span v-else class="cmp-pick-fig cmp-pick-fig-empty" />
                    <span class="cmp-pick-code mono">{{ c._dict ? '用过' : (c.code || '—') }}</span>
                    <span class="cmp-pick-name">{{ c.name || '（未命名）' }}</span>
                    <span class="cmp-pick-meta mono"><template v-if="c._dict"><template v-if="c.mw">MW {{ Number(c.mw).toFixed(2) }}</template><template v-else-if="c.conc">{{ round(c.conc, 2) }}M</template><template v-if="saneDensity(c.density)"> · ρ {{ round(c.density, 2) }}</template><template v-if="c.role"> · {{ c.role }}</template></template><template v-else>{{ c.formula || '' }}<template v-if="c.mw"> · {{ round(c.mw, 2) }}</template><template v-else-if="c.conc"> · {{ round(c.conc, 2) }}M</template></template></span>
                  </button>
                  <div v-if="!picker.items.length" class="cmp-pick-empty">化合物库和「用过的试剂」里都没有「{{ picker.q }}」</div>
                </div>
              </td>
              <td>
                <!-- 溶剂只记「用了多少量」：分子量 / 当量 / mmol 三格都不填，也就不会算出 17 µL 那种数 -->
                <span v-if="isSolvent(r)" class="sol-blank">—</span>
                <input v-else class="n mw-cell" data-f="mwcell" :value="mwDisplay(r)" :disabled="locked" @input="onMwInput($event, r)" @change="onMw(r)" @focus="r._mwEditing = true; focusHint(r, 'mwcell'); $event.target.select()" @blur="r._mwEditing = false; onMw(r); blurHint()" @keydown="onKeydown($event, r, 'mwcell')" />
              </td>
              <td>
                <span v-if="isSolvent(r)" class="sol-blank">—</span>
                <input v-else class="n" data-f="eq" inputmode="decimal" :value="eqDisplay(r)" :disabled="locked" @input="onEqInput($event, r)" @change="onEq(r)" @focus="r._eqEditing = true; focusHint(r, 'eq'); $event.target.select()" @blur="r._eqEditing = false; onEq(r); blurHint()" @keydown="onKeydown($event, r, 'eq')" />
              </td>
              <td>
                <span v-if="isSolvent(r)" class="sol-blank">—</span>
                <input v-else class="n calc" data-f="mmol" inputmode="decimal" :value="r.mmol ?? ''" :disabled="locked" @input="onMmolInput($event, r)" @change="onMmol(r)" @focus="focusHint(r, 'mmol'); $event.target.select()" @blur="blurHint" @keydown="onKeydown($event, r, 'mmol')" />
              </td>
              <td class="amount-td" :data-kind="rowKind(r)">
                <!-- 值就是 r.amountText 本身：边打字只解析不回写（回写会把光标顶走、字被吃成「3mL23」），失焦才规整成「3 mL」 -->
                <input class="n calc amount-cell" data-f="amount" :value="r.amountText" :disabled="locked" @input="onAmountInput($event, r)" @change="onAmount(r)" @focus="focusHint(r, 'amount'); $event.target.select()" @blur="onAmount(r); blurHint()" @keydown="onKeydown($event, r, 'amount')" />
              </td>
              <td class="note-td">
                <input class="note-cell" data-f="note" :value="r.note" placeholder="" :disabled="locked" @input="r.note = $event.target.value" @change="notify()" />
                <button
                  v-if="!locked && showCheck && hasName(r)"
                  type="button"
                  class="note-check noprint"
                  :title="`核对「${r.name}」在试剂库里的分子量 / 密度 / 固体还是液体`"
                  @click.stop="openCheck(r, $event)"
                >
                  核对
                </button>
                <div v-if="checkRow === r" class="check-menu" :class="{ 'is-up': checkUp }" @click.stop>
                  <div class="check-name">
                    <span class="check-nm">{{ r.name }}</span>
                    <span class="check-meta mono">{{ r.mwText ? `MW ${r.mwText}` : 'MW 空着' }}</span>
                  </div>
                  <div class="check-line">
                    <span class="check-cap">密度</span>
                    <!-- **密度可以手填**：PubChem 没有的词条（缩写字、自造名）也能量体积。
                         填了就同时记进试剂库，下次打这个名自动带上。 -->
                    <input
                      class="check-num mono"
                      inputmode="decimal"
                      :value="r.density ?? ''"
                      :placeholder="'缺'"
                      :disabled="locked"
                      @click.stop
                      @change="setDensity(r, $event.target.value)"
                    />
                    <span class="check-hint">
                      {{ r.solid ? '按固体记（不折体积）'
                        : saneDensity(r.density) ? '会按密度折成 mL / µL'
                          : '缺密度：填上才折体积' }}
                    </span>
                  </div>
                  <div class="check-line">
                    <span class="check-cap">形态</span>
                    <button type="button" class="check-chip" :class="{ on: r.solid }" @click="setSolid(r, 1)">固体</button>
                    <button type="button" class="check-chip" :class="{ on: !r.solid }" @click="setSolid(r, 0)">液体</button>
                  </div>
                  <div class="check-acts">
                    <button type="button" class="check-act" :disabled="checkBusy" @click="recheck(r)">按 PubChem 重查</button>
                    <button type="button" class="check-act" @click="openReagentLib(r); checkRow = null">去试剂库</button>
                  </div>
                </div>
              </td>
              <td class="rowend">
                <button v-if="!locked" class="del noprint" title="删除该行" @click="removeRow(r)"><Icon name="x" :size="12" /></button>
              </td>
            </tr>
          </template>
        </template>
      </tbody>
      <tfoot>
        <!-- 原来这里有一行「合计」（规模 / 固体 / 溶剂 / 瓶与磁子 + 右下角算式）。
             用户说没什么用处、圈出来让删，就整行撤了：规模在右上角「反应规模」里本来就有，
             溶剂、用量每行都写着。-> 变量块直接接在最后一条试剂下面。 -->
        <!-- 变量（一次筛选里换的那几样）：接在合计线下面，跟投料表同一套格子 -->
        <slot name="vars" />
      </tfoot>
    </table>

    <!-- 表尾那排操作管的是整条记录（加试剂 / 加一步 / 套用配方…），摆在投料表外面 -->
    <div v-if="!locked" class="rtable-tools noprint">
      <div class="add-cell">
        <button class="add-row" @click="addRow(steps.length)"><Icon name="plus" :size="12" /> 添加试剂</button>
        <button class="add-row" @click="addSolvent"><Icon name="plus" :size="12" /> 加溶剂</button>
        <button class="add-row" title="再开一步：一条记录里连做两步（第二步的产物就是结果块里那个）" @click="addStep">
          <Icon name="plus" :size="12" /> 加一步
        </button>
        <button class="add-row" @click="openLib"><Icon name="flask" :size="12" /> 从试剂库选</button>
        <button class="add-row" title="按固体 → 液体 → 溶剂重排（会改存盘顺序）" @click="sortByPhase">
          <Icon name="down" :size="12" /> 按相态整理
        </button>
        <!-- 用量小数位：质量和体积分开设（称量和量体积的精度本来就不是一回事） -->
        <span class="prec-wrap">
          <button
            class="add-row"
            :title="`用量小数位：质量 ${amountDecimals() || '自适应'}、体积 ${volumeDecimals() || '自适应'}（点开改）`"
            @mousedown.prevent
            @click.stop="precOpen = !precOpen; if (precOpen) markPopupOpen()"
          >
            <Icon name="hash" :size="12" /> {{ precLabel }}
          </button>
          <div v-if="precOpen" class="qmenu prec-menu" @mousedown.prevent>
            <div v-for="row in precRows" :key="row.key" class="prec-row">
              <span class="prec-lbl">{{ row.label }}</span>
              <span class="prec-chips">
                <button
                  v-for="v in PREC_STEPS"
                  :key="v"
                  type="button"
                  class="qchip"
                  :class="{ 'is-on': row.cur === v }"
                  @click.stop="setPrec(row.key, v)"
                >
                  {{ v || '自适应' }}
                </button>
              </span>
            </div>
          </div>
        </span>
        <span class="spacer" />
        <button class="add-row" @click="emit('recipe')"><Icon name="copy" :size="12" /> 套用配方</button>
      </div>
    </div>

    <AppModal v-if="libOpen" :model-value="libOpen" title="从试剂库选一个" :show-footer="false" width="520px" @close="libOpen = false">
      <input v-model="libQ" class="lib-search" placeholder="搜试剂名 / 组分…" spellcheck="false" />
      <div v-if="libLoading" class="lib-empty">读取中…</div>
      <div v-else-if="!libShown.length" class="lib-empty">试剂库里没有匹配的条目。</div>
      <div v-else class="lib-list">
        <button v-for="it in libShown" :key="it.name" type="button" class="lib-row" @click="pickFromLib(it)">
          <span class="lib-name">
            {{ it.name }}
            <!-- 这个试剂用过的当量；点哪颗就用哪颗（点整行 = 用得最多的那个） -->
            <span v-if="it.variants && it.variants.length" class="lib-vars">
              <span
                v-for="v in it.variants"
                :key="v.vkey || v.eq + '|' + v.role"
                class="lib-var"
                :class="{ 'is-on': it.defaultEq === v.eq, 'is-none': !v.eq }"
                role="button"
                tabindex="0"
                @click.stop="pickFromLib(it, v)"
                @keydown.enter.stop="pickFromLib(it, v)"
              >
                {{ variantText(v) }}<em v-if="v.n > 1">×{{ v.n }}</em>
              </span>
            </span>
          </span>
          <span class="lib-role">{{ it.role || '试剂' }}</span>
          <span class="lib-meta mono"><template v-if="it.conc">= {{ Number(it.conc).toFixed(2) }} M</template><template v-else-if="it.mw != null">{{ Number(it.mw).toFixed(2) }}<template v-if="it.per_mmol_g"> · 1 mmol {{ it.per_mmol_g }} g</template><template v-if="it.per_mmol_ul"> / {{ it.per_mmol_ul }} µL</template></template></span>
        </button>
      </div>
    </AppModal>

    <AppModal
      v-if="browse.open"
      title="从化合物库选一个"
      :show-footer="false"
      width="600px"
      @close="browseClose"
    >
      <input
        class="input mono"
        v-model="browse.q"
        placeholder="搜编号 / 名称 / CAS / 分子式（如 1a、苯甲醛、1794-48-5）"
        style="width: 100%; margin-bottom: 10px"
        @input="onBrowseInput"
        @keydown="browseKey"
        v-focus
      />
      <div class="cmp-browse" @mouseleave="browse.index = -1">
        <button
          v-for="(c, ci) in browse.items"
          :key="c.id"
          type="button"
          :class="{ on: ci === browse.index }"
          @click="browsePick(c)"
          @mouseenter="browse.index = ci"
        >
          <span class="cmp-browse-fig">
            <img v-if="c.structure_id" :src="`/api/compound-files/${c.structure_id}`" alt="" />
          </span>
          <span class="cmp-browse-code mono">{{ c.code || '—' }}</span>
          <span class="cmp-browse-name">{{ c.name || '（未命名）' }}</span>
          <span class="cmp-browse-meta mono">{{ c.formula || '' }}<template v-if="c.mw"> · {{ round(c.mw, 2) }}</template></span>
        </button>
        <div v-if="!browse.items.length" class="hint" style="padding: 12px 2px">无匹配化合物</div>
      </div>
      <div class="hint" style="margin-top: 8px">点击即选用该化合物；<kbd>Esc</kbd> 或点击对话框外侧关闭。</div>
    </AppModal>

  </section>
</template>
