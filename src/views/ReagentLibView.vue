<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Icon from '../components/Icon.vue';
import AppButton from '../components/AppButton.vue';
import SidePane from '../components/SidePane.vue';
import SidePaneItem from '../components/SidePaneItem.vue';
import SearchBox from '../components/SearchBox.vue';
import ReagentStructure from '../components/ReagentStructure.vue';
import { api } from '../api.js';
import { store } from '../store.js';
import { useRoute } from 'vue-router';
import { confirm, prompt, toast } from '../lib/feedback.js';
import { ROLE_EN, roleTone, variantText } from '../lib/reagent.js';
import { useColResize } from '../lib/colresize.js';
import { uiGet, uiSetIfChanged } from '../lib/uiprefs.js';
import { LOOKUP_SITES, nameInfo } from '../lib/lookup.js';
import { ctxMenu, openCtxMenu, CTX_SEP } from '../lib/ctxmenu.js';
import { keepNativeMenu, setPageMenu } from '../lib/pagemenu.js';
import { onBeforeUnmount, reactive } from 'vue';
import { router } from '../router.js';

// 自定义检索站点（设置里加的）：url 模板里 {name} 换成试剂名
const customSites = ref([]);

/** 表格列宽（拖表头右边界，宽度存 uiprefs 的 colw:reagents） */
const COLDEFS = [
  { key: 'structure', label: '结构', w: 58 },
  { key: 'full_name', label: '实际名字', w: 320 },
  { key: 'name', label: '别名（简写）', w: 100 },
  { key: 'cas', label: 'CAS', w: 100 },
  { key: 'role', label: '角色', w: 84 },
  { key: 'mw', label: '分子量', w: 70 },
  { key: 'dens', label: '密度 / 浓度', w: 90 },
  { key: 'per', label: '1 mmol 折算', w: 90 },
  { key: 'used', label: '次数', w: 40 },
  { key: 'live', label: '在用', w: 40 },
  { key: 'when', label: '最近使用', w: 90 },
  { key: 'more', label: '', w: 26 },
];
// 旧版列宽（没有 full_name / cas 两列）会把新布局按旧 key 分配歪：检测到就清掉，回新默认值
const oldReagentColw = uiGet('colw:reagents', null);
if (oldReagentColw && typeof oldReagentColw === 'object'
  && (!Object.prototype.hasOwnProperty.call(oldReagentColw, 'full_name')
    || !Object.prototype.hasOwnProperty.call(oldReagentColw, 'cas')
    || !Object.prototype.hasOwnProperty.call(oldReagentColw, 'structure'))) {
  uiSetIfChanged('colw:reagents', null);
}
const { tableEl, start: startResize, colStyle } = useColResize(
  'reagents',
  Object.fromEntries(COLDEFS.map((c) => [c.key, c.w]))
);

/** 外部库链接：常显 / 悬停才出现（设置 › 界面 › 试剂库链接） */
const linksMode = ref(uiGet('reagentLinks', 'always'));
const sitesOpen = ref(false);
const sitesDraft = ref([]);

// 查不到时给的外部检索入口：内置那几家 + 自己加的
const extSites = (name) => {
  const builtin = LOOKUP_SITES.map((s) => ({ label: s.short || s.label, href: s.url({ name }) })).filter((s) => s.href);
  const mine = customSites.value
    .map((s) => ({ label: s.label, href: String(s.url || '').replace(/\{name\}/g, encodeURIComponent(name)) }))
    .filter((s) => s.href);
  return [...builtin, ...mine];
};

/** 名称 → { cid, cas }（跟「核对」抓取是同一条链路：/api/lookup?q=），按名字缓存 */
const idCache = new Map();
/** 给模板用的同一份结果（异步解析完就地出现链接） */
const idsMap = reactive({});
// 试剂名后面那排外部库：一律两位，省地方（完整名字在 title 里）

async function idsOf(name) {
  if (idCache.has(name)) return idCache.get(name);
  let ids = { name };
  try {
    const info = await nameInfo(name);
    if (info) ids = { name, cid: info.cid || '', cas: (info.cas && info.cas[0]) || '' };
  } catch {
    /* 查不到就只按名字搜 */
  }
  idCache.set(name, ids);
  idsMap[name] = ids;
  return ids;
}

/** 这一行能用的外部库链接（短名 + 直达地址）；没解析出来就空 */
function sitesForRow(it) {
  const ids = idsMap[it.name];
  if (!ids) return [];
  return LOOKUP_SITES.map((s) => ({ key: s.key, label: s.short || s.label, href: s.url(ids) })).filter((x) => x.href);
}

