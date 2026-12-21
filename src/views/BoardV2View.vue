<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import AppButton from '../components/AppButton.vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from '../components/Icon.vue';
import SearchBox from '../components/SearchBox.vue';
import ExcalidrawHost from '../components/ExcalidrawHost.vue';
import { api } from '../api.js';
import { STATUS_TONE } from '../lib/ui.js';
import { store } from '../store.js';
import { confirm, prompt, toast } from '../lib/feedback.js';
import { downloadBlob } from '../lib/print.js';
import { BOARD_CSS, itemHtml } from '../lib/board.js';
import { screeningSnapshotHtml, SCT_SNAP_CSS, SCT_SNAP_PREVIEW_CSS } from '../lib/sctsnapshot.js';
import { screeningSections, condModel } from '../lib/sctfields.js';
import { schemeParts } from '../lib/expScheme.js';
import { sheetSchemeFmt } from '../lib/sheetprefs.js';
import { uiGet } from '../lib/uiprefs.js';
import { CTX_SEP, openCtxMenu } from '../lib/ctxmenu.js';
import { keepNativeMenu } from '../lib/pagemenu.js';
import { compoundMenu, copyText, experimentMenu } from '../lib/rowmenu.js';

/** 截图用的样式：跟纸上一样，但**不带** body 那个 0.7498 缩放 */
const SNAP_CSS = `html, body { margin: 0; padding: 0; background: #fff; }\n${BOARD_CSS}`;

/**
 * 排版板 · 新版画布（试作）：把一张板交给 Excalidraw 显示 / 编辑。
 *
 * 分工：**画布本身的操作**（框选、八点手柄、旋转、撤销、吸附、箭头绑框边）全交给 Excalidraw；
 * 我们只管两件事 ——
 * ① 把 `items`（0.1mm 坐标）**翻译**成 Excalidraw 的元素：文字 / 结论 / 箭头 / 方框 → 原生对象，
 *    TLC 图 / 反应式 → 原生 image（用原文件 / 矢量 SVG，所以放大不糊）；
 * ② 把场景存回 `boards.scene_json`（跟老的 `items_json` 并存，随时能切回旧画布）。
 * 表格类块（投料 / 结果 / TLC 判断 / 对比表）暂时跳过，先在旧画布上摆。
 */
const route = useRoute();
const router = useRouter();

const board = ref(null);
const initial = ref(null);
const loading = ref(true);
const failed = ref('');
const skipped = ref(0);
const hostEl = ref(null);
let exApi = null;
const saving = ref(false);
/** 第一次摆好之前先把画布藏起来：不然会看到「默认 100% → 缩到整页」那一下闪 */
const fitted = ref(false);
/** 载入时顺手把几对「图 + 图注」编了组：ready 之后存一次（不然下次又散着） */
const groupedOnLoad = ref(0);
/** ☰ 打开的那一栏（原生菜单 / 样式面板）开着没有，只用来给按钮上个「按下」的样子 */
const panelOpen = ref(false);
const hasSel = ref(false);
/** 把原生样式面板挪到画布卡片的左下角：Excalidraw 默认把它贴在纸的左上角，一开就压住内容。
    它的 offset parent 是工具条那一层（改不了），所以用 position:fixed 按卡片位置现算。 */
function dockPanel() {
  const el = document.querySelector('.bv2-canvas .App-menu__left');
  const card = el && el.closest('.bv2-canvas');
  if (!el || !card) return;
  const r = card.getBoundingClientRect();
  Object.assign(el.style, {
    position: 'fixed',
    left: `${Math.round(r.left + 8)}px`,
    right: 'auto',
    top: 'auto',
    bottom: `${Math.round(window.innerHeight - r.bottom + 8)}px`,
    maxHeight: `${Math.round(r.height - 16)}px`,
    overflowY: 'auto',
    zIndex: '20',
  });
}
/** ☰ 打开的主菜单（.dropdown-menu）：Excalidraw 是把它挂在左上那格里往下掉的，
    这里钉到卡片右上角、正好落在 ☰ 下面，右边缘对齐。 */
function dockMenu() {
  const el = document.querySelector('.bv2-canvas .dropdown-menu');
  const card = el && el.closest('.bv2-canvas');
  if (!el || !card) return;
  const r = card.getBoundingClientRect();
  const w = el.offsetWidth;
  if (w > 320) return; // 窄窗口（手机版 UI）那个是整宽下拉，别动它
  Object.assign(el.style, {
    position: 'fixed',
    left: `${Math.round(r.right - 8 - w)}px`,
    right: 'auto',
    top: `${Math.round(r.top + 46)}px`,
    bottom: 'auto',
    zIndex: '22',
  });
}
function dockAll() {
  dockPanel();
  dockMenu();
}
let panelWatch = null;
/** 面板 / 菜单是 React 那边按需挂上来的：盯着它们的出现（选中图形会自动冒样式面板，点 ☰ 会冒主菜单） */
function watchPanel() {
  if (panelWatch) return;
  const root = document.querySelector('.bv2-canvas');
  if (!root) return;
  panelWatch = new MutationObserver(() => {
    const panel = document.querySelector('.bv2-canvas .App-menu__left');
    if (panel && panel.style.position !== 'fixed') dockPanel();
    const menu = document.querySelector('.bv2-canvas .dropdown-menu');
    if (menu && menu.style.position !== 'fixed') dockMenu();
  });
  panelWatch.observe(root, { childList: true, subtree: true });
}
function togglePanel() {
  // 走 Excalidraw 自己那个汉堡按钮的点击：内部会打开「菜单 + 样式」那一栏，
  // 直接调 toggleSidebar 只会开一个空的库面板。
  const btn = document.querySelector('.excalidraw .dropdown-menu-button');
  if (!btn) return;
  btn.click();
  setTimeout(() => {
    // 主菜单（.dropdown-menu）和那会儿自动出现的样式面板（.Island.sidebar）都算「开着」
    const q = '.excalidraw .dropdown-menu, .excalidraw .App-menu__left, .excalidraw .Island.sidebar';
    panelOpen.value = !!document.querySelector(q);
    dockAll();
  }, 60);
}

/** 0.1mm → CSS px（96dpi）：A4 = 794 × 1123 */
const K = 96 / 25.4 / 10;
const px = (u) => Math.round((u || 0) * K * 10) / 10;

const blockCount = computed(() => (board.value ? board.value.items.length : 0));

async function blobToDataURL(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`读图失败 ${res.status}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve({ dataURL: String(fr.result), mimeType: blob.type || 'image/png' });
    fr.onerror = () => reject(new Error('读图失败'));
    fr.readAsDataURL(blob);
  });
}

let fileSeq = 0;
/** 文件 id 要**全局唯一**（Excalidraw 的场景是跨会话存的）：以前按 f1/f2 数，
    重开页面后新图又拿到 f1，把所有引用 f1 的元素一起换成了新图。 */
const nextFileId = (prefix) => `${prefix}${Date.now().toString(36)}${(fileSeq += 1).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const files = {}; // 迁移过程中造出来的二进制，跟着场景一起存
const fresh = []; // 还没交给 Excalidraw 的新图（updateScene 不带 files，得走 addFiles）
/** 同一个块只渲一次：再点一次直接用上次那张图，不再等 0.4 秒 */
const fileCache = {};

async function addFile(url, key) {
  if (key && fileCache[key]) return fileCache[key];
  const id = nextFileId('f');
  const { dataURL, mimeType } = await blobToDataURL(url);
  files[id] = { id, dataURL, mimeType, created: Date.now(), lastRetrieved: Date.now() };
  fresh.push(files[id]);
  const got = { id, size: await imageSize(dataURL) };
  if (key) fileCache[key] = got;
  return got;
}

/** 读一下图片真实宽高，搬过去才不会变形 */
function imageSize(dataURL) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 4, h: img.naturalHeight || 3 });
    img.onerror = () => resolve({ w: 4, h: 3 });
    img.src = dataURL;
  });
}

/** 单块渲图：把这一块按它的真实毫米宽排好，服务端截一张 3 倍像素的图 */
async function rasterBlock(it, key) {
  if (key && fileCache[key]) return fileCache[key];
  const mmW = (it.w || 1200) / 10;
  const cssPx = Math.round(mmW * (96 / 25.4));
  const exp = it.ref ? await ensureExp(it.ref) : null;
  const html = `<div class="bd-body" style="width:${mmW.toFixed(2)}mm">${itemHtml(it, exp, ctxOf())}</div>`;
  const res = await fetch('/api/snapshot/png', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ html, css: SNAP_CSS, width: cssPx, snapWidth: cssPx * 3, filename: 'block.png' }),
  });
  if (!res.ok) throw new Error('渲图失败');
  const blob = await res.blob();
  const dataURL = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('读图失败'));
    fr.readAsDataURL(blob);
  });
  const id = nextFileId('b');
  files[id] = { id, dataURL, mimeType: 'image/png', created: Date.now(), lastRetrieved: Date.now() };
  fresh.push(files[id]);
  const got = { id, size: await imageSize(dataURL) };
  if (key) fileCache[key] = got;
  return got;
}

/** 图注就是一行原生 text（能双击直接改），跟在图下面 */
const CAPTION_FONT = 13;
function captionSk(text, x, y, w) {
  return [{
    type: 'text', x, y, width: Math.round(w), text: String(text),
    fontSize: CAPTION_FONT, fontFamily: 2, strokeColor: '#4a463f', textAlign: 'left',
  }];
}

/**
 * 图注认领那张图：字号基准 + 当时图多宽都记在 text 的 customData 里。
 * 有了这两个数，下次图被拉大拉小之后才知道图注该回到几号字。
 */
function tagCaption(t, img) {
  t.customData = { ...(t.customData || {}), capOf: img.id, capFont: t.fontSize, imgW: img.width };
}

const ctxOf = () => ({ get: (id) => expCache[id] });
const expCache = {};
const expLoading = new Set();
async function ensureExp(id) {
  if (!id) return null;
  if (expCache[id]) return expCache[id];
  if (expLoading.has(id)) {
    // 同一批里已经在取，等它
    for (let i = 0; i < 40 && expLoading.has(id); i += 1) await new Promise((r) => setTimeout(r, 50));
    return expCache[id] || null;
  }
  expLoading.add(id);
  try {
    expCache[id] = await api.experiment(id);
  } catch {
    expCache[id] = null;
  } finally {
    expLoading.delete(id);
  }
  return expCache[id];
}

/** 把老画布的 items 翻成 Excalidraw 的 skeleton（再交给 convertToExcalidrawElements） */
async function migrate(items) {
  const sk = [
    // A4 白纸：794 × 1123 px（= 210×297mm @96dpi），锁住不让拖
    {
      type: 'rectangle', x: 0, y: 0, width: 794, height: 1123,
      backgroundColor: '#ffffff', strokeColor: 'transparent', fillStyle: 'solid',
      roughness: 0, locked: true,
    },
  ];
  skipped.value = 0;
  for (const it of items) {
    const x = px(it.x);
    const y = px(it.y);
    const w = px(it.w);
    const ink = it.color || '#1c1b19';

    if (it.type === 'text') {
      sk.push({ type: 'text', x, y, text: String(it.text || ''), fontSize: 16, fontFamily: 2, strokeColor: ink });
      continue;
    }
    if (it.type === 'shape') {
      const h = px(it.h || (it.shape === 'arrow' ? 200 : 600));
      if (it.shape === 'box') {
        sk.push({
          type: 'rectangle', x, y, width: w, height: h, strokeColor: ink,
          backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: it.thick ? 2 : 1, roughness: 0,
        });
      } else {
        // 尾 → 头（老数据没有 up = 中线水平）
        const right = it.dir !== 'left';
        const legacy = it.up === undefined || it.up === null;
        const tail = legacy ? [right ? 0 : w, h / 2] : [right ? 0 : w, it.up ? h : 0];
        const head = legacy ? [right ? w : 0, h / 2] : [right ? w : 0, it.up ? 0 : h];
        sk.push({
          type: 'arrow', x, y, width: w, height: h,
          points: [tail, head],
          strokeColor: ink, strokeWidth: it.thick ? 2 : 1, roughness: 0,
          endArrowhead: 'arrow', startArrowhead: null,
        });
      }
      continue;
    }
    if (it.type === 'tlc' && it.ref) {
      try {
        const f = await addFile(`/api/files/${it.ref}`);
        const hPx = Math.round((w * f.size.h) / f.size.w);
        const gid = newGroupId();
        sk.push({ type: 'image', x, y, width: w, height: hPx, fileId: f.id, status: 'saved', groupIds: [gid] });
        const cap = String(it.caption || '').trim();
        if (cap) {
          const capSk = captionSk(cap, x, y + hPx + 4, w).map((c) => ({ ...c, groupIds: [gid] }));
          sk.push(...capSk);
        }
      } catch {
        skipped.value += 1;
      }
      continue;
    }
    if (it.type === 'block') {
      // 反应式：喂矢量 SVG（放大不糊）；其它块是 HTML 表格，先不搬
      if (it.block === 'react' && it.ref) {
        try {
          const f = await addFile(`/api/experiments/${it.ref}/scheme.svg`);
          sk.push({ type: 'image', x, y, width: w, height: Math.round((w * f.size.h) / f.size.w), fileId: f.id, status: 'saved' });
        } catch {
          skipped.value += 1;
        }
        continue;
      }
      // 表格类（投料 / 结果 / TLC 判断 / 结论文字 / 对比表 / 编号 / 条件）：HTML 表格没法变成原生对象，
      // 按 3 倍像素渲成图贴上去 —— 跟记录页的排版一模一样，A4 上放大到约 300% 以内都清楚
      if (['title', 'conds', 'reagents', 'result', 'verdict', 'notes', 'compare'].includes(it.block) || it.block === 'concl') {
        try {
          const f = await rasterBlock(it);
          sk.push({ type: 'image', x, y, width: w, height: Math.round((w * f.size.h) / f.size.w), fileId: f.id, status: 'saved' });
        } catch {
          skipped.value += 1;
        }
        continue;
      }
      if (it.block === 'concl') {
        sk.push({ type: 'text', x, y, text: '结论', fontSize: 10, fontFamily: 2, strokeColor: '#a09c93' });
        sk.push({ type: 'text', x, y: y + 18, text: String(it.text || '双击写结论'), fontSize: 16, fontFamily: 2, strokeColor: ink });
        continue;
      }
      skipped.value += 1;
      continue;
    }
    skipped.value += 1;
  }
  const EX = await import('@excalidraw/excalidraw');
  return EX.convertToExcalidrawElements(sk, { regenerateIds: false });
}

/** 场景里被删光的元素（Excalidraw 的删除只是打 isDeleted）——能一键捞回来，不用重新搬 items */
const deletedBox = ref(null);

async function load() {
  try {
    const b = (await api.board(route.params.id)).board;
    board.value = b;
    const els = (b.scene && Array.isArray(b.scene.elements) && b.scene.elements.length) ? b.scene.elements : null;
    if (els) {
      const g = groupLooseCaptions(els);
      const r = flattenRoughness(els);
      // 只有「这张板最近没人动」时才自动存回去：正在编辑的板子绝不能被载入方覆盖
      const fresh = Date.now() - Date.parse(b.updated_at || 0) < 90_000;
      if ((g || r) && !fresh) groupedOnLoad.value = g + r;
    }
    const alive = els ? els.filter((e) => !e.isDeleted) : [];
    // 元素全被删了（⌘A + Delete / 清空画布）：东西还在 JSON 里，先给个「恢复」按钮，别自作主张盖回来
    if (els && !alive.length) {
      deletedBox.value = { elements: els, appState: b.scene.appState || {}, files: b.scene.files || {} };
      initial.value = { elements: [], appState: { viewBackgroundColor: '#ffffff' }, files: {} };
    } else if (els) {
      initial.value = { elements: els, appState: { viewBackgroundColor: '#ffffff' }, files: b.scene.files || {} };
    } else {
      const elements = await migrate(b.items || []);
      initial.value = { elements, appState: { viewBackgroundColor: '#ffffff' }, files: { ...files } };
      fresh.length = 0; // 迁移时造的图已经随 initialData 交过去了
    }
  } catch (e) {
    toast(e.message || '读不到这张板', 'err');
    router.replace('/boards');
  } finally {
    loading.value = false;
    void loadDrawer();
    // 场景列表只在「第一次进画布」时自动亮一下；在场景之间切换不打扰
    void loadScenes().then(() => {
      if (firstEnter) {
        firstEnter = false;
        revealScenesOnEnter();
      }
    });
  }
}

/** 第一次进画布（切场景不算）：只有这一次自动亮场景列表 */
let firstEnter = true;

/**
 * 刚进画布时把场景列表亮一下（用户：「可能刚进去的时候显示一下有哪些场景」）。
 * 只自动亮一次：同一个课题、同一个浏览器会话里再进来就不打扰了（存 sessionStorage）。
 */