/** 后台把当前列表里的试剂逐个解析（限 3 个并发，别把网络打满） */
let idsRun = false;
async function fillIds() {
  if (idsRun) return;
  idsRun = true;
  const names = shown.value.map((x) => x.name).filter((n) => !idCache.has(n));
  const queue = names.slice();
  const worker = async () => {
    while (queue.length) {
      const n = queue.shift();
      try {
        await idsOf(n);
      } catch {
        /* 查不到就算了，链接那一列留空 */
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  idsRun = false;
}

function openUrl(href) {
  if (!href) return;
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
}

/**
 * 行尾「⋯」菜单：改名 / 删除 + **外部库直达**。
 * 外部库先用「名字」查一次 cid / cas（`/api/lookup`，跟我们抓 PubChem 是同一条链路），
 * 解析出来就是 `…/compound/<cid>` 这种**直接落在化合物页**的地址，不是搜索结果页。
 * 解析要一点时间：先把菜单开出来（放一条「解析中…」），回来后替换成真实链接。
 */
function rowMenu(ev, it) {
  const base = [
    { key: 'rename', label: '改别名（简写）' },
    { key: 'fullname', label: '改实际名字' },
    { key: 'cas', label: '改 CAS 号' },
    { key: 'del', label: '删除', danger: true },
    CTX_SEP,
  ];
  let links = [];
  openCtxMenu(ev, [...base, { key: 'loading', label: '正在解析化合物编号…', disabled: true }], (key) => {
    if (key === 'rename') return renameEntry(it);
    if (key === 'fullname') return editMeta(it, 'full_name');
    if (key === 'cas') return editMeta(it, 'cas');
    if (key === 'del') return removeEntry(it);
    if (key === 'sites') return openSites();
    if (key.startsWith('site:')) {
      const one = links.find((l) => l.key === key);
      if (one) openUrl(one.href);
    }
  });
  const seq = ctxMenu.seq;
  void idsOf(it.name).then((ids) => {
    // 等待期间关了菜单 / 又右键了别的行：这次解析结果作废，别覆盖新菜单
    if (!ctxMenu.open || ctxMenu.seq !== seq) return;
    links = LOOKUP_SITES.concat(customSites.value.map((s) => ({
      key: 'custom:' + s.label,
      label: s.label,
      url: (x) => String(s.url || '').replace(/\{name\}/g, encodeURIComponent(x.name || '')),
    })))
      .map((site) => ({ key: 'site:' + site.key, label: site.label, href: site.url(ids) }))
      .filter((l) => l.href);
    const items = [
      ...base,
      ...links.map((l) => ({ key: l.key, label: `在 ${l.label} 打开` })),
      ...(links.length ? [CTX_SEP] : []),
      { key: 'sites', label: '检索站点…' },
    ];
    // 菜单是响应式的：替换掉 items 就会就地刷新
    ctxMenu.items = items;
  });
}

/** 改实际名字 / CAS：只补库条目的说明，不改记录里用来显示的简写。 */
async function editMeta(it, field) {
  const cas = field === 'cas';
  const v = await prompt({
    title: cas ? `「${it.name}」的 CAS 号` : `「${it.name}」的实际名字`,
    placeholder: cas ? '例如 2622-14-2' : '例如 tricyclohexylphosphane',
    value: String(it[field] || ''),
    confirmText: '保存',
    allowEmpty: true,
  });
  if (v === null) return;
  try {
    await api.reagentPatch(it.key || it.name.toLowerCase(), { [field]: v.trim() });
    await load();
    toast('已保存', 'ok', 1800);
  } catch (e) {
    toast(e.message || '没存上', 'err');
  }
}

/** 本页的空白处右键：试剂库自己的那几件事，其余交给通用菜单 */
function pageMenuHere(ev) {
  openCtxMenu(
    ev,
    [
      { key: 'reload', label: '刷新试剂库' },
      { key: 'checkAll', label: pendingCount.value ? `全部核对（${pendingCount.value}）` : '全部核对' },
      { key: 'sites', label: '检索站点…' },
      CTX_SEP,
      { key: 'lib', label: '实验记录', icon: 'file' },
      { key: 'settings', label: '设置', icon: 'settings' },
    ],
    async (key) => {
      if (key === 'reload') return load();
      if (key === 'checkAll') return verifyAll();
      if (key === 'sites') return openSites();
      if (key === 'lib') return router.push('/list');
      if (key === 'settings') return router.push('/settings');
    }
  );
}

async function openSites() {
  try {
    customSites.value = await api.lookupSites();
  } catch {
    customSites.value = [];
  }
  sitesDraft.value = customSites.value.map((s) => ({ ...s }));
  if (!sitesDraft.value.length) sitesDraft.value.push({ label: '', url: '' });
  sitesOpen.value = true;
}
async function saveSites() {
  try {
    const r = await api.saveLookupSites(sitesDraft.value.filter((s) => String(s.label || '').trim() && String(s.url || '').trim()));
    customSites.value = r.items || [];
    sitesOpen.value = false;
    toast(`检索站点已保存（${(r.items || []).length} 个）`, 'ok', 2000);
  } catch (e) {
    toast(e.message || '没存上', 'err');
  }
}

/** 单击行延迟复制，等一等双击；双击字段就变成对应的小输入框（就地改） */
const edit = reactive({ key: '', field: '', value: '' });
let rowCopyTimer = 0;
function stopCopyTimer() {
  if (rowCopyTimer) {
    clearTimeout(rowCopyTimer);
    rowCopyTimer = 0;
  }
}
function onRowClick(it) {
  stopCopyTimer();
  rowCopyTimer = setTimeout(() => {
    rowCopyTimer = 0;
    void copyName(it);
  }, 220);
}
const isEditing = (it, field) => edit.key === (it.key || it.name.toLowerCase()) && edit.field === field;
const varsOpen = reactive({});
const VAR_PREVIEW = 4;
const visibleVariants = (it) => {
  const all = it.variants || [];
  return varsOpen[it.key || it.name.toLowerCase()] ? all : all.slice(0, VAR_PREVIEW);
};
function toggleVars(it) {
  const key = it.key || it.name.toLowerCase();
  varsOpen[key] = !varsOpen[key];
}
function startEdit(it, field) {
  stopCopyTimer();
  const key = it.key || it.name.toLowerCase();
  if (edit.key === key && edit.field === field) return;
  edit.key = key;
  edit.field = field;
  edit.value = field === 'mw'
    ? (it.mw == null ? '' : String(it.mw))
    : field === 'density'
      ? (it.density == null ? '' : String(it.density))
      : String(it[field] || '');
  nextTick(() => {
    const el = tableEl.value && tableEl.value.querySelector('.rl-inline-edit');
    if (el) {
      el.focus();
      if (el.select) el.select();
    }
  });
}
function cancelEdit() {
  edit.key = '';
  edit.field = '';
  edit.value = '';
}
/** 中文输入法按 Enter 是选字，不是保存；等 composition 结束再认 Enter。 */
function onInlineEnter(it, ev) {
  if (ev.isComposing || ev.keyCode === 229) return;
  ev.preventDefault();
  ev.stopPropagation();
  commitEdit(it);
}
/** 双击保存：别名走全部记录同步的改名；MW/密度写库并标 manual；名字 / CAS 写库。 */
async function commitEdit(it) {
  if (!edit.key) return;
  const field = edit.field;
  const raw = edit.value;
  const key = edit.key;
  cancelEdit();
  if (field === 'name') {
    const name = String(raw).trim();
    if (!name) return toast('别名不能为空', 'warn', 2000);
    if (name === it.name) return;
    try {
      await api.reagentRename(key, name);
      await load();
      toast(`别名改为「${name}」`, 'ok', 2200);
    } catch (e) {
      toast(e.message || '没改成', 'err');
    }
    return;
  }
  if (field === 'mw' || field === 'density') {
    const v = String(raw).trim();
    const n = v === '' ? null : Number(v);
    if (v !== '' && !Number.isFinite(n)) return toast(field === 'mw' ? '分子量要是个数字' : '密度要是个数字', 'warn', 2200);
    if (n === (it[field] == null ? null : Number(it[field]))) return;
    try {
      await api.reagentPatch(key, { [field]: n });
      await load();
      toast('已保存（以后核对不会再覆盖它）', 'ok', 2200);
    } catch (e) {
      toast(e.message || '没存上', 'err');
    }
    return;
  }
  const value = String(raw).trim();
  if (value === String(it[field] || '').trim()) return;
  try {
    await api.reagentPatch(key, { [field]: value });
    await load();
    toast('已保存', 'ok', 1800);
  } catch (e) {
    toast(e.message || '没存上', 'err');
  }
}
import DocGrip from '../components/DocGrip.vue';
import AppModal from '../components/AppModal.vue';
import StructFind from '../components/StructFind.vue';

/**
 * 试剂库 = 「用过的试剂」的完整版。
 * 数据全从投料行汇总（服务端 /api/reagents）：同一个名字取最近一次的组分 / 分子量 /
 * 浓度 / 密度，再折一个「1 mmol ≈ 多少 g / 多少 µL」，称量的时候直接照着抄。
 */
const items = ref([]);
const route = useRoute();
// 从投料表的「核对 → 去试剂库」跳过来时 ?q=试剂名，直接筛到那一个
const q = ref(String(route.query.q || ''));
/** 「按结构找」弹窗：记不住名字时画结构，查到名字再填进搜索框 */
const structOpen = ref(false);
const loading = ref(true);

const cats = ref([]);
const hideUncat = ref(false);   // 「未分类」桶删掉后只隐藏这一项，试剂仍在「全部」
const activeCat = ref('all');   // all | none | 分类 id
const catOpen = ref(false);
const catDraft = reactive({ id: '', name: '', match: 'any', rules: [] });
const RULE_FIELDS = [
  { key: 'name', label: '别名（简写）' },
  { key: 'full_name', label: '实际名字' },
  { key: 'cas', label: 'CAS' },
  { key: 'role', label: '角色' },
];
const RULE_OPS = [
  { key: 'contains', label: '包含' },
  { key: 'not_contains', label: '不包含' },
  { key: 'equals', label: '等于' },
  { key: 'starts', label: '开头是' },
];
const norm = (s) => String(s == null ? '' : s).toLowerCase();
function ruleHit(it, r) {
  const got = norm(it[r.field]);
  const val = norm(r.value).trim();
  if (!val) return false;
  if (r.op === 'contains') return got.includes(val);
  if (r.op === 'not_contains') return !got.includes(val);
  if (r.op === 'equals') return got.trim() === val;
  if (r.op === 'starts') return got.startsWith(val);
  return false;
}
function catMatches(cat, it) {
  const rules = (cat.rules || []).filter((r) => r && String(r.value || '').trim());
  if (!rules.length) return false;
  return (cat.match === 'all' ? rules.every((r) => ruleHit(it, r)) : rules.some((r) => ruleHit(it, r)));
}
const catHitIds = computed(() => {
  const out = new Map();
  for (const c of cats.value) {
    out.set(c.id, new Set(items.value.filter((it) => catMatches(c, it)).map((it) => it.key || it.name.toLowerCase())));
  }
  return out;
});
const anyCatIds = computed(() => {
  const out = new Set();
  for (const set of catHitIds.value.values()) for (const k of set) out.add(k);
  return out;
});
const uncategorizedCount = computed(() => items.value.filter((it) => !anyCatIds.value.has(it.key || it.name.toLowerCase())).length);
const catCount = (id) => (catHitIds.value.get(id) || new Set()).size;
function toggleCat(id) {
  activeCat.value = activeCat.value === id ? 'all' : id;
}
function blankRule() {
  return { field: 'name', op: 'contains', value: '' };
}
function openNewCat() {
  catDraft.id = '';
  catDraft.name = '';
  catDraft.match = 'any';
  catDraft.rules = [blankRule()];
  catOpen.value = true;
}
function openEditCat(c) {
  catDraft.id = c.id;
  catDraft.name = c.name;
  catDraft.match = c.match === 'all' ? 'all' : 'any';
  catDraft.rules = (c.rules || []).map((r) => ({ ...r }));
  if (!catDraft.rules.length) catDraft.rules = [blankRule()];
  catOpen.value = true;
}
function addCatRule() {
  catDraft.rules.push(blankRule());
}
async function saveCat() {
  const name = String(catDraft.name || '').trim();
  if (!name) return toast('分类名不能为空', 'warn', 2000);
  const rules = catDraft.rules
    .map((r) => ({ field: r.field, op: r.op, value: String(r.value || '').trim() }))
    .filter((r) => r.value);
  if (!rules.length) return toast('至少要有一条条件', 'warn', 2200);
  const item = { id: catDraft.id || '', name, match: catDraft.match === 'all' ? 'all' : 'any', rules };
  const next = catDraft.id ? cats.value.map((c) => (c.id === catDraft.id ? item : c)) : [...cats.value, item];
  try {
    cats.value = await api.saveReagentCats(next);
    catOpen.value = false;
    toast('已保存分类', 'ok', 1800);
  } catch (e) {
    toast(e.message || '没存上', 'err');
  }
}
async function removeReagentCat(c) {
  if (!c?.id) return;
  const okd = await confirm({ title: `删除分类「${c.name}」？`, body: '只删分类规则，不改任何试剂。', danger: true, confirmText: '删除' });
  if (!okd) return;
  try {
    cats.value = await api.saveReagentCats(cats.value.filter((x) => x.id !== c.id));
    if (activeCat.value === c.id) activeCat.value = 'all';
    if (catDraft.id === c.id) catOpen.value = false;
    toast('已删除分类', 'ok', 1800);
  } catch (e) {
    toast(e.message || '没删成', 'err');
  }
}
async function deleteCat() {
  if (!catDraft.id) return;
  await removeReagentCat({ id: catDraft.id, name: catDraft.name });
}
async function loadCats() {
  try {
    const st = await api.reagentCatsState();
    cats.value = st.items;
    hideUncat.value = st.hideUncat;
  } catch {
    cats.value = [];
  }
}

/** 「删除」未分类：它没有规则可删，只是从侧栏隐藏这个桶；试剂都还在「全部」里 */
async function deleteUncatBucket() {
  const okd = await confirm({
    title: '删除「未分类」这个分类？',
    body: '只是从侧栏隐藏「未分类」；没命中任何分类的试剂仍然在「全部」里。分类规则和试剂都不动。之后可从侧栏空白处右键恢复。',
    confirmText: '删除',
    danger: true,
  });
  if (!okd) return;
  try {
    hideUncat.value = await api.saveReagentUncatHidden(true);
    if (activeCat.value === 'none') activeCat.value = 'all';
    toast('已删除「未分类」', 'ok', 1800);
  } catch (e) {
    toast(e.message || '没删成', 'err');
  }
}
async function restoreUncatBucket() {
  try {
    hideUncat.value = await api.saveReagentUncatHidden(false);
    toast('已恢复「未分类」', 'ok', 1800);
  } catch (e) {
    toast(e.message || '没恢复成', 'err');
  }
}

/**
 * 试剂库分类侧栏每一项自己的右键菜单：全部 / 未分类 / 自定义分类。
 * 「全部」和「未分类」只是筛选桶（没有编辑 / 删除），自定义分类多出编辑规则和删除。
 * 不挂这个的话，事件会冒泡到页面菜单，变成「刷新试剂库 / 全部核对」那一套，对着一个分类并不对症。
 */
function reagentCatMenu(ev, kind, c = null) {
  if (keepNativeMenu(ev)) return;
  /** @type {any[]} */
  const items = [];
  if (kind === 'all') {
    items.push(
      { key: 'show', label: '查看全部试剂', icon: 'search', disabled: activeCat.value === 'all' },
      { key: 'refresh', label: '刷新试剂库', icon: 'down' },
      { key: 'verify', label: pendingCount.value ? `全部核对（${pendingCount.value}）` : '全部核对', icon: 'check' },
      CTX_SEP,
      { key: 'newcat', label: '新建分类…', icon: 'plus' },
      ...(hideUncat.value ? [{ key: 'restoreUncat', label: '恢复「未分类」', icon: 'search' }] : [])
    );
  } else if (kind === 'none') {
    items.push(
      { key: 'show', label: '只看未分类', icon: 'search', disabled: activeCat.value === 'none' },
      { key: 'newcat', label: '新建分类…', icon: 'plus' },
      { key: 'refresh', label: '刷新试剂库', icon: 'down' },
      CTX_SEP,
      { key: 'delete', label: '删除分类…', icon: 'trash', danger: true }
    );
  } else {
    items.push(
      { key: 'show', label: activeCat.value === c.id ? '显示全部' : `只看「${c.name}」`, icon: 'search' },
      { key: 'edit', label: '编辑分类规则…', icon: 'edit' },
      { key: 'newcat', label: '新建分类…', icon: 'plus' },
      CTX_SEP,
      { key: 'delete', label: '删除分类…', icon: 'trash', danger: true }
    );
  }
  openCtxMenu(ev, items, async (key) => {
    if (key === 'show') activeCat.value = kind === 'all' ? 'all' : kind === 'none' ? 'none' : activeCat.value === c.id ? 'all' : c.id;
    else if (key === 'edit') openEditCat(c);
    else if (key === 'newcat') openNewCat();
    else if (key === 'delete') await (kind === 'none' ? deleteUncatBucket() : removeReagentCat(c));
    else if (key === 'refresh') await load();
    else if (key === 'verify') await verifyAll();
    else if (key === 'restoreUncat') await restoreUncatBucket();
  });
}

/** 分类侧栏空白处（标题 / 搜索框以外的缝）的右键：只给侧栏这几件事 */
function reagentSideMenu(ev) {
  if (keepNativeMenu(ev)) return;
  if (ev.target?.closest?.('.side-pane-row')) return;
  /** @type {any[]} */
  const items = [
    { key: 'newcat', label: '新建分类…', icon: 'plus' },
    { key: 'refresh', label: '刷新试剂库', icon: 'down' },
    { key: 'verify', label: pendingCount.value ? `全部核对（${pendingCount.value}）` : '全部核对', icon: 'check' },
    { key: 'sites', label: '检索站点…', icon: 'search' },
  ];
  if (hideUncat.value) items.push(CTX_SEP, { key: 'restoreUncat', label: '恢复「未分类」', icon: 'search' });
  openCtxMenu(ev, items, async (key) => {
    if (key === 'newcat') openNewCat();
    else if (key === 'refresh') await load();
    else if (key === 'verify') await verifyAll();
    else if (key === 'sites') await openSites();
    else if (key === 'restoreUncat') await restoreUncatBucket();
  });
}

const shown = computed(() => {
  const k = q.value.trim().toLowerCase();
  const list = !k ? items.value : items.value.filter(
    (it) => String(it.name || '').toLowerCase().includes(k)
      || String(it.full_name || '').toLowerCase().includes(k)
      || String(it.cas || '').toLowerCase().includes(k)
      || String(it.role || '').includes(k)
  );
  if (activeCat.value === 'all') return list;
  if (activeCat.value === 'none') return list.filter((it) => !anyCatIds.value.has(it.key || it.name.toLowerCase()));
  const set = catHitIds.value.get(activeCat.value);
  return set ? list.filter((it) => set.has(it.key || it.name.toLowerCase())) : list;
});

/** 标成固体 / 液体：固体不按密度折体积（TsCl 这种结晶密度折出来是错的） */
async function toggleSolid(it) {
  const next = it.solid ? 0 : 1;
  try {
    await api.reagentPatch(it.key || it.name.toLowerCase(), { solid: next });
    await load();
    toast(next ? `「${it.name}」记成固体：不按密度折体积` : `「${it.name}」记成液体：按密度折体积`, 'ok', 2400);
  } catch (e) {
    toast(e.message || '没存上', 'err');
  }
}

const solidCount = computed(() => items.value.filter((it) => it.solid === 1).length);
/** 固液还没判出来、也还没人点过的 */
const unknownSolid = computed(() => items.value.filter((it) => it.solid == null).length);
const liveCount = computed(() => items.value.filter((it) => it.live > 0).length);
/** 还没联网核对过、MW 又空着的（「全部核对」要挨个查的就是这些） */
const pendingCount = computed(() => items.value.filter((it) => !it.checkedAt && it.role !== '底物').length);
/** 核过了、但三个库都没有的 */
const missCount = computed(() => items.value.filter((it) => it.checkState === 'miss').length);
/** 老条目以前没存实际名字 / CAS：补全时只挑这两格空着的，不挨个点 ✓ */
const metaMissing = computed(() => items.value.filter((it) => !String(it.full_name || '').trim() || !String(it.cas || '').trim()));
const metaMissingCount = computed(() => metaMissing.value.length);

const describe = (r) => {
  const bits = [];
  if (r.full_name) bits.push(r.full_name);
  if (r.cas) bits.push(`CAS ${r.cas}`);
  if (r.mw) bits.push(`MW ${Number(r.mw).toFixed(2)}`);
  if (r.formula) bits.push(r.formula);
  if (r.density) bits.push(`密度 ${r.density}`);
  return bits.join(' · ') || '查到条目但没 MW';
};

/** 核对成功的行轻闪一下（anime.js 只在真正要动时 dynamic import；减少动效时不动） */
async function flashRow(key) {
  await nextTick();
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  const tr = [...document.querySelectorAll('.rl-table tbody tr')].find((el) => el.dataset.reagentKey === key);
  if (!tr) return;
  try {
    const { animate } = await import('animejs');
    animate(tr, {
      backgroundColor: ['rgba(214, 236, 222, 0.92)', 'rgba(214, 236, 222, 0)'],
      duration: 950,
      easing: 'outQuad',
      onComplete: () => tr.style.removeProperty('background-color'),
    });
  } catch {
    /* 动画失败不影响核对结果 */
  }
}

/** 核对一个试剂（PubChem → OPSIN → Wikidata），回来的 MW / 密度写回试剂库 */
const checking = ref('');
async function verify(it) {
  checking.value = it.name;
  try {
    // 手动点的这条一律重查（不信缓存）：改过名 / 上次网不通都靠这一下翻案
    const r = await api.reagentsVerify(it.name, true);
    if (!r || !r.ok) {
      toast(r && r.state === 'error' ? `「${it.name}」没查成：${r.reason || '网络不通'}` : `「${it.name}」三个库都没查到，手填 MW 就行`, 'warn', 3400);
    } else {
      toast(`已核对（${r.source}）：${describe(r)}`, 'ok', 3200);
    }
    await load();
    if (r && r.ok) void flashRow(it.key);
  } catch (e) {
    toast(e.message || '核对失败（可能没联网）', 'err');
  } finally {
    checking.value = '';
  }
}

/** 全部核对：一批一批地喂（服务端一次查 6 个），按钮上直接显示进度 */
const allRun = ref(false);
const allDone = ref(0);
const metaRun = ref(false);
const metaDone = ref(0);
const metaTotal = ref(0);
async function verifyAll() {
  if (allRun.value) return;
  const todo = pendingCount.value;
  const misses = items.value.filter((it) => it.checkState === 'miss').map((it) => it.name);
  if (!todo && !misses.length) return toast('都核对过了，没有要查的', 'ok', 2000);
  allRun.value = true;
  allDone.value = 0;
  let err = 0;
  try {
    if (todo) {
      // 一轮一轮地来，每轮把结果写回列表，看得见条数在动
      for (let round = 0; round < 30; round += 1) {
        const r = await api.reagentsVerifyAll({ limit: 6 });
        const list = (r && r.results) || [];
        if (!list.length) break;
        err += list.filter((x) => x.state === 'error').length;
        allDone.value += list.filter((x) => x.state !== 'error').length;
        await load();
        if (!r.remaining) break;
        if (err >= 4 && allDone.value === 0) break;   // 一直失败多半是网不通，别空转
      }
    } else {
      // 没核过的都核完了 → 把「查不到」的那几个再试一遍（可能上次是网的问题）
      const r = await api.reagentsVerifyAll({ names: misses, force: true });
      allDone.value = ((r && r.results) || []).filter((x) => x.state === 'ok').length;
      await load();
    }
  } catch (e) {
    toast(e.message || '核对失败（可能没联网）', 'err');
  } finally {
    allRun.value = false;
  }
  const left = pendingCount.value;
  if (!allDone.value && err) toast('一个也没查成，像是网不通', 'warn', 3000);
  else if (left) toast(`核对了 ${allDone.value} 个，还有 ${left} 个没查`, 'warn', 3200);
  else toast(todo ? `核对了 ${allDone.value} 个，都有 MW 了` : `重查了 ${allDone.value} 个`, 'ok', 2600);
}

/** 批量补实际名字 / CAS：只补空，不强制覆盖手填值；一批 8 个，按钮上给进度。 */
async function fillMetaMissing() {
  if (metaRun.value || allRun.value) return;
  const names = metaMissing.value.map((it) => it.name);
  if (!names.length) return toast('实际名字和 CAS 都齐了', 'ok', 1800);
  metaRun.value = true;
  metaDone.value = 0;
  metaTotal.value = names.length;
  let err = 0;
  try {
    for (let i = 0; i < names.length; i += 8) {
      const batch = names.slice(i, i + 8);
      const r = await api.reagentsVerifyAll({ names: batch, limit: batch.length, force: false });
      const list = (r && r.results) || [];
      err += list.filter((x) => x.state === 'error').length;
      metaDone.value += list.filter((x) => x.state !== 'error').length;
      await load();
      if (err >= 4 && metaDone.value === 0) break;   // 和全部核对一样：一直失败就别空转
    }
  } catch (e) {
    toast(e.message || '补全失败（可能没联网）', 'err');
  } finally {
    metaRun.value = false;
  }
  const left = metaMissingCount.value;
  if (!metaDone.value && err) toast('一个也没补成，像是网不通', 'warn', 3000);
  else if (left) toast(`补了 ${metaDone.value} 个；还有 ${left} 个查不到 / 没名字，手填或右键改`, 'warn', 3200);
  else toast(`补全了 ${metaDone.value} 个：实际名字 / CAS 都齐了`, 'ok', 2600);
}

async function load() {
  loading.value = true;
  try {
    items.value = await api.reagents(store.project);
  } catch {
    items.value = [];
  } finally {
    loading.value = false;
  }
}
async function loadSites() {
  try {
    customSites.value = await api.lookupSites();
  } catch {
    customSites.value = [];
  }
}

let offPageMenu = null;
onMounted(() => {
  void load().then(() => void fillIds());
  void loadCats();
  void loadSites();
  offPageMenu = setPageMenu(pageMenuHere);
});
onBeforeUnmount(() => {
  if (offPageMenu) offPageMenu();
  stopCopyTimer();
});
watch(() => store.project, load);
watch(shown, () => void fillIds());

/** 改试剂名：所有记录里的这个名字会一起改（不然下次保存又长回旧名字） */
async function renameEntry(it) {
  const name = await prompt({
    title: '改试剂名',
    placeholder: '新的名字',
    value: it.name,
    confirmText: '改名',
  });
  if (!name || name === it.name) return;
  try {
    const r = await api.reagentRename(it.key || it.name.toLowerCase(), name);
    await load();
    toast(`改名：${it.name} → ${r.name || name}`, 'ok', 2400);
  } catch (e) {
    toast(e.message || '没改成', 'err');
  }
}

/** 删掉这一条库条目（记录里的投料行不动）；还有记录在用的，下次保存会重新长出来 */
async function removeEntry(it) {
  const live = Number(it.live) || 0;
  const okd = await confirm({
    title: `删除「${it.name}」这条试剂记录？`,
    body: live
      ? `还有 ${live} 条记录在用这个名字，删掉后它们再保存一次，这条会重新出现。`
      : '它现在没有记录在用，删了就干净了。记录里的投料行不会被动。',
    danger: true,
    confirmText: '删除',
  });
  if (!okd) return;
  try {
    await api.reagentRemove(it.key || it.name.toLowerCase());
    await load();
    toast(`已删除「${it.name}」`, 'ok', 2000);
  } catch (e) {
    toast(e.message || '没删成', 'err');
  }
}

/** 摘掉一颗用法标签：只删这一颗（记录里的投料行不动），下次这条记录再存又会长回来 */
async function dropVariant(it, v) {
  if (!v || !v.vkey) return;
  try {
    await api.reagentVariantRemove(it.name, v.vkey);
    it.variants = (it.variants || []).filter((x) => x.vkey !== v.vkey);
    if (it.defaultEq === v.eq) it.defaultEq = (it.variants[0] || {}).eq ?? null;
    toast(`去掉了「${it.name} ${variantText(v)}」`, 'ok', 1800);
  } catch (e) {
    toast(e.message || '没删成', 'err');
  }
}

/** 点一行就把名字复制走——录记录时多半是要粘到试剂名那一格 */
async function copyName(it) {
  try {
    await navigator.clipboard.writeText(it.name);
    toast(`已复制「${it.name}」`, 'ok', 1600);
  } catch {
    toast('复制不了（浏览器没给权限）', 'warn');
  }
}

const gPer = (it) => (it.per_mmol_g == null ? '' : `${it.per_mmol_g} g`);
const ulPer = (it) => (it.per_mmol_ul == null ? '' : `${it.per_mmol_ul} µL`);
</script>

<template>
  <div class="panes rl-panes">
    <SidePane class="rl-cat-pane" aria-label="分类" @contextmenu="reagentSideMenu">
      <template #head>
        <div class="searchrow">
          <SearchBox v-model="q" placeholder="搜试剂名 / CAS / 角色…" />
          <AppButton variant="ghost" title="新建分类规则" @click="openNewCat">＋ 新建</AppButton>
        </div>
      </template>
      <SidePaneItem label="全部" :count="items.length" :active="activeCat === 'all'" @select="activeCat = 'all'" @contextmenu="reagentCatMenu($event, 'all')" />
      <SidePaneItem
        v-for="c in cats"
        :key="c.id"
        :label="c.name"
        :count="catCount(c.id)"
        :active="activeCat === c.id"
        editable
        @select="toggleCat(c.id)"
        @edit="openEditCat(c)"
        @contextmenu="reagentCatMenu($event, 'cat', c)"
      />
      <SidePaneItem v-if="!hideUncat" label="未分类" :count="uncategorizedCount" :active="activeCat === 'none'" @select="toggleCat('none')" @contextmenu="reagentCatMenu($event, 'none')" />
    </SidePane>
    <div class="single rl-single">
      <div class="inner">
        <DocGrip />
      <header class="page-head rl-head">
        <div>
          <h1 class="page-title">试剂库</h1>
          <p class="page-desc">
            记录中出现过的试剂汇总：最近一次使用的角色、分子量、密度 / 浓度，以及按 1 mmol 折算的质量与体积。单击一行可复制名称。
          </p>
        </div>
        <div class="rl-tools">
          <AppButton
            :disabled="allRun || metaRun || (!pendingCount && !missCount)"
            @click="verifyAll"
          >
            {{ allRun ? `核对中 ${allDone}${pendingCount ? ` / ${allDone + pendingCount}` : ''}` : pendingCount ? `全部核对（${pendingCount}）` : missCount ? `重查查不到的（${missCount}）` : '都核对过了' }}
          </AppButton>
          <AppButton
            v-if="metaMissingCount || metaRun"
            :disabled="metaRun || allRun"
            @click="fillMetaMissing"
          >
            {{ metaRun ? `补全中 ${metaDone} / ${metaTotal}` : `补全实际名字 / CAS（${metaMissingCount}）` }}
          </AppButton>
          <AppButton @click="openSites">检索站点</AppButton>
          <AppButton title="画得出结构、记不住名字时用" @click="structOpen = true">按结构</AppButton>
        </div>
      </header>

      <AppModal v-if="catOpen" :model-value="catOpen" :title="catDraft.id ? '编辑分类规则' : '新建分类'" confirm-text="保存" width="640px" @close="catOpen = false" @confirm="saveCat">
        <div class="rl-cat-form">
          <label class="rl-cat-field">分类名
            <input v-model="catDraft.name" class="input" placeholder="例如：钯催化剂" spellcheck="false" />
          </label>
          <div class="rl-rule-match">
            <span>满足</span>
            <AppButton :active="catDraft.match === 'any'" @click="catDraft.match = 'any'">任一条件</AppButton>
            <AppButton :active="catDraft.match === 'all'" @click="catDraft.match = 'all'">全部条件</AppButton>
          </div>
          <div v-for="(r, i) in catDraft.rules" :key="i" class="rl-rule-row">
            <select v-model="r.field" class="rl-rule-field">
              <option v-for="f in RULE_FIELDS" :key="f.key" :value="f.key">{{ f.label }}</option>
            </select>
            <select v-model="r.op" class="rl-rule-op">
              <option v-for="o in RULE_OPS" :key="o.key" :value="o.key">{{ o.label }}</option>
            </select>
            <input v-model="r.value" class="rl-rule-val" placeholder="配体 / Pd / 2622-14-2" spellcheck="false" />
            <button type="button" class="rl-rule-x" title="删除这一条" @click="catDraft.rules.splice(i, 1)">×</button>
          </div>
          <AppButton variant="ghost" class="rl-rule-add" @click="addCatRule">＋ 条件</AppButton>
          <p class="rl-rule-hint">按别名 / 实际名字 / CAS / 角色的文字筛；分类只存规则，不改试剂本身。</p>
          <AppButton v-if="catDraft.id" variant="danger" class="rl-cat-del" @click="deleteCat">删除这个分类</AppButton>
        </div>
      </AppModal>

      <!-- 自定义检索站点：自己的数据库 / 供应商页面，{name} 会换成试剂名 -->
      <AppModal v-if="sitesOpen" :model-value="sitesOpen" title="检索站点" confirm-text="保存" width="560px" @close="sitesOpen = false" @confirm="saveSites">
        <p class="hint" style="margin: 0 0 10px">「查不到」的试剂后面会列出这些链接。网址里用 <code>{name}</code> 占位，例如 <code>https://example.com/search?q={name}</code></p>
        <div class="site-editor">
          <div v-for="(s, i) in sitesDraft" :key="i" class="site-row">
            <input v-model="s.label" class="site-label" placeholder="名称（PubChem）" spellcheck="false" />
            <input v-model="s.url" class="site-url" placeholder="https://…/search?q={name}" spellcheck="false" />
            <AppButton variant="danger" @click="sitesDraft.splice(i, 1)">删除</AppButton>
          </div>
        </div>
        <AppButton variant="ghost" style="margin-top: 8px" @click="sitesDraft.push({ label: '', url: '' })">
          <Icon name="plus" :size="12" /> 加一个站点
        </AppButton>
      </AppModal>

      <StructFind :model-value="structOpen" @update:model-value="structOpen = $event" @fill="(name) => (q = name)" />

      <div v-if="loading" class="rl-empty">读取中…</div>
      <div v-else-if="!items.length" class="rl-empty">
        还没有用过的试剂。在记录页的投料表里填几行，这里就会自动攒出来。
      </div>

      <div v-else class="page-card rl-card">
        <div class="rl-sum">
          {{ items.length }} 个试剂 · 当前在用 {{ liveCount }} 个 · 固体 {{ solidCount }} 个
          <span v-if="pendingCount">· 待核对 {{ pendingCount }} 个</span>
          <span v-if="unknownSolid">· 固液待定 {{ unknownSolid }} 个</span>
          <span v-if="metaMissingCount">· 缺实际名字 / CAS {{ metaMissingCount }} 个</span>
          <span v-if="q.trim()">· 筛出 {{ shown.length }} 个</span>
          <!-- 图注：名字前面那个点是什么意思 -->
          <span class="rl-legend">
            <span class="rl-legend-i"><i class="rl-legend-dot is-done">✓</i>已核对</span>
            <span class="rl-legend-i"><i class="rl-legend-dot is-todo">?</i>待核对</span>
            <span class="rl-legend-i"><i class="rl-legend-dot is-miss">!</i>查不到</span>
          </span>
        </div>

        <table ref="tableEl" class="rl-table">
          <colgroup>
            <col v-for="c in COLDEFS" :key="c.key" :style="colStyle(c.key)" />
          </colgroup>
          <thead>
            <tr>
              <th
                v-for="c in COLDEFS"
                :key="c.key"
                :data-col="c.key"
                :class="['structure', 'full_name', 'name', 'cas', 'role'].includes(c.key) ? '' : 'n'"
              >
                {{ c.label }}
                <span class="col-grip" :title="'拖动改「' + (c.label || '操作') + '」的列宽'" @mousedown="startResize($event, c.key)" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="it in shown" :key="it.name" :data-reagent-key="it.key" @click="onRowClick(it)" :title="`单击复制「${it.name}」，双击字段就地修改`" @contextmenu.stop.prevent="rowMenu($event, it)">
              <td class="rl-struct-cell">
                <ReagentStructure :smiles="it.smiles || ''" :name="it.full_name || it.name" />
              </td>
              <td class="rl-name">
                <span class="rl-name-top">
                  <button
                    type="button"
                    class="rl-dot"
                    :class="{
                      'is-done': it.checkedAt && it.checkState !== 'miss',
                      'is-miss': it.checkState === 'miss',
                      'is-busy': checking === it.name,
                      'is-run': allRun,
                    }"
                    :disabled="checking === it.name || allRun"
                    :title="checking === it.name ? '查询中…' : it.checkState === 'miss' ? '查不到（三个库都没有）：点一下重查' : it.checkedAt ? '已核对：点一下重查' : '待核对：点一下按 PubChem / OPSIN 查'"
                    @click.stop="verify(it)"
                  >{{ it.checkState === 'miss' ? '!' : it.checkedAt ? '✓' : '?' }}</button>
                  <input
                    v-if="isEditing(it, 'full_name')"
                    v-model="edit.value"
                    class="rl-inline-edit rl-inline-main"
                    spellcheck="false"
                    @click.stop
                    @dblclick.stop
                    @keydown.enter="onInlineEnter(it, $event)"
                    @keydown.esc.prevent.stop="cancelEdit"
                    @blur="commitEdit(it)"
                  />
                  <span v-else class="rl-nm" @dblclick.stop="startEdit(it, 'full_name')">{{ it.full_name || '—' }}</span>
                  <button
                    v-if="it.checkState === 'miss'"
                    type="button"
                    class="rl-ext-btn"
                    title="去外部数据库检索这个试剂"
                    @click.stop="rowMenu($event, it)"
                  >↗</button>
                  <!-- 外部库直达链接（解析出 CID / CAS 后才出现） -->
                  <span class="rl-links" :class="{ 'is-hoveronly': linksMode === 'hover' }">
                    <a
                      v-for="l in sitesForRow(it)"
                      :key="l.key"
                      class="rl-link"
                      :href="l.href"
                      target="_blank"
                      rel="noopener"
                      :title="`在 ${l.label} 打开`"
                      @click.stop
                    >{{ l.label }}</a>
                  </span>
                </span>
                <!-- 同一个试剂用过的当量（一条记录填一条，这里按试剂归拢） -->
                <span v-if="it.variants && it.variants.length" class="rl-vars">
                  <span
                    v-for="v in visibleVariants(it)"
                    :key="v.vkey || v.eq + '|' + v.role"
                    class="rl-var"
                    :class="{ 'is-on': it.defaultEq === v.eq, 'is-none': !v.eq }"
                  >
                    {{ variantText(v) }}<em v-if="v.n > 1">×{{ v.n }}</em>
                    <!-- 填错的那种标签可以就地摘掉（只删标签，记录里的投料行不动） -->
                    <button type="button" class="rl-var-x" aria-label="去掉这颗用法标签" @click.stop="dropVariant(it, v)">×</button>
                  </span>
                  <button
                    v-if="(it.variants || []).length > VAR_PREVIEW"
                    type="button"
                    class="rl-var-more"
                    :title="varsOpen[it.key || it.name.toLowerCase()] ? '收起用法' : `还有 ${it.variants.length - VAR_PREVIEW} 个用法`"
                    @click.stop="toggleVars(it)"
                  >{{ varsOpen[it.key || it.name.toLowerCase()] ? '收起' : `+${it.variants.length - VAR_PREVIEW}` }}</button>
                </span>
              </td>
              <td class="rl-alias" @dblclick.stop="startEdit(it, 'name')">
                <input
                  v-if="isEditing(it, 'name')"
                  v-model="edit.value"
                  class="rl-inline-edit"
                  spellcheck="false"
                  @click.stop
                  @dblclick.stop
                  @keydown.enter="onInlineEnter(it, $event)"
                  @keydown.esc.prevent.stop="cancelEdit"
                  @blur="commitEdit(it)"
                />
                <template v-else>{{ it.name || '—' }}</template>
              </td>
              <td class="rl-cas mono" @dblclick.stop="startEdit(it, 'cas')">
                <input
                  v-if="isEditing(it, 'cas')"
                  v-model="edit.value"
                  class="rl-inline-edit mono"
                  spellcheck="false"
                  @click.stop
                  @dblclick.stop
                  @keydown.enter="onInlineEnter(it, $event)"
                  @keydown.esc.prevent.stop="cancelEdit"
                  @blur="commitEdit(it)"
                />
                <template v-else>{{ it.cas || '—' }}</template>
              </td>
              <td class="rl-role">
                <span class="rl-role-txt" :data-tone="roleTone(it.role)" :title="it.role || ''">{{ ROLE_EN[it.role] || it.role || '—' }}</span>
                <button
                  type="button"
                  class="rl-solid"
                  :class="{ 'is-solid': it.solid === 1, 'is-unknown': it.solid == null }"
                  :title="
                    it.solid == null
                      ? '固液还没判出来（联网没给熔点 / 性状）；点一下按固体记'
                      : it.solid
                        ? '现在按固体记（不折体积）；点一下改成液体'
                        : '现在按液体记（会按密度折体积）；点一下改成固体'
                  "
                  @click.stop="toggleSolid(it)"
                >{{ it.solid == null ? '?' : it.solid ? '固' : '液' }}</button>
              </td>
              <td class="n mono rl-edit" title="双击就地修改（填过就不再被核对覆盖）" @dblclick.stop="startEdit(it, 'mw')">
                <input
                  v-if="isEditing(it, 'mw')"
                  v-model="edit.value"
                  class="rl-inline-edit rl-inline-num mono"
                  inputmode="decimal"
                  @click.stop
                  @dblclick.stop
                  @keydown.enter="onInlineEnter(it, $event)"
                  @keydown.esc.prevent.stop="cancelEdit"
                  @blur="commitEdit(it)"
                />
                <template v-else>
                  <span v-if="it.mw == null" class="rl-miss">缺 MW</span>
                  <template v-else>{{Number(it.mw).toFixed(2) }}</template>
                </template>
              </td>
              <td class="n mono rl-edit" title="双击就地修改密度（g/mL）" @dblclick.stop="startEdit(it, 'density')">
                <input
                  v-if="isEditing(it, 'density')"
                  v-model="edit.value"
                  class="rl-inline-edit rl-inline-num mono"
                  inputmode="decimal"
                  @click.stop
                  @dblclick.stop
                  @keydown.enter="onInlineEnter(it, $event)"
                  @keydown.esc.prevent.stop="cancelEdit"
                  @blur="commitEdit(it)"
                />
                <template v-else>
                  <template v-if="it.conc">={{ Number(it.conc).toFixed(2) }} M</template>
                  <template v-else-if="it.density">ρ {{ Number(it.density).toFixed(2) }}</template>
                  <template v-else><span class="rl-miss">{{ it.solid ? '—' : '缺密度' }}</span></template>
                </template>
              </td>
              <td class="n mono">
                <span v-if="it.per_mmol_g" class="rl-per">{{ gPer(it) }}</span>
                <span v-if="it.per_mmol_ul" class="rl-per">{{ ulPer(it) }}</span>
                <span v-if="!it.per_mmol_g && !it.per_mmol_ul">—</span>
              </td>
              <td class="n mono">{{ it.used }}</td>
              <td class="n mono" :class="{ 'rl-zero': !it.live }">{{ it.live }}</td>
              <td class="n mono rl-last">
                {{ it.lastCode || '' }}
                <span v-if="it.lastAt" class="rl-date">{{ it.lastAt }}</span>
              </td>
              <td class="n">
                <button type="button" class="rl-more" title="改名 / 删除 / 站外检索" @click.stop="rowMenu($event, it)">⋯</button>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-if="!shown.length" class="rl-empty">没有匹配的试剂。</div>
      </div>
    </div>
  </div>
  </div>
</template>