function revealScenesOnEnter() {
  const key = `eln:scenePeek:${store.project || ''}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    /* 隐私模式下 sessionStorage 不可用：那就不亮，别弹错 */
  }
  sceneOpen.value = true;
}

/**
 * 切场景（`/b/:id` 的 id 变了）：这个组件是被复用的，`load()` 只在挂载时跑一次，
 * 所以必须自己再载一遍 —— 而且要把 Excalidraw 整个换掉（`:key`），
 * 否则它的内部场景还是上一张的（用户：「切换的时候怎么没有更换」）。
 */
watch(
  () => route.params.id,
  async (id, old) => {
    if (!id || id === old) return;
    sceneOpen.value = false;
    try {
      await saveNow();            // 先把当前场景还没发出去的改动存掉
    } catch {
      /* 存不上也不能卡住切换 */
    }
    pending = null;
    loading.value = true;
    initial.value = null;
    deletedBox.value = null;
    fitted.value = false;
    await load();
  }
);

/* 一张板 = 一个课题一张：在板上换了课题就跟着去那个课题的板（不然素材和板对不上） */
watch(
  () => store.project,
  (p) => {
    const cur = board.value ? String(board.value.project || '') : null;
    if (cur === null) return;
    if (cur !== String(p || '')) router.replace('/boards');
  }
);

/* ---------------- 场景切换 ----------------
   一个课题下可以有好几张板，每种「摆法 / 对比」存成一个场景；顶部那个标题就是切换器。
   （用户：「保存一个场景，就是画布中的所有元素这样算一个场景…可能我需要做出不同对比」） */
const scenes = ref([]);
const sceneOpen = ref(false);
async function loadScenes() {
  try {
    scenes.value = (await api.boards(store.project || '')).items || [];
  } catch {
    scenes.value = [];
  }
}
function toggleScenes() {
  sceneOpen.value = !sceneOpen.value;
  if (sceneOpen.value) void loadScenes();
}
function gotoScene(id) {
  sceneOpen.value = false;
  if (Number(id) !== Number(route.params.id)) router.push(`/b/${id}`);
}
const shortAt = (t) => {
  const d = new Date(t || 0);
  if (Number.isNaN(d.getTime())) return '';
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
/** 新建场景：**空白的一张**（用户：切换场景不要复制元素，直接就是新场景） */
async function newScene() {
  const title = await prompt({
    title: '新建场景',
    value: `场景 ${scenes.value.length + 1}`,
    confirmText: '建',
  });
  if (!title) return;
  try {
    const r = await api.createBoard({ title, project: store.project || '' });
    sceneOpen.value = false;
    router.push(`/b/${r.board.id}`);
  } catch (e) {
    toast(e.message || '建不了场景', 'err');
  }
}
async function renameScene() {
  if (!board.value) return;
  const title = await prompt({ title: '场景改名', value: board.value.title || '', confirmText: '改' });
  if (!title) return;
  try {
    await api.saveBoard(board.value.id, { title });
    board.value = { ...board.value, title };
    void loadScenes();
  } catch (e) {
    toast(e.message || '改不了名', 'err');
  }
}
async function deleteScene() {
  if (!board.value) return;
  const yes = await confirm({
    title: `删掉场景「${board.value.title || '未命名'}」？`,
    body: '只删这个场景的摆法，记录和附件都不动。',
    confirmText: '删掉',
  });
  if (!yes) return;
  try {
    await api.deleteBoard(board.value.id);
    sceneOpen.value = false;
    router.replace('/boards');
  } catch (e) {
    toast(e.message || '删不掉', 'err');
  }
}

/** 素材栏里筛选表那一类的右键（实验 / 化合物直接用记录菜单） */
function screeningMaterialMenu(ev, s) {
  openCtxMenu(
    ev,
    [
      { key: 'open', label: '打开这张筛选表', icon: 'file' },
      { key: 'copy', label: '复制标题', icon: 'copy', hint: s.title || '' },
    ],
    (key) => {
      if (key === 'open') router.push(`/s/${s.id}`);
      else if (key === 'copy') void copyText(s.title || '', '标题');
    }
  );
}
/** 素材栏空白处的右键：刷新素材 / 收起素材栏（不让它落回通用页面菜单） */
function drawerMenu(ev) {
  if (keepNativeMenu(ev)) return;
  if (ev.target?.closest?.('.bd-rec')) return;
  openCtxMenu(
    ev,
    [
      { key: 'reload', label: '刷新素材', icon: 'down' },
      { key: 'collapse', label: '收起素材栏', icon: 'arrow-left' },
    ],
    async (key) => {
      if (key === 'reload') await loadDrawer();
      else if (key === 'collapse') toggleDrawer();
    }
  );
}

/* ---------------- 左侧素材栏：单击选中，多选后拖到画布 ----------------
   悬停出预览（老 HTML 画布已废弃，功能都搬到这里了）。 */
const exps = ref([]);
const drawerOpen = ref(localStorage.getItem('eln:bdDrawer') !== '0');
function toggleDrawer() {
  drawerOpen.value = !drawerOpen.value;
  localStorage.setItem('eln:bdDrawer', drawerOpen.value ? '1' : '0');
}
const tlcByExp = ref({});
const q = ref('');
const busyKeys = ref(new Set()); // 同时可以放好几个（各点各的，别把整栏都禁用）
const matTab = ref('exp');
const compounds = ref([]);
const screeningList = ref([]);
const pickedMat = ref(new Set());
const dragMat = ref(null);
let suppressSidebarClickUntil = 0;
let sidebarDragClean = null;
const matTabs = computed(() => [
  { key: 'exp', label: '实验', n: exps.value.length },
  { key: 'cmp', label: '化合物', n: compounds.value.length },
  { key: 'scr', label: '筛选表', n: screeningList.value.length },
]);
const matCountText = computed(() => {
  if (busyKeys.value.size) return '放上去中…';
  if (matTab.value === 'cmp') return `${compounds.value.length} 个化合物`;
  if (matTab.value === 'scr') return `${screeningList.value.length} 张筛选表`;
  return `${exps.value.length} 条记录`;
});
watch(matTab, () => { q.value = ''; });
/** 化合物也拆成可单独拖的素材块（有内容的才给） */
function cmpChipsOf(c) {
  const out = [{ key: 'code', label: '编号' }];
  if (c.structure_id) out.push({ key: 'structure', label: '结构' });
  out.push({ key: 'info', label: '信息' });
  if (c.formula) out.push({ key: 'formula', label: '分子式' });
  if (c.mw) out.push({ key: 'mw', label: 'MW' });
  if (c.smiles) out.push({ key: 'smiles', label: 'SMILES' });
  if (c.appearance) out.push({ key: 'appearance', label: '性状' });
  if (c.tlc_rf) out.push({ key: 'tlc', label: 'TLC' });
  return out;
}

const CHIPS = [
  { key: 'title', label: '编号' },
  { key: 'react', label: '反应式' },
  { key: 'conds', label: '条件' },
  { key: 'reagents', label: '投料' },
  { key: 'result', label: '结果' },
  { key: 'notes', label: '结论' },
];
const CHIP_W = { title: 1200, react: 1200, conds: 1300, reagents: 1500, result: 1300, notes: 1300 };
const has = (v) => v != null && String(v).trim() !== '';

/** 这条记录到底有哪几块：没内容的胶囊不给（点了只会落一块空的） */
function chipsOf(e) {
  const out = [{ key: 'title', label: '编号' }];
  if (e.has_scheme) out.push({ key: 'react', label: '反应式' });
  if ([e.solvent, e.temperature, e.duration, e.atmosphere, e.concentration, e.base_mmol].some(has)) {
    out.push({ key: 'conds', label: '条件' });
  }
  if (Number(e.reagent_count) > 0) out.push({ key: 'reagents', label: '投料' });
  if (has(e.product_name) || has(e.yield_pct) || has(e.product_mass)) out.push({ key: 'result', label: '结果' });
  if (e.has_conclusion) out.push({ key: 'notes', label: '结论' });
  return out;
}

const shortDate = (d) => String(d || '').replace(/^\d{4}-/, '');
/** 素材栏按分类分段（跟实验记录中栏一个读法）；「未分类」放最后 */
const drawerSections = computed(() => {
  const list = shown.value || [];
  const map = new Map();
  for (const e of list) {
    const k = e.category_name || '';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(e);
  }
  const out = [];
  for (const [k, rows] of [...map]) if (k) out.push({ key: `c:${k}`, name: k, rows });
  const unc = map.get('') || [];
  if (unc.length) out.push({ key: 'c:none', name: out.length ? '未分类' : '', rows: unc });
  return out;
});

const hayOf = (e) => `${e.code} ${e.title || ''} ${e.objective || ''} ${e.product_name || ''}`.toLowerCase();
const shown = computed(() => {
  const k = q.value.trim().toLowerCase();
  return k ? exps.value.filter((e) => hayOf(e).includes(k)) : exps.value;
});
const hayCmp = (c) =>
  `${c.code || ''} ${c.name || ''} ${c.formula || ''} ${c.kind || ''} ${c.category_name || ''} ${c.smiles || ''}`.toLowerCase();
const shownCmp = computed(() => {
  const k = q.value.trim().toLowerCase();
  return k ? compounds.value.filter((c) => hayCmp(c).includes(k)) : compounds.value;
});
const shownScr = computed(() => {
  const k = q.value.trim().toLowerCase();
  return k ? screeningList.value.filter((s) => `${s.title || ''} ${s.id}`.toLowerCase().includes(k)) : screeningList.value;
});
/** 化合物按分类分段（跟实验素材同一种 bd-sec-head）；「未分类」放最后 */
const cmpSections = computed(() => {
  const list = shownCmp.value || [];
  const map = new Map();
  for (const c of list) {
    const k = c.category_name || '';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(c);
  }
  const out = [];
  for (const [k, rows] of [...map]) if (k) out.push({ key: `c:${k}`, name: k, rows });
  const unc = map.get('') || [];
  if (unc.length) out.push({ key: 'c:none', name: out.length ? '未分类' : '', rows: unc });
  return out;
});

/** 把删掉的元素原样放回来（位置、图片都还是原来的） */
function restoreDeleted() {
  const box = deletedBox.value;
  if (!box || !exApi) return;
  const els = box.elements.map((e) => ({ ...e, isDeleted: false }));
  exApi.updateScene({ elements: els, captureUpdate: 'IMMEDIATELY' });
  deletedBox.value = null;
  setTimeout(() => fitPaper(exApi), 80);
}

async function loadDrawer() {
  try {
    const project = board.value && board.value.project;
    exps.value = (await api.experiments(project ? { project } : {})) || [];
    // api.tlc 回的是 { items }，不是数组（这里写错会把整个 try 带崩、TLC 缩略图全没有）
    const t = (await api.tlc(project || '')).items || [];
    const map = {};
    for (const x of t) (map[x.exp_id] ||= []).push(x);
    tlcByExp.value = map;
  } catch {
    /* 素材读不到不影响画布 */
  }
  const project = board.value && board.value.project;
  try { compounds.value = await api.compounds(project ? { project } : {}); } catch { compounds.value = []; }
  try { screeningList.value = await api.screenings(project || ''); } catch { screeningList.value = []; }
}

/**
 * 新块落点：**放在你正看着的地方**（视口正中），连续放几个就斜着错开一点。
 * 以前是「接着纸上已有内容往下排」，纸上被摆乱之后新块会跑到很远的角落。
 */
let cascade = 0;
function nextPos(wPx, hPx) {
  const k = (cascade = (cascade + 1) % 8);
  try {
    const st = exApi.getAppState();
    const zoom = (st.zoom && st.zoom.value) || 1;
    const cx = (st.width || 0) / 2 / zoom - st.scrollX; // 视口中心的场景坐标
    const cy = (st.height || 0) / 2 / zoom - st.scrollY;
    return { x: Math.round(cx - wPx / 2 + k * 14), y: Math.round(cy - hPx / 2 + k * 14) };
  } catch {
    return { x: 60, y: 40 + k * 14 };
  }
}
/** 拖素材到板上：中心放在松手处；没有 at 时放在视口正中。 */
const placePos = (at, w, h) => (at ? { x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2) } : nextPos(w, h));

const newGroupId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * 老板子里图注和图是分开的两块（拖图时图注留在原地）。
 * 这里把「左边缘基本对齐、就在图正下方 26px 内、自己还没编组」的文字跟那张图编到一组，
 * 载入时顺手整理一次（已经编过组的不动；想拆开就选中按 ⇧⌘G）。
 */
/** 老元素里 roughness > 0（手绘风）的统一压成规整线；返回改了几个 */
function flattenRoughness(els) {
  let n = 0;
  for (const e of els) {
    if (e.isDeleted || e.type === 'image' || e.type === 'text') continue;
    if (!['rectangle', 'ellipse', 'diamond', 'arrow', 'line', 'draw'].includes(e.type)) continue;
    if ((e.roughness ?? 0) !== 0) {
      e.roughness = 0;
      n += 1;
    }
  }
  return n;
}

function groupLooseCaptions(els) {
  const live = els.filter((e) => !e.isDeleted);
  const imgs = live.filter((e) => e.type === 'image');
  const texts = live.filter((e) => e.type === 'text');
  let changed = 0;
  for (const t of texts) {
    if (t.customData && t.customData.capOf) continue; // 已经认过图的（新拖上来的）不动
    const under = (i) =>
      Math.abs(i.x - t.x) <= 8 &&
      t.y >= i.y + (i.height || 0) - 4 &&
      t.y <= i.y + (i.height || 0) + 28;
    // 老板子里「图和图注早就编好组」的：只补个认领（好让 fixCaptions 认得出它是图注）
    if (t.groupIds && t.groupIds.length) {
      const mate = imgs.find((i) => (i.groupIds || []).some((g) => t.groupIds.includes(g)) && under(i));
      if (mate) {
        tagCaption(t, mate);
        changed += 1;
      }
      continue;
    }
    const img = imgs.find((i) => (!i.groupIds || !i.groupIds.length) && under(i));
    if (!img) continue;
    const gid = newGroupId();
    img.groupIds = [gid];
    t.groupIds = [gid];
    tagCaption(t, img); // 老图注也归到「不跟图缩放」这条规矩里
    changed += 1;
  }
  return changed;
}


/**
 * 把 skeleton 加到画布上（走 updateScene，Excalidraw 自己维护版本 / 撤销栈）。
 * `group` 为真时，这一批元素**编成一个组**——比如 TLC 图和它的图注，拖一个两个一起动。
 */
async function insertSkeletons(sk, group = false) {
  const EX = await import('@excalidraw/excalidraw');
  const els = EX.convertToExcalidrawElements(sk, { regenerateIds: false });
  if (group && els.length > 1) {
    const gid = newGroupId();
    for (const e of els) e.groupIds = [gid];
    // 图注认下图：编组是为了拖着一起走，但字不能跟着图缩（见 fixCaptions）
    const img = els.find((e) => e.type === 'image');
    if (img) for (const e of els) if (e.type === 'text') tagCaption(e, img);
  }
  // 新图的二进制必须先塞进 Excalidraw 的文件表，否则元素只是张「破图」占位
  if (fresh.length) exApi.addFiles(fresh.splice(0));
  const cur = exApi.getSceneElements();
  const sel = {};
  for (const e of els) sel[e.id] = true;
  exApi.updateScene({ elements: [...cur, ...els], appState: { selectedElementIds: sel }, captureUpdate: 'IMMEDIATELY' });
  // 只在落点看不见时才挪视口，而且不做动画（每次插入都飞一下很晃）
  try {
    const st = exApi.getAppState();
    const z = st.zoom && st.zoom.value ? st.zoom.value : 1;
    const el = els[0];
    const sx = (el.x + (el.width || 0) / 2 + st.scrollX) * z;
    const sy = (el.y + (el.height || 0) / 2 + st.scrollY) * z;
    const w = exApi.getAppState().width || window.innerWidth;
    const h = exApi.getAppState().height || window.innerHeight;
    if (sx < 40 || sy < 40 || sx > w - 40 || sy > h - 40) {
      exApi.scrollToContent(els, { fitToContent: false });
    }
  } catch {
    /* 版本差异，忽略 */
  }
}

/* ---------------- 图注不跟着图缩 ----------------
   Excalidraw 的组缩放是「整组按比例拉」——TLC 图和图注编在一组，缩图的时候
   那行字会被一起缩小（缩到一半就看不清了）。松手之后这里把字号掰回基准、
   再贴回图下面。图没改尺寸的那种缩放（用户就是想改图注本身）就当新基准记下来。 */
let captionBusy = false;
let captionTimer = 0;

/**
 * 两个触发点：松手那一下立刻掰（onPointerUp），以及场景变化后防抖兜底
 * （万一某个手势没走 pointerup、或者撤销/键盘改的尺寸）。手势还在进行时先不跑，
 * 不然会跟 Excalidraw 正在做的缩放互相打架。
 */
function scheduleFixCaptions(st) {
  clearTimeout(captionTimer);
  if (st && (st.isResizing || st.selectedElementsAreBeingDragged)) return;
  captionTimer = setTimeout(() => void fixCaptions(), 260);
}

async function fixCaptions() {
  if (!exApi || captionBusy) return;
  // 设置 › 界面 › 排版板的图注：选了「跟着图缩放」就交给 Excalidraw 原生，这里什么都不做
  if (uiGet('boardCap', 'fixed') !== 'fixed') return;
  const els = exApi.getSceneElements();
  const byId = new Map(els.map((e) => [e.id, e]));
  const patched = new Map(); // id → 改过的图注
  const under = (img) => ({ x: img.x, y: img.y + (img.height || 0) + 4 });
  for (const e of els) {
    const cap = e.customData && e.customData.capOf;
    if (!cap || e.isDeleted || e.type !== 'text') continue;
    const img = byId.get(cap);
    if (!img || img.isDeleted || img.type !== 'image') continue;
    const base = Number(e.customData.capFont) || CAPTION_FONT;
    const imgW0 = Number(e.customData.imgW) || 0;
    // 图还是原来那个宽度 → 这次被单独缩放的是图注，把现在这号记成新基准
    if (Math.abs((img.width || 0) - imgW0) < 0.5) {
      if (Math.abs(e.fontSize - base) > 0.01) patched.set(e.id, { ...e, customData: { ...e.customData, capFont: e.fontSize } });
      continue;
    }
    const next = {
      ...e,
      fontSize: base,
      customData: { ...e.customData, capFont: base, imgW: img.width },
    };
    // 图转过就只改字号、不硬拽位置（旋转后的「正下方」算不准）
    if (!img.angle) Object.assign(next, under(img));
    patched.set(e.id, next);
  }
  if (!patched.size) return;
  captionBusy = true;
  try {
    const EX = await import('@excalidraw/excalidraw');
    // 改过字号必须重算宽高，否则文本框还是缩放后那个尺寸，字会被裁 / 撑歪。
    // 只把这几条图注丢给 restoreElements 量一遍，别整场景过（它顺手会规整箭头）
    const sized = new Map(
      EX.restoreElements([...patched.values()], null, { refreshDimensions: true, repairBindings: true }).map((e) => [e.id, e])
    );
    const out = els.map((e) => {
      const p = patched.get(e.id);
      if (!p) return e;
      const s = sized.get(e.id);
      return s ? { ...p, width: s.width, height: s.height } : p;
    });
    exApi.updateScene({ elements: out, captureUpdate: 'NEVER' }); // 不进撤销栈：撤销应退回缩放前
  } catch {
    /* 版本差异：宁可图注跟着缩，也不能把画布弄挂 */
  } finally {
    captionBusy = false;
  }
}

/* ---------------- 悬停预览：胶囊出那一块的内容，TLC 小图出大图 ----------------
   浮在素材栏右边、不吃鼠标（point-events:none），跟旧画布同一套样式（.bd-peek） */
const peek = ref(null);
let peekTimer = 0;
const PEEK_MAX = 420;

function peekAt(ev, maxW = PEEK_MAX) {
  const r = ev.currentTarget.getBoundingClientRect();
  const w = Math.min(maxW, Math.round(window.innerWidth * 0.62));
  let x = Math.round(r.right + 12);
  if (x + w > window.innerWidth - 12) x = Math.max(12, Math.round(r.left - w - 12));
  const y = Math.round(Math.min(Math.max(12, r.top - 12), Math.max(12, window.innerHeight - 220)));
  return { x, y, w };
}

const peekEl = ref(null);
function schedulePeek(p) {
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => {
    peek.value = p;
  }, 170); // 慢一点才弹，扫过去不闪
}

/**
 * 浮卡渲染出来才知道它多高（TLC 大图能有半屏）：如果底下装不下就往回挪，
 * 别像以前那样直接冲出画布底下（用户：「这个预览超出画布了」）。
 */
watch(peek, async (p) => {
  if (!p) return;
  if (p.kind === 'scr' && !p.html) await loadPeekScreening(p);
  if (peek.value !== p) return;
  await nextTick();
  const el = peekEl.value;
  if (!el) return;
  const h = el.getBoundingClientRect().height;
  const limit = window.innerHeight - 12;
  if (p.y + h > limit) p.y = Math.max(12, limit - h);
});

function peekBlock(e, key, ev) {
  void ensureExp(e.id);
  // 反应式是张宽图，给宽一点的浮卡
  schedulePeek({ kind: 'block', expId: e.id, key, code: e.code, ...peekAt(ev, key === 'react' ? 620 : PEEK_MAX) });
}

function peekTlc(e, t, ev) {
  schedulePeek({ kind: 'tlc', tlc: t, code: e.code, ...peekAt(ev) });
}

/* 新素材（化合物拆块 / 筛选表）的悬停预览 */
const escPeek = (v) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function peekCompound(c, part, ev) {
  schedulePeek({
    kind: 'cmp',
    cmpId: c.id,
    part: part.key,
    code: c.code || '',
    head: part.label,
    ...peekAt(ev, part.key === 'structure' ? 360 : 460),
  });
}
const peekScrCache = new Map();
function peekScreening(sc, ev) {
  schedulePeek({
    kind: 'scr',
    scrId: sc.id,
    version: sc.updated_at || '',
    code: '筛选表',
    head: sc.title || '未命名条件筛选',
    ...peekAt(ev, 760),
  });
}
async function loadPeekScreening(p) {
  const key = `${p.scrId}:${p.version}`;
  if (peekScrCache.has(key)) { p.html = peekScrCache.get(key); return; }
  try {
    const d = await api.screening(p.scrId);
    const html = await screeningSnapWithSchemes(d);
    peekScrCache.set(key, html);
    if (peek.value === p) p.html = html;
  } catch {
    if (peek.value === p) p.html = '<div class="bd-ph">读不到筛选表</div>';
  }
}

function unpeek() {
  clearTimeout(peekTimer);
  peek.value = null;
}

const peekHtml = computed(() => {
  const p = peek.value;
  if (!p) return '';
  if (p.kind === 'block') {
    const d = expCache[p.expId];
    if (!d) return '<div class="bd-ph">读取中…</div>';
    const it = { type: 'block', block: p.key, ref: p.expId, w: CHIP_W[p.key] || 1300 };
    // 反应式是张图，直接按浮卡宽度给（给毫米宽会溢出去被裁）
    const w = p.key === 'react' ? `${p.w - 22}px` : `${(CHIP_W[p.key] || 1300) / 10}mm`;
    return `<div class="bd-body" style="width:${w}">${itemHtml(it, d, ctxOf())}</div>`;
  }
  if (p.kind === 'cmp') {
    const c = compounds.value.find((x) => String(x.id) === String(p.cmpId));
    if (!c) return '<div class="bd-ph">读不到这个化合物</div>';
    if (p.part === 'structure' && c.structure_id) return `<img src="/api/compound-files/${c.structure_id}" alt="">`;
    const text = compoundPartText(c, p.part);
    return `<div style="white-space:pre-wrap;font-family:var(--sct-serif, 'Times New Roman', serif);font-size:14px;line-height:1.55;padding:2px 4px">${escPeek(text || '—')}</div>`;
  }
  if (p.kind === 'scr') {
    if (!p.html) return '<div class="bd-ph">读取中…</div>';
    return `<style>${SCT_SNAP_PREVIEW_CSS}</style>${p.html}`;
  }
  return '';
});

/** 预览按「真实毫米宽」排完再缩到浮卡宽度 */
const peekZoom = computed(() => {
  const p = peek.value;
  if (!p || p.kind !== 'block' || p.key === 'react') return 1;
  const natural = ((CHIP_W[p.key] || 1300) / 10) * (96 / 25.4);
  return Math.min(1, (p.w - 22) / natural);
});

const chipLabel = (key) => (CHIPS.find((c) => c.key === key) || {}).label || '块';

async function addBlock(e, key, at = null) {
  const bk = `${e.code}-${key}`;
  if (!exApi || busyKeys.value.has(bk)) return;
  busyKeys.value.add(bk);
  try {
    const ck = `blk:${e.id}:${key}`;
    if (key === 'react') {
      const f = await addFile(`/api/experiments/${e.id}/scheme.svg`, `${ck}:svg`);
      const w = 520;
      const { x, y } = placePos(at, w, 120);
      await insertSkeletons([{ type: 'image', x, y, width: w, height: Math.round((w * f.size.h) / f.size.w), fileId: f.id, status: 'saved' }]);
    } else {
      const it = { block: key, ref: e.id, code: e.code, w: CHIP_W[key] || 1300 };
      const f = await rasterBlock(it, ck); // 3 倍像素的表格 / 文字块
      const w = it.w * K;
      const { x, y } = placePos(at, w, 160);
      await insertSkeletons([{ type: 'image', x, y, width: Math.round(w), height: Math.round((w * f.size.h) / f.size.w), fileId: f.id, status: 'saved' }]);
    }
  } catch (err) {
    toast(err.message || '放不上去', 'err');
  } finally {
    busyKeys.value.delete(bk);
  }
}

async function addTlc(e, t, at = null) {
  const bk = `tlc-${t.id}`;
  if (!exApi || busyKeys.value.has(bk)) return;
  busyKeys.value.add(bk);
  try {
    const f = await addFile(`/api/files/${t.id}`, `tlc:${t.id}`);
    const w = 220;
    const hPx = Math.round((w * f.size.h) / f.size.w);
    const { x, y } = placePos(at, w, Math.min(hPx, 900));
    const sk = [{ type: 'image', x, y, width: w, height: hPx, fileId: f.id, status: 'saved' }];
    // 图注跟着图一起落：图注是附件里早就写好那句（老画布也是这么干的）
    const cap = String(t.note || '').trim();
    if (cap) sk.push(...captionSk(cap, x, y + hPx + 4, w));
    await insertSkeletons(sk, sk.length > 1); // 图和图注编一组，拖着一起走
  } catch (err) {
    toast(err.message || '放不上去', 'err');
  } finally {
    busyKeys.value.delete(bk);
  }
}

async function addText() {
  if (!exApi) return;
  const { x, y } = nextPos(220, 40);
  await insertSkeletons([{ type: 'text', x, y, text: '写点什么', fontSize: 16, fontFamily: 2 }]);
}

/** 化合物拆开的素材块：结构图（带 caption）或各字段文字块；at 为松手中心 */
function compoundPartText(c, part) {
  if (part === 'code') return c.code || '—';
  if (part === 'info') {
    const a = [c.code, c.name].filter((x) => x && String(x).trim()).join(' · ');
    const b = [c.kind, c.formula, c.mw ? `MW ${c.mw}` : ''].filter((x) => x && String(x).trim()).join(' · ');
    return [a, b].filter(Boolean).join('\n') || '（未命名化合物）';
  }
  if (part === 'formula') return `分子式 ${c.formula || '—'}`;
  if (part === 'mw') return `MW ${c.mw ?? '—'}`;
  if (part === 'smiles') return `SMILES ${c.smiles || '—'}`;
  if (part === 'appearance') return `性状：${c.appearance}`;
  if (part === 'tlc') return `TLC  Rf ${c.tlc_rf}`;
  return '';
}
async function addCompoundPart(c, part, at = null) {
  const bk = `cmp-${c.id}-${part}`;
  if (!exApi || busyKeys.value.has(bk)) return;
  busyKeys.value.add(bk);
  try {
    if (part === 'structure' && c.structure_id) {
      const f = await addFile(`/api/compound-files/${c.structure_id}`, `cmpfile:${c.structure_id}`);
      const w = 240;
      const h = Math.max(40, Math.round((w * (f.size.h || 1)) / (f.size.w || 1)));
      const { x, y } = placePos(at, w, h + 36);
      const cap = [c.code, c.name, c.formula].filter((x) => x && String(x).trim()).join(' · ');
      const sk = [{ type: 'image', x, y, width: w, height: h, fileId: f.id, status: 'saved' }];
      if (cap) sk.push(...captionSk(cap, x, y + h + 4, w));
      await insertSkeletons(sk, sk.length > 1);
    } else {
      const text = compoundPartText(c, part);
      if (!text) return;
      const w = part === 'smiles' ? 330 : 260;
      const { x, y } = placePos(at, w, 60);
      await insertSkeletons([{ type: 'text', x, y, text, fontSize: 16, fontFamily: 2 }]);
    }
  } catch (err) {
    toast(err.message || '放不上去', 'err');
  } finally {
    busyKeys.value.delete(bk);
  }
}

/** 与 ScreeningView.buildStandards 同一套：为每个有基准行的分组画标准条件反应式（画不出就跳过） */
async function screeningSnapWithSchemes(d) {
  const schemes = {};
  const jobs = screeningSections(d.screening, d.rows || []).filter((sec) => sec.baseRow?.exp);
  if (jobs.length) {
    try {
      const cmps = await api.compounds();
      const { composeSchemeSvg } = await import('../lib/scheme.js');
      for (const sec of jobs) {
        try {
          const row = sec.baseRow;
          const parts = schemeParts(condModel(row.exp, row.cond_value), cmps);
          if (!parts.reactants.length || !parts.product) continue;
          schemes[sec.key] = await composeSchemeSvg({
            reactants: parts.reactants,
            reactantIds: parts.reactantIds,
            product: parts.product,
            productId: parts.productId,
            above: parts.above,
            below: parts.below,
            background: false,
            fmt: sheetSchemeFmt.fmt,
          });
        } catch { /* 这一组画不出来，别的组照常 */ }
      }
    } catch { /* 化合物库没读到：不画反应式 */ }
  }
  return screeningSnapshotHtml(d, schemes);
}

async function addScreeningBlock(s, at = null) {
  const bk = `scr-${s.id}`;
  if (!exApi || busyKeys.value.has(bk)) return;
  busyKeys.value.add(bk);
  try {
    const d = await api.screening(s.id);
    const html = await screeningSnapWithSchemes(d);
    const width = 840;
    const res = await fetch('/api/snapshot/png', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        html,
        css: `${SNAP_CSS}\n${SCT_SNAP_CSS}`,
        width,
        snapWidth: Math.min(3200, width * 3),
        filename: 'screening.png',
      }),
    });
    if (!res.ok) throw new Error('筛选表渲图失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    let f;
    try { f = await addFile(url); } finally { URL.revokeObjectURL(url); }
    const w = 600;
    const h = Math.max(160, Math.round((w * (f.size.h || 1)) / (f.size.w || 1)));
    const { x, y } = placePos(at, w, h);
    await insertSkeletons([{ type: 'image', x, y, width: w, height: h, fileId: f.id, status: 'saved' }]);
  } catch (err) {
    toast(err.message || '放不上去', 'err');
  } finally {
    busyKeys.value.delete(bk);
  }
}

/* ---------------- 素材栏拖到画布：mousedown→拖到板上松手就落在松手处 ----------------
   不依赖 HTML5 原生拖放（Safari 对 button 的 draggable 经常不起拖），走 window mouse 事件。
   不挪动（≤6px）= 单击选中，可多选后一起拖；挪动了就吞掉那一下 click。 */
function materialSpecFromKey(key) {
  const [kind, id, extra] = String(key || '').split(':');
  if (kind === 'block') {
    const e = exps.value.find((x) => String(x.id) === String(id));
    const c = e ? chipsOf(e).find((x) => x.key === extra) : null;
    if (!e || !c) return null;
    return { label: `${e.code} · ${c.label}`, run: (at) => addBlock(e, c.key, at) };
  }
  if (kind === 'tlc') {
    const e = exps.value.find((x) => String(x.id) === String(id));
    const t = (tlcByExp.value[id] || []).find((x) => String(x.id) === String(extra));
    if (!e || !t) return null;
    return { label: `${e.code} · TLC`, run: (at) => addTlc(e, t, at) };
  }
  if (kind === 'cmp') {
    const c = compounds.value.find((x) => String(x.id) === String(id));
    if (!c) return null;
    const part = cmpChipsOf(c).find((x) => x.key === extra);
    if (!part) return null;
    return { label: `${c.code || ''} ${c.name || ''} · ${part.label}`.trim(), run: (at) => addCompoundPart(c, part.key, at) };
  }
  if (kind === 'scr') {
    const sc = screeningList.value.find((x) => String(x.id) === String(id));
    if (!sc) return null;
    return { label: sc.title || '未命名条件筛选', run: (at) => addScreeningBlock(sc, at) };
  }
  return null;
}
function drawerDragSpec(el) {
  return materialSpecFromKey(el?.dataset?.matkey);
}
/** 松手那一下的 client 坐标 → Excalidraw 场景坐标（中心点）；不在画布上就取消 */
function scenePointFromClient(clientX, clientY) {
  const rect = document.querySelector('.bv2-canvas')?.getBoundingClientRect();
  if (!rect || !exApi) return null;
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
  const st = exApi.getAppState();
  const zoom = (st.zoom && st.zoom.value) || 1;
  return { x: (clientX - rect.left) / zoom - st.scrollX, y: (clientY - rect.top) / zoom - st.scrollY };
}
function togglePickedKey(key) {
  const s = new Set(pickedMat.value);
  if (s.has(key)) s.delete(key);
  else s.add(key);
  pickedMat.value = s;
}
function clearPicked() {
  pickedMat.value = new Set();
}

/** 多选后一起拖：全部放到落点，然后按高度竖着排成一列（在落点处居中） */
async function dropSelectedMaterials(specs, at) {
  const units = [];
  for (const spec of specs) {
    const before = new Set((exApi.getSceneElements() || []).map((e) => e.id));
    await spec.run(at);
    const added = (exApi.getSceneElements() || []).filter((e) => !before.has(e.id) && !e.isDeleted);
    if (added.length) units.push(added);
  }
  if (units.length <= 1) return;
  const GAP = 24;
  const boxOf = (u) => {
    const x0 = Math.min(...u.map((e) => e.x));
    const y0 = Math.min(...u.map((e) => e.y));
    const x1 = Math.max(...u.map((e) => e.x + (e.width || 0)));
    const y1 = Math.max(...u.map((e) => e.y + (e.height || 0)));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const boxes = units.map(boxOf);
  const totalH = boxes.reduce((n, b) => n + b.h, 0) + GAP * (boxes.length - 1);
  let cursor = at.y - totalH / 2;
  const moved = new Map();
  for (let i = 0; i < units.length; i += 1) {
    const b = boxes[i];
    const dx = at.x - (b.x + b.w / 2);
    const dy = cursor - b.y;
    for (const e of units[i]) moved.set(e.id, { x: e.x + dx, y: e.y + dy });
    cursor += b.h + GAP;
  }
  const sel = {};
  for (const u of units) for (const e of u) sel[e.id] = true;
  const out = (exApi.getSceneElements() || []).map((e) => (moved.has(e.id) ? { ...e, ...moved.get(e.id) } : e));
  exApi.updateScene({ elements: out, appState: { selectedElementIds: sel }, captureUpdate: 'IMMEDIATELY' });
}

function onDrawerMouseDown(ev) {
  if (ev.button !== 0) return;
  const el = ev.target.closest?.('[data-matkey]');
  if (!el || el.disabled) return;
  const key = el.dataset.matkey;
  const baseSpec = materialSpecFromKey(key);
  if (!baseSpec) return;
  if (sidebarDragClean) sidebarDragClean();
  ev.preventDefault(); // 拖动时不要选字 / 起原生拖放；单击仍会正常派发
  const x0 = ev.clientX;
  const y0 = ev.clientY;
  let moved = false;
  let specs = null;
  const move = (e) => {
    if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
    if (!moved) {
      moved = true;
      // 拖未选中的素材 = 只拖它自己；拖已选中的 = 把选中的全部拖过去
      if (!pickedMat.value.has(key)) pickedMat.value = new Set([key]);
      specs = [...pickedMat.value].map(materialSpecFromKey).filter(Boolean);
      document.body.classList.add('is-bd-dragging');
    }
    dragMat.value = {
      x: e.clientX,
      y: e.clientY,
      label: specs.length > 1 ? `${specs.length} 项素材` : baseSpec.label,
    };
  };
  const up = (e) => {
    const did = moved;
    const list = specs ? specs.slice() : [];
    cleanup();
    if (did) {
      suppressSidebarClickUntil = Date.now() + 400;
      const at = scenePointFromClient(e.clientX, e.clientY);
      if (at && list.length) {
        clearPicked();
        void dropSelectedMaterials(list, at);
      }
    }
  };
  const cancel = () => { cleanup(); };
  const blockNative = (e) => e.preventDefault();
  function cleanup() {
    window.removeEventListener('mousemove', move, true);
    window.removeEventListener('mouseup', up, true);
    window.removeEventListener('blur', cancel, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('dragstart', blockNative, true);
    document.body.classList.remove('is-bd-dragging');
    dragMat.value = null;
    sidebarDragClean = null;
  }
  function onKey(e) { if (e.key === 'Escape') cancel(); }
  window.addEventListener('mousemove', move, true);
  window.addEventListener('mouseup', up, true);
  window.addEventListener('blur', cancel, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('dragstart', blockNative, true);
  sidebarDragClean = cleanup;
}
function onDrawerClickCapture(ev) {
  if (Date.now() < suppressSidebarClickUntil) {
    ev.preventDefault();
    ev.stopPropagation();
    return;
  }
  const el = ev.target.closest?.('[data-matkey]');
  if (!el) return;
  ev.preventDefault();
  ev.stopPropagation();
  togglePickedKey(el.dataset.matkey);
}

/* ---------------- 存回场景（防抖 800ms） ---------------- */
/**
 * 把 **A4 那张纸**塞进视口（不是「所有元素」）：老 items 里有画到纸外的图，
 * 按内容 fit 会把纸挤到一边、右边还被裁掉。
 * 自己算 zoom / scroll 再一次性 updateScene —— 比 `scrollToContent` 稳：不会先摆一次再补一次，
 * 位置算准了两次也是同一个值，屏幕上看不出跳动。
 */
function fitPaper(a) {
  try {
    const els = a.getSceneElements();
    const paper = els.find((e) => e.type === 'rectangle' && e.locked);
    if (!paper) return;
    const st = a.getAppState();
    const W = st.width || 0;
    const H = st.height || 0;
    if (!W || !H) return;
    // 上边要多留一条给浮着的工具条，其余三边留白
    const padX = 18;
    const padTop = 56;
    const padBottom = 18;
    const boxW = W - padX * 2;
    const boxH = H - padTop - padBottom;
    const z = Math.min(boxW / paper.width, boxH / paper.height);
    const zoom = Math.max(0.1, Math.min(3, Math.round(z * 100) / 100));
    // screenX = (x + scrollX) * zoom；把纸摆进「工具条以下那块」的正中
    const scrollX = (padX + (boxW - paper.width * zoom) / 2) / zoom - paper.x;
    const scrollY = (padTop + (boxH - paper.height * zoom) / 2) / zoom - paper.y;
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX, scrollY }, captureUpdate: 'NEVER' });
  } catch {
    /* 版本差异，忽略 */
  }
}

let sizeWatch = null;
function onReady(a) {
  exApi = a;
  if (import.meta.env.DEV) window.__exApi = a; // 只在开发预览里挂个把手，方便量几何
  setTimeout(() => {
    fitPaper(a);
    requestAnimationFrame(() => {
      fitted.value = true;
    });
    if (groupedOnLoad.value) {
      const els = a.getSceneElements();
      a.updateScene({ elements: els, captureUpdate: 'NEVER' });
      pending = { elements: els, appState: a.getAppState() };
      void saveNow();
    }
  }, 120);
  // 舞台尺寸变了（收素材栏 / 专注 / 拖窗口）跟着重新摆；尺寸没变就不动，免得打断正在看的位置
  const box = st => `${st.width}x${st.height}`;
  let last = box(a.getAppState());
  sizeWatch = setInterval(() => {
    const cur = box(a.getAppState());
    if (cur !== last) {
      last = cur;
      fitPaper(a);
      dockAll(); // 卡片尺寸变了（收起素材栏 / 改窗口），面板和菜单跟着重新贴边
    }
  }, 200);
  watchPanel();
}

let timer = 0;
let pending = null;
function onChange(payload) {
  pending = payload;
  const ids = ((payload && payload.appState) || {}).selectedElementIds || {};
  hasSel.value = Object.keys(ids).length > 0;
  scheduleFixCaptions((payload && payload.appState) || null);
  clearTimeout(timer);
  timer = setTimeout(saveNow, 800);
}

/** 松手：缩放刚结束，立刻把图注的字号掰回来（别等防抖） */
function onBoardPointerUp() {
  clearTimeout(captionTimer);
  void fixCaptions();
}

async function saveNow() {
  if (!pending || !board.value) return;
  const p = pending;
  pending = null;
  saving.value = true;
  try {
    const appState = p.appState || {};
    await api.saveBoard(board.value.id, {
      scene: {
        elements: p.elements || [],
        files: { ...files, ...((exApi && exApi.getFiles && exApi.getFiles()) || {}) },
        appState: {
          viewBackgroundColor: '#ffffff',
          scrollX: appState.scrollX,
          scrollY: appState.scrollY,
          zoom: appState.zoom,
        },
      },
    });
  } catch (e) {
    toast(e.message || '保存失败', 'err');
  } finally {
    saving.value = false;
  }
}

/* ---------------- 导出：先用 Excalidraw 自己渲成图，再走「截图 PDF」那条路 ---------------- */
const downloading = ref('');

async function renderImage() {
  const EX = await import('@excalidraw/excalidraw');
  const a = exApi;
  const appState = {
    ...a.getAppState(),
    exportBackground: true,
    viewBackgroundColor: '#ffffff',
    exportWithDarkMode: false,
    exportScale: 2,
  };
  return EX.exportToBlob({ elements: a.getSceneElements(), appState, files: a.getFiles(), mimeType: 'image/png' });
}

const blobDataURL = (blob) =>
  new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('读图失败'));
    fr.readAsDataURL(blob);
  });

async function exportPng() {
  if (!exApi || downloading.value) return;
  downloading.value = 'png';
  try {
    const blob = await renderImage();
    downloadBlob(blob, `${board.value.title || '排版板'}.png`);
    toast('图片好了', 'ok');
  } catch (e) {
    toast(e.message || '导图失败', 'err');
  } finally {
    downloading.value = '';
  }
}

async function exportPdf() {
  if (!exApi || downloading.value) return;
  downloading.value = 'pdf';
  try {
    const blob = await renderImage();
    const dataURL = await blobDataURL(blob);
    // 这张图铺满一页 A4，再交给我们那套「截图 PDF」出真 PDF
    const html = `<div class="pdf-page" style="padding:0"><img src="${dataURL}" style="display:block;width:100%;height:auto"></div>`;
    const pdf = await api.snapshotPdf({
      pages: [html],
      css: 'html,body{margin:0;padding:0;background:#fff}.pdf-page{width:210mm;height:297mm;overflow:hidden;background:#fff}',
      width: 794,
      snapWidth: 1588,
      filename: `${board.value.title || '排版板'}.pdf`,
    });
    downloadBlob(pdf, `${board.value.title || '排版板'}.pdf`);
    toast('PDF 好了', 'ok');
  } catch (e) {
    toast(e.message || '导出失败', 'err');
  } finally {
    downloading.value = '';
  }
}

window.addEventListener('blur', unpeek);


/* 关页面 / 刷新时把「还在防抖里」的那次改动用 keepalive 直接发出去，
   不然最后 0.8 秒内的摆放会丢（用户问「怎么保存场景」，这里补上兜底） */
function flushOnPageHide() {
  if (!pending || !board.value) return;
  const p = pending;
  pending = null;
  const appState = p.appState || {};
  try {
    api.saveBoard(
      board.value.id,
      {
        scene: {
          elements: p.elements || [],
          files: { ...files, ...((exApi && exApi.getFiles && exApi.getFiles()) || {}) },
          appState: { viewBackgroundColor: '#ffffff', scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom },
        },
      },
      { keepalive: true }
    );
  } catch {}
}
window.addEventListener('pagehide', flushOnPageHide);

onBeforeUnmount(() => {
  if (sidebarDragClean) sidebarDragClean();
  window.removeEventListener('pagehide', flushOnPageHide);
  if (sizeWatch) clearInterval(sizeWatch);
  if (panelWatch) panelWatch.disconnect();
  window.removeEventListener('blur', unpeek);
  unpeek();
  clearTimeout(timer);
  if (pending) void saveNow();
});

load();
</script>

<template>
  <div class="single bv2">
    <!-- 素材：点一个块 / 一张板就放到纸上（表格类是 3 倍像素的图，其它是原生对象） -->
    <aside class="board-drawer bv2-drawer" :class="{ 'is-closed': !drawerOpen }" @mouseleave="unpeek" @mousedown="onDrawerMouseDown" @click.capture="onDrawerClickCapture" @contextmenu="drawerMenu">
      <div class="board-drawer-top">
        <div class="board-drawer-t">
          素材<span class="board-drawer-n">{{ matCountText }}</span>
          <button class="bv2-dtoggle" title="收起素材栏（画布更宽）" @click="toggleDrawer">‹</button>
        </div>
        <div class="bv2-mattabs" role="tablist">
          <button
            v-for="tab in matTabs"
            :key="tab.key"
            type="button"
            role="tab"
            class="bv2-mattab"
            :class="{ 'is-on': matTab === tab.key }"
            :aria-selected="matTab === tab.key ? 'true' : 'false'"
            @click="matTab = tab.key"
          >
            {{ tab.label }} <em>{{ tab.n }}</em>
          </button>
        </div>
        <SearchBox
          v-model="q"
          class="bd-q"
          :icon-size="12"
          input-type="text"
          :spellcheck="false"
          :placeholder="matTab === 'exp' ? '搜编号 / 题目 / 产物' : matTab === 'cmp' ? '搜编号 / 名称 / 分子式' : '搜筛选表名'"
        />
        <div v-if="pickedMat.size" class="bv2-pickedbar">
          <span>已选 {{ pickedMat.size }} 项</span>
          <span class="bv2-pickedhint">拖到画布</span>
          <button type="button" @click="clearPicked">清除</button>
        </div>
      </div>
      <div class="board-drawer-body" @scroll="unpeek">
        <!-- 仿照实验记录 / 化合物库的中栏：按分类分段，一条一张小卡（编号 · 状态 · 分类 · 日期 + 题目），
             下面的胶囊才是「往纸上放哪一块」 -->
        <template v-if="matTab === 'exp'">
        <template v-for="sec in drawerSections" :key="sec.key">
          <div v-if="sec.name" class="bd-sec-head">
            <span class="bd-sec-name">{{ sec.name }}</span>
            <span class="bd-sec-n">{{ sec.rows.length }}</span>
          </div>
          <div v-for="e in sec.rows" :key="e.id" class="bd-rec" @contextmenu="experimentMenu($event, e, router)">
          <div class="bd-rec-head">
            <span class="mono">{{ e.code }}</span>
            <span v-if="e.status" class="tag" :class="STATUS_TONE[e.status]" style="font-size: 9px; padding: 0 5px">{{ e.status }}</span>
            <span v-if="sec.name" class="bd-rec-date">{{ shortDate(e.date) }}</span>
          </div>
          <div class="bd-rec-title">{{ e.title || e.objective || '（未命名实验）' }}</div>
          <div class="bd-rec-chips">
            <button
              v-for="c in chipsOf(e)"
              :key="c.key"
              class="bd-chip"
              data-mat="block"
              :data-id="e.id"
              :data-key="c.key"
              :data-matkey="`block:${e.id}:${c.key}`"
              :aria-pressed="pickedMat.has(`block:${e.id}:${c.key}`) ? 'true' : 'false'"
              :class="{ 'is-busy': busyKeys.has(`${e.code}-${c.key}`), 'is-picked': pickedMat.has(`block:${e.id}:${c.key}`) }"
              @mouseenter="peekBlock(e, c.key, $event)"
              @mouseleave="unpeek"
            >
              {{ c.label }}
            </button>
          </div>
          <div v-if="(tlcByExp[e.id] || []).length" class="bd-rec-tlc">
            <button
              v-for="t in tlcByExp[e.id]"
              :key="t.id"
              class="bd-thumb"
              data-mat="tlc"
              :data-id="t.id"
              :data-exp="e.id"
              :data-matkey="`tlc:${e.id}:${t.id}`"
              :aria-pressed="pickedMat.has(`tlc:${e.id}:${t.id}`) ? 'true' : 'false'"
              :class="{ 'is-picked': pickedMat.has(`tlc:${e.id}:${t.id}`) }"
              @mouseenter="peekTlc(e, t, $event)"
              @mouseleave="unpeek"
            >
              <img :src="`/api/files/${t.id}`" alt="" loading="lazy" />
            </button>
          </div>
          </div>
        </template>
        <div v-if="!exps.length" class="board-drawer-empty">这个课题还没有实验记录</div>
        </template>

        <template v-else-if="matTab === 'cmp'">
          <template v-for="sec in cmpSections" :key="sec.key">
          <div v-if="sec.name" class="bd-sec-head">
            <span class="bd-sec-name">{{ sec.name }}</span>
            <span class="bd-sec-n">{{ sec.rows.length }}</span>
          </div>
          <div v-for="c in sec.rows" :key="`cmp:${c.id}`" class="bd-rec bd-cmp" @contextmenu="compoundMenu($event, c, router)">
            <div class="bd-cmp-top">
              <div class="bd-cmp-fig">
                <img v-if="c.structure_id" :src="`/api/compound-files/${c.structure_id}`" alt="" loading="lazy" />
                <span v-else class="mono">—</span>
              </div>
              <div class="bd-cmp-info">
                <div class="bd-rec-head">
                  <span class="mono">{{ c.code }}</span>
                  <span v-if="c.kind" class="bd-cmp-kind">{{ c.kind }}</span>
                </div>
                <div class="bd-rec-title">{{ c.name || '（未命名化合物）' }}</div>
                <div class="bd-cmp-formula">{{ c.formula || '' }}<span v-if="c.mw"> · MW {{ c.mw }}</span></div>
              </div>
            </div>
            <div class="bd-rec-chips">
              <button
                v-for="part in cmpChipsOf(c)"
                :key="part.key"
                class="bd-chip"
                data-mat="cmp"
                :data-id="c.id"
                :data-part="part.key"
                :data-matkey="`cmp:${c.id}:${part.key}`"
                :aria-pressed="pickedMat.has(`cmp:${c.id}:${part.key}`) ? 'true' : 'false'"
                :class="{ 'is-busy': busyKeys.has(`cmp-${c.id}-${part.key}`), 'is-picked': pickedMat.has(`cmp:${c.id}:${part.key}`) }"
                :disabled="busyKeys.has(`cmp-${c.id}-${part.key}`)"
                @mouseenter="peekCompound(c, part, $event)"
                @mouseleave="unpeek"
              >{{ part.label }}</button>
            </div>
          </div>
          </template>
          <div v-if="!compounds.length" class="board-drawer-empty">这个课题还没有化合物</div>
          <div v-else-if="!shownCmp.length" class="board-drawer-empty">没搜到化合物</div>
        </template>

        <template v-else>
          <div v-for="s in shownScr" :key="`scr:${s.id}`" class="bd-rec bd-scr" @contextmenu="screeningMaterialMenu($event, s)">
            <div class="bd-rec-head">
              <span class="bd-scr-t">{{ s.title || '未命名条件筛选' }}</span>
              <span class="bd-rec-date">{{ s.entryCount }} 条 · {{ s.varCount }} 列</span>
            </div>
            <div class="bd-rec-chips">
              <button
                class="bd-chip"
                data-mat="scr"
                :data-id="s.id"
                :data-matkey="`scr:${s.id}`"
                :aria-pressed="pickedMat.has(`scr:${s.id}`) ? 'true' : 'false'"
                :class="{ 'is-busy': busyKeys.has(`scr-${s.id}`), 'is-picked': pickedMat.has(`scr:${s.id}`) }"
                :disabled="busyKeys.has(`scr-${s.id}`)"
                @mouseenter="peekScreening(s, $event)"
                @mouseleave="unpeek"
              >{{ busyKeys.has(`scr-${s.id}`) ? '生成中…' : '表格' }}</button>
            </div>
          </div>
          <div v-if="!screeningList.length" class="board-drawer-empty">这个课题还没有筛选表</div>
          <div v-else-if="!shownScr.length" class="board-drawer-empty">没搜到筛选表</div>
        </template>

        <div class="bd-rec-chips" style="margin-top: 10px">
          <AppButton @click="addText" variant="ghost">
            <Icon name="plus" :size="12" /> 文字
          </AppButton>
        </div>
      </div>
    </aside>

    <!-- 悬停预览：胶囊出那一块、TLC 小图出大图；不吃鼠标，扫过去就走 -->
    <Teleport to="body">
      <div
        v-if="peek"
        ref="peekEl"
        class="bd-peek"
        :style="{ left: peek.x + 'px', top: peek.y + 'px', ...(peek.kind === 'block' ? { width: peek.w + 'px' } : {}) }"
      >
        <div class="bd-peek-h">
          <span class="mono">{{ peek.code }}</span>
          <span>{{ peek.head || (peek.kind === 'tlc' ? 'TLC' : chipLabel(peek.key)) }}</span>
        </div>
        <img v-if="peek.kind === 'tlc'" class="bd-peek-img" :src="`/api/files/${peek.tlc.id}`" alt="" />
        <div v-else class="bd-peek-body" :style="{ zoom: peekZoom }" v-html="peekHtml" />
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="dragMat"
        class="bd-drag-ghost"
        :style="{ left: dragMat.x + 'px', top: dragMat.y + 'px' }"
      >{{ dragMat.label }}</div>
    </Teleport>

    <div class="bv2-stage">
      <div v-if="loading" class="bv2-card bv2-loading">读取中…</div>
      <!-- 画布 = 一张大卡片：和侧边栏、窗口边都留出空隙；工具与板级操作都浮在卡片里面 -->
      <div v-else class="bv2-card bv2-canvas" :class="{ 'is-fitted': fitted }">
        <div v-if="failed" class="bv2-fail">
          <p>这个画布起不来：{{ failed }}</p>
          <p class="bv2-fail-hint">把上面的报错截图发我就能定位。</p>
        </div>
        <ExcalidrawHost
          v-else
          ref="hostEl"
          :key="board ? board.id : 'board'"
          :initial="initial"
          @ready="onReady"
          @fail="failed = $event"
          @change="onChange"
          @pointerup="onBoardPointerUp"
        />

        <!-- 板级操作：浮在卡片右上角 -->
        <div class="bv2-fbar">
          <div class="bv2-scene">
            <button type="button" class="bv2-title" :title="`场景：${board ? board.title : ''}（点这里切换 / 新建场景）`" @click.stop="toggleScenes">
              <em class="bv2-scene-k">场景</em>
              <span>{{ board ? board.title : '排版板' }}</span>
              <Icon name="down" :size="10" />
            </button>
            <template v-if="sceneOpen">
              <div class="bv2-scene-mask" @click="sceneOpen = false" />
              <div class="bv2-scene-pop" @click.stop>
                <div class="bv2-scene-h">场景<span>{{ scenes.length }}</span></div>
                <button
                  v-for="s in scenes"
                  :key="s.id"
                  type="button"
                  class="bv2-scene-item"
                  :class="{ on: Number(s.id) === Number(route.params.id) }"
                  @click="gotoScene(s.id)"
                >
                  <span class="t">{{ s.title || '未命名场景' }}</span>
                  <span class="d mono">{{ shortAt(s.updated_at) }}</span>
                </button>
                <div class="bv2-scene-acts">
                  <button type="button" @click="newScene"><Icon name="plus" :size="10" /> 新建空白场景</button>
                  <button type="button" @click="renameScene">改名</button>
                  <button type="button" class="is-danger" @click="deleteScene">删掉</button>
                </div>
              </div>
            </template>
          </div>
          <span class="bv2-saved">{{ saving ? '保存中…' : '已保存' }}</span>
          <AppButton v-if="deletedBox"  @click="restoreDeleted" variant="ghost">恢复上次内容</AppButton>
          <AppButton :disabled="!!downloading" @click="exportPng" variant="ghost">存图</AppButton>
          <AppButton :disabled="!!downloading" @click="exportPdf">
            <Icon name="download" :size="12" /> 导出 PDF
          </AppButton>
          <button
            class="bv2-menu"
            :class="{ 'is-on': panelOpen }"
            title="菜单：画布背景 / 重置画布 / 帮助（材质：Excalidraw 主菜单）"
            @pointerdown.stop.prevent
            @mousedown.stop.prevent
            @click.stop="togglePanel"
          >☰</button>
        </div>
        <button v-if="!drawerOpen" class="bv2-dopen" title="展开素材栏" @click="toggleDrawer">›</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bv2 { display: flex; align-items: stretch; height: 100%; padding: 0; overflow: hidden; }
/* 素材栏宽度：跟中栏列表（--panes-w 336）对齐，素材卡才放得下「编号 · 状态 · 日期」一行 */
.bv2-drawer { flex: 0 0 336px; flex-shrink: 0; }
.bv2 .bd-chip.is-busy { background: var(--accent-soft); color: var(--accent-ink); }
.bv2 .bd-thumb:disabled, .bv2 .bd-chip:disabled { opacity: 0.55; cursor: default; }
/* 整个内容区就是画布：只有顶上一条 46px 给工具用，其余全给纸 */
.bv2-stage {
  position: relative; flex: 1 1 auto; min-width: 0;
  display: flex; flex-direction: column;
  padding: 12px 14px 14px 12px;   /* 跟侧边栏 / 窗口边留出空隙 */
}
/* 画布本体＝一张大卡片 */
.bv2-card {
  position: relative; flex: 1 1 auto; min-height: 0;
  border-radius: var(--card-r, 10px); background: var(--card-bg, #fff); overflow: hidden;
  box-shadow: var(--card-shadow, 0 0 0 1px var(--line), 0 2px 6px rgba(20, 18, 14, 0.05));
}
.bv2-loading { display: flex; align-items: center; justify-content: center; color: var(--ink-4); font-size: 12px; }
/* 素材栏收起：画布拿满整条宽度，左边留一个小小的展开把手 */
.bv2-drawer { position: relative; transition: flex-basis 0.16s ease; }
.bv2-drawer.is-closed { flex-basis: 0; width: 0; border-right: 0; padding: 0; overflow: hidden; }
.bv2-dtoggle {
  margin-left: auto; border: 0; background: none; color: var(--ink-4); cursor: pointer;
  font-size: 14px; line-height: 1; padding: 0 2px;
}
.bv2-dtoggle:hover { color: var(--ink-2); }
.bv2-dopen {
  position: absolute; left: 6px; top: 58px; z-index: 7;
  width: 20px; height: 20px; border: 0; border-radius: 4px;
  background: #fff; box-shadow: 0 1px 3px rgba(20, 18, 14, 0.12);
  color: var(--ink-3); cursor: pointer; font-size: 13px; line-height: 1;
}
.bv2-fbar {
  position: absolute; top: 6px; right: 10px; z-index: 6;
  display: flex; align-items: center; gap: 6px; height: 38px;
}
.bv2-title {
  max-width: 26vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-family: var(--serif); font-size: 14px; color: var(--ink-2); margin-right: 4px;
}
.bv2-fail {
  position: absolute; inset: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 8px; padding: 24px;
  background: var(--canvas); text-align: center; font-size: 12.5px; color: var(--ink-2);
}
.bv2-fail-hint { color: var(--ink-4); font-size: 11.5px; }
.bv2-saved { font-size: 10.5px; color: var(--ink-4); margin-right: 2px; }
.bv2-canvas { opacity: 0; }
.bv2-canvas.is-fitted { opacity: 1; transition: opacity 140ms ease; }
/* 窗口窄的时候：板名让位、工具按钮缩一圈，别跟右边那排操作叠在一起 */
@media (max-width: 1460px) {
  .bv2-title { display: none; }
  .bv2-canvas :deep(.excalidraw) { --lg-button-size: 30px; --default-button-size: 30px; }
}
@media (max-width: 1240px) {
  .bv2-canvas :deep(.excalidraw) { --lg-button-size: 26px; --default-button-size: 26px; }
  .bv2-saved { display: none; }
}

/* ---- 画布上只留工具 + 自己的 ☰；素材库 / 缩放撤销 / 提示藏掉 ----
   样式面板不用汉堡：选中图形后 Excalidraw 自己弹 .App-menu__left（JS 里钉到卡片左下角），
   窄窗口则是底部那条 .App-bottom-bar 里的调色板。 */
.bv2-canvas :deep(.layer-ui__wrapper__top-right),
.bv2-canvas :deep(.layer-ui__wrapper__footer),
.bv2-canvas :deep(.HintViewer),
.bv2-canvas :deep(.disable-zen-mode) { display: none !important; }

/* 工具条浮在卡片左上角（不再占用单独一条；左上角那颗 ☰ 已挪到右上） */
.bv2-canvas :deep(.App-top-bar) { display: flex !important; justify-content: flex-start !important; align-items: flex-start; }
.bv2-canvas :deep(.App-top-bar > *) { margin-left: 0 !important; }
/* 选中元素时 Excalidraw 会往工具条左边塞一个 24px 的格子（里面只有已经藏掉的汉堡按钮），
   工具条被顶右 24px、跟 ☰ 之间裂开一道缝 —— 把这一格压成 0 宽（**别用 display:none**：
   样式面板 .App-menu__left 是挂在它里面的，藏了父节点面板就再也出不来），工具条始终贴着 ☰。 */
.bv2-canvas :deep(.App-menu_top__left) {
  display: flex !important;
  width: 0 !important; min-width: 0 !important; flex: 0 0 0 !important;
}

/* 窄一点的时候 Excalidraw 会切成「手机版」UI（容器 < ~730px）：那套会多出
   右边一排「素材库 / 锁 / 手」和左下角的汉堡菜单 —— 全藏掉，只留工具条 */
.bv2-canvas :deep(.mobile-misc-tools-container) { display: none !important; }
.bv2-canvas :deep(.main-menu-trigger) { display: none !important; }
/* 手机版底部那条：**留着**——选中图形后 Excalidraw 把「颜色 / 填充 / 线宽 / 层次」那些样式控件放在这 */
.bv2-canvas :deep(.App-bottom-bar) {
  position: absolute; left: 0; right: 0; bottom: 10px; top: auto;
  width: auto; height: auto; pointer-events: none;
  display: flex; justify-content: center; padding: 0;
}
.bv2-canvas :deep(.App-bottom-bar .Island) { width: auto; }
.bv2-canvas :deep(.App-bottom-bar > *) { pointer-events: auto; }
.bv2-canvas :deep(.FixedSideContainer_side_top) { top: 8px; left: 8px; right: 8px; bottom: auto; height: auto; }
/* 原生样式面板（选中图形后自动出现的 .App-menu__left，描边/背景/线宽/透明度/图层…）：
   它的 offset parent 是工具条那一层，改不了，所以 JS 里用 position:fixed 按卡片位置算到左下角；
   这里是万一没挂上时的兜底（钉卡片左上、让过工具条那行）。 */
.bv2-canvas :deep(.App-menu__left) {
  position: absolute;
  left: 8px;
  top: 54px;
  z-index: 20;
  max-height: calc(100% - 62px);
  overflow-y: auto;
}
/* ☰：右上角那组里的最后一个小方块（原来浮在左上角，占掉工具条 38px） */
.bv2-menu {
  flex: 0 0 auto;
  width: 30px; height: 30px; padding: 0; border-radius: 7px; cursor: pointer;
  border: 1px solid var(--line-2); background: #fff; color: var(--ink-2);
  font-size: 14px; line-height: 1;
  box-shadow: 0 1px 2px rgba(20, 18, 14, 0.06);
}
.bv2-menu:hover { color: var(--ink); border-color: var(--ink-4); }
.bv2-menu.is-on { color: var(--accent-ink); border-color: var(--accent); background: #fdf7f3; }
.bv2-canvas :deep(.App-menu_top) { display: flex; justify-content: flex-start; gap: 0; }
.bv2-canvas :deep(.shapes-section) { justify-content: flex-start; }

/* 素材栏数据源 tabs：实验 / 化合物库 / 筛选表 */
.bv2-mattabs { display: flex; gap: 4px; margin: 2px 0 8px; }
.bv2-mattab {
  flex: 1 1 0; min-width: 0; border: 1px solid var(--line-2); border-radius: 6px;
  background: #fff; padding: 4px 3px; font-size: 10.5px; color: var(--ink-3); cursor: pointer;
  white-space: nowrap;
}
.bv2-mattab em { font-style: normal; font-family: var(--mono); font-size: 9px; color: var(--ink-4); margin-left: 2px; }
.bv2-mattab:hover { color: var(--ink); }
.bv2-mattab.is-on { color: var(--accent-ink); border-color: var(--accent); background: #fdf7f3; }
.bv2-mattab.is-on em { color: var(--accent-ink); }
.bd-cmp-top { display: flex; gap: 9px; align-items: center; margin-bottom: 6px; }
.bd-cmp-fig {
  flex: 0 0 64px; height: 46px; border: 1px solid var(--line); border-radius: 4px;
  background: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.bd-cmp-fig img { max-width: 100%; max-height: 100%; object-fit: contain; }
.bd-cmp-fig .mono { font-size: 10px; color: var(--ink-4); }
.bd-cmp-info { flex: 1 1 auto; min-width: 0; }
.bd-cmp-kind { font-size: 9px; padding: 0 5px; border-radius: 999px; background: #f2efe9; color: var(--ink-3); }
.bd-cmp-formula { margin-top: 2px; font-family: var(--mono); font-size: 9.5px; color: var(--ink-3); }
.bd-scr-t { flex: 1 1 auto; min-width: 0; font-size: 12.5px; font-weight: 600; color: var(--ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 从素材栏拖到画布：跟手的标题小条 + 拖拽时 cursor */
body.is-bd-dragging, body.is-bd-dragging * { cursor: grabbing !important; user-select: none !important; }
.bd-drag-ghost {
  position: fixed; z-index: 9999; pointer-events: none;
  transform: translate(-50%, -150%);
  max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 4px 10px; border-radius: 5px;
  background: rgba(30, 27, 22, 0.88); color: #fff; font-size: 11px;
  box-shadow: 0 8px 20px rgba(20, 18, 14, 0.25);
}

/* 素材单击=选中；is-picked 是选中的那一个/多个 */
.bd-chip.is-picked { background: var(--accent-ink); color: #fff; }
.bd-chip.is-picked:hover { background: var(--accent-ink); color: #fff; }
.bd-thumb.is-picked { outline: 2px solid var(--accent); outline-offset: 1px; }
.bv2-pickedbar {
  display: flex; align-items: center; gap: 6px; margin: 7px 0 0;
  font-size: 10.5px; color: var(--accent-ink);
}
.bv2-pickedhint { color: var(--ink-3); }
.bv2-pickedbar button { margin-left: auto; border: 0; background: none; padding: 0; font: inherit; font-size: 10.5px; color: var(--ink-3); cursor: pointer; }
.bv2-pickedbar button:hover { color: var(--ink); }
</style>
