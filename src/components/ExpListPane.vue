<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from './Icon.vue';
import CatPick from './CatPick.vue';
import { store, loadList, loadBoot, recordCategories, addCategory, createExperiment } from '../store.js';
import { STATUSES, STATUS_SHORT, STATUS_TONE } from '../lib/ui.js';
import { api } from '../api.js';
import { listDiff, scaleOf } from '../lib/expDiff.js';
import { moveRecordsBack, pushUndo, restoreGroups } from '../lib/undo.js';
import { confirm, prompt, toast } from '../lib/feedback.js';
import { CTX_SEP, openCtxMenu } from '../lib/ctxmenu.js';
import { createPointerSort } from '../lib/pointdrag.js';
import { logDrag } from '../lib/draglog.js';
import { sortMembers } from '../lib/groupsort.js';
import { persistOpenStacks } from '../store.js';
import { withFlip } from '../lib/flip.js';
import { experimentMenu, groupMenu } from '../lib/rowmenu.js';

const route = useRoute();
const router = useRouter();
const q = ref(store.filters.q);
let timer = null;

onMounted(() => {
  if (!store.items.length) void loadList();
});

/** 换了记录就把那条卡片平缓地滚进视野（用户：「鼠标滚动切换的话，需要有个平缓动画，在侧边栏和纸页面」）。
    `block:'nearest'` = 已经在视野里就不动，只把跑到外面的那条拉回来；平行组用卡片堆那张。 */
let followTimer = 0;
watch(
  () => route.params.id,
  async (id) => {
    if (!id) return;
    clearTimeout(followTimer);
    await nextTick();
    followTimer = window.setTimeout(() => {
      const el =
        document.querySelector('.listpane .exp-card[aria-current="true"]') ||
        document.querySelector('.listpane .exp-stack.is-active');
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
  }
);

watch(q, (v) => {
  store.filters.q = v;
  clearTimeout(timer);
  timer = setTimeout(() => void loadList(), 220);
});

/** 下拉里的一个值：分类 id / 'none' / 'status:进行中' —— 互斥，选一个清另一个 */
const filterValue = computed(
  () => store.filters.category || (store.filters.status ? `status:${store.filters.status}` : '')
);

async function setFilter(v) {
  if (v.startsWith('status:')) {
    store.filters.status = v.slice(7);
    store.filters.category = '';
  } else {
    store.filters.status = '';
    store.filters.category = v;
  }
  await loadList();
}

async function newCategory() {
  const name = await prompt({ title: '新建分类', placeholder: '比如：方法学 A、手性配体库', confirmText: '建' });
  if (!name) return;
  try {
    await addCategory(name, 'experiment');
    toast(`建好了「${name}」，在实验页的「分类」里选它`);
  } catch (e) {
    toast(e.message || '建不了这个分类', 'err');
  }
}

/** 这一条属于哪个分类（没有就是未分类） */
const catName = (it) => it.category_name || '';

const activeId = () => (route.name === 'editor' ? Number(route.params.id) : null);

/**
 * 中栏列表的行：同一个平行组（重复 / 控制变量实验）收成一张卡片堆，
 * 其余还是一行一条。组里第一条当「面子」，正在看的是组里哪一条就把哪条翻到前面。
 */
/* 展开着哪些组存在 store 里（不是组件内）：/list 和 /e/:id 是两个页面，
   点进记录时这个组件会被重建，存在组件里的状态一重建就没了 → 卡片堆会自己收起 */
/* 动画没走完就不再响应（约一个过渡时长的防抖）：连续快点两下时，Vue 会等上一段
   展开动画收完再开始收起，看着是「先弹到满高再收回去」，像抖了一下。 */
const stackBusy = new Set();
function toggleGroup(gid) {
  if (stackBusy.has(gid)) return;
  stackBusy.add(gid);
  window.setTimeout(() => stackBusy.delete(gid), membersMs() + 40);
  if (isGroupOpen(gid)) {
    delete store.openStacks[gid];
    manuallyClosed.add(gid);
  } else {
    // **可以同时展开好几摞**（用户：「不要手风琴」）：点开新的那摞时，别的保持原样。
    // 想一次只开一摞的话，在这里加一句 `clearOpenStacks()`（或者直接改 hydrate 那侧）。
    store.openStacks[gid] = true;
    manuallyClosed.delete(gid);
  }
  persistOpenStacks();   // 记进 uiprefs：刷新别把它收回去
}
/** 用户手动收起过的组（本轮记住就行；刷新后按「当前记录在哪一摞」重新判断） */
const manuallyClosed = reactive(new Set());
/* **当前这条记录所在的那一摞，首帧就算展开**：以前是 `EditorView.load()` 里补一句
   `store.openStacks[gid] = true`，那一句要等接口回来才跑 —— 列表先按「收起」画一帧、
   数据到了再展开，刷新时看到的就是「闪一下 / 跳一下」。这里直接从路由参数推出来，
   首帧就是展开状态，`store.openStacks` 只用来记「用户手动开合过哪些」。 */
const autoOpenGid = computed(() => {
  const id = Number(route.params.id);
  if (!id) return '';
  const row = rows.value.find((r) => r.members?.some((m) => m.id === id));
  return row ? row.gid : '';
});
function isGroupOpen(gid) {
  if (gid && gid === autoOpenGid.value && !manuallyClosed.has(gid)) return true;
  return !!store.openStacks[gid];
}
/* 滚动位置也一样跟着走：点开一条记录再回来，别跳回顶部 */
const bodyEl = ref(null);
let scrollRestored = false;
function saveScroll(e) {
  store.listScroll = Math.round(e.currentTarget.scrollTop);
}
function restoreScroll() {
  if (scrollRestored) return;
  const el = bodyEl.value;
  if (!el || !store.items.length) return;      // 还没数据就先等 watch 再来一次
  scrollRestored = true;
  if (store.listScroll > 0) el.scrollTop = store.listScroll;
}
onMounted(() => nextTick(restoreScroll));
watch(() => store.items.length, () => nextTick(restoreScroll));

/** 从列表接口的投料表签名里取溶剂：体积 + 每 mmol 用量（放大时看它有没有等比） */
function solventPerMmol(item) {
  for (const one of String(item?.reagent_sig || '').split('|')) {
    const [role, name, , , ul] = one.split(':');
    if (role !== '溶剂') continue;
    const vol = Number(ul);
    const mmol = Number(item?.base_mmol);
    if (!(vol > 0) || !(mmol > 0)) return null;
    return { name, vol, per: vol / mmol };
  }
  return null;
}

const rows = computed(() => {
  const out = [];
  const seen = new Set();
  for (const it of store.items) {
    const gid = it.group_id || '';
    if (!gid) {
      out.push({ key: `e${it.id}`, one: it, anchor: it.id });
      continue;
    }
    if (seen.has(gid)) continue;
    seen.add(gid);
    const members = store.items.filter((x) => (x.group_id || '') === gid);
    // 搜索只命中组里一条时，不装成卡片堆
    if (members.length < 2) {
      out.push({ key: `e${it.id}`, one: it, anchor: it.id });
      continue;
    }
    // 组员行的先后：组里存了 order_json（拖过位置）就按它，没存过就按创建先后（最早那条当「面子」）
    const ordered = sortMembers(members);
    const base = ordered[0];
    // 列表接口没带 variant（那是编辑页用完整投料表算的），这里用列表里有的条件字段自己比
    const withVariant = ordered.map((m) => {
      const diffs = m.id === base.id ? [] : listDiff(base, m);
      // 规模不同不算改条件（重复实验放大 / 缩小很正常），单独提示
      // 规模变了：能认出放大 / 缩小就写「放大 ×2」，否则写「0.2 → 0.25 mmol」
      const sc = m.base_mmol == null ? null : scaleOf(base.base_mmol, m.base_mmol);
      const scaleNote =
        String(base.base_mmol ?? '') !== String(m.base_mmol ?? '') && m.base_mmol != null
          ? base.base_mmol == null
            ? `${m.base_mmol} mmol`   // 基准那条没记规模，就别写「— → 0.2」
            : (sc?.text || `${base.base_mmol} → ${m.base_mmol} mmol`)
          : '';
      // 放大的时候顺便说清「溶剂到底有没有等比」：等比就一句话，没等比就把每 mmol 的量写出来
      // （这不进「改了什么」，只在这颗规模小注的悬停提示里）
      let scaleTip = scaleNote ? `规模 ${base.base_mmol} → ${m.base_mmol} mmol（${sc && sc.dir ? `${sc.text} ${sc.factor} 倍，` : ''}不算改条件）` : '';
      if (scaleNote) {
        const sa = solventPerMmol(base);
        const sb = solventPerMmol(m);
        if (sa && sb && sa.name === sb.name && sa.vol !== sb.vol) {
          const per = (v) => (v >= 1000 ? `${Math.round((v / 1000) * 10) / 10} mL` : `${Math.round(v * 10) / 10} µL`);
          // 顺带把浓度也写出来（用户问的就是「浓度是多少到多少」）
          const m = (x) => {
            const v = x.per > 0 ? 1000 / x.per : 0;   // µL/mmol → M
            if (!(v > 0)) return '—';
            return `${v >= 1 ? v.toFixed(1) : Math.round(v * 100) / 100} M`;
          };
          scaleTip += `；${sb.name} ${per(sa.vol)} → ${per(sb.vol)}，浓度 ${m(sa)} → ${m(sb)}`;
        }
      }
      // 只差规模也算「另一种条件」（不然整摞会被读成「重复 ×2」），但卡片上不再重复写一遍——
      // 规模本来就有自己那行小注
      const variant =
        m.id === base.id
          ? '基准'
          : diffs.length
            ? `改：${diffs.join('、')}`
            : scaleNote
              ? (sc && sc.dir ? sc.text : '改：规模')
              : '重复';
      // 认得出「放大 / 缩小」时，变体胶囊已经写了这句，就别再挂一颗重复的小注
      const showScaleChip = Boolean(scaleNote) && !(sc && sc.dir);
      return { ...m, diffs, variant, scaleNote, scaleTip, showScaleChip };
    });
    const allRepeat = withVariant.every((m) => m.variant === '基准' || m.variant === '重复');
    // 「重复」跟基准是同一套条件，不算多出来的一种；只有真改了变量的才算
    const kinds = new Set(
      withVariant.filter((m) => m.variant !== '基准' && m.variant !== '重复').map((m) => m.variant)
    );
    const active = withVariant.find((m) => m.id === activeId());
    const yields = withVariant.map((m) => m.yield_pct).filter((y) => y != null && y >= 0 && y <= 100);
    out.push({
      key: `g${gid}`,
      gid,
      anchor: ordered[0].id,     // 位置按「最早那条」算，新建平行实验不会让这一堆往上跳
      members: withVariant,
      kindLabel: allRepeat ? `重复 ×${withVariant.length}` : `${kinds.size + 1} 种条件`,
      face: active || withVariant[0],
      mean: yields.length ? Math.round((yields.reduce((a, b) => a + Number(b), 0) / yields.length) * 10) / 10 : null,
    });
  }
  // 卡片堆按基准那条在列表里的位置排：新建平行实验会排在列表最前，
  // 但那一堆仍然待在原来的位置（以前整堆会突然跳到最上面）
  const slot = new Map(store.items.map((x, i) => [x.id, i]));
  return out.sort((a, b) => (slot.get(a.anchor) ?? 1e9) - (slot.get(b.anchor) ?? 1e9));
});

/* ---- 中栏列表拖动排序 ----
   自己实现（`lib/pointdrag.js`）：卡片是 button，Safari 里原生拖放起不了拖。
   一摞（平行组）拖起来是整摞一起动——只挪面子会把同一个组拆到两个分类里。
   行身份用 `anchor`（这一行最早那条的 id）认，一摞的位置本来就按它算。 */
const dragId = ref(null);
const drop = ref(null);       // 落点：{ key: 哪一段, at: 这一段里第几行前面 }
const dragH = ref(74);        // 占位格高度 = 被拖那张卡的真实高度

/* 分类分组：下拉停在「全部分类」时，列表就按分类分段显示（顺序跟设置页 / 卡片墙一致），
   没记录的分类也留一行——那一行就是拖拽换分类的落点。
   在下拉里选了具体分类才平铺，不然看不出自己在看哪一段。 */
const grouping = computed(() => !store.filters.category);

/**
 * 分类段头的右键菜单：左键不再「点一下就筛」（整列跳过去太容易误触），
 * 该做的事都收进这里——只看这一类、在这里新建、改名、删掉（未分类那一段只有前两项）。
 */
function catMenu(ev, sec) {
  const items = [
    { key: 'only', label: `筛选「${sec.name}」`, icon: 'search' },
    { key: 'add', label: '在此分类新建实验', icon: 'plus' },
  ];
  if (sec.catId != null) {
    items.push(
      CTX_SEP,
      { key: 'rename', label: '重命名分类', icon: 'edit' },
      { key: 'delete', label: '删除分类', icon: 'trash', danger: true }
    );
  }
  openCtxMenu(ev, items, async (key) => {
    if (key === 'only') return setFilter(sec.catId == null ? 'none' : String(sec.catId));
    if (key === 'add') return createIn(sec);
    if (key === 'rename') {
      const name = await prompt({ title: '重命名分类', value: sec.name, confirmText: '改名' });
      if (!name || name === sec.name) return;
      try {
        await api.saveCategory(sec.catId, { name });
        await Promise.all([loadBoot(), loadList()]);
      } catch (e) {
        toast(e.message || '改不了', 'err');
      }
      return;
    }
    if (key === 'delete') {
      const ok = await confirm({
        title: `删除「${sec.name}」这个分类？`,
        body: '分类里的记录会变成「未分类」，记录本身不会被删掉。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.deleteCategory(sec.catId);
        if (String(store.filters.category) === String(sec.catId)) store.filters.category = '';
        await Promise.all([loadBoot(), loadList()]);
      } catch (e) {
        toast(e.message || '删不掉', 'err');
      }
    }
  });
}

/** 在某个分类段里新建一条实验（`catId == null` = 未分类那一段，明确落未分类） */
async function createIn(sec) {
  const exp = await createExperiment(sec.catId == null ? null : sec.catId);
  router.push(`/e/${exp.id}`);
}

const sections = computed(() => {
  const all = rows.value;
  if (!grouping.value) return [{ key: 'list', name: '', catId: undefined, rows: all }];
  const byCat = new Map();
  for (const r of all) {
    const cid = rowCategory(r);
    const k = cid == null || cid === '' ? 'none' : String(cid);
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k).push(r);
  }
  const out = [];
  for (const c of recordCategories('experiment')) {
    const k = String(c.id);
    out.push({ key: `cat:${k}`, name: c.name, catId: Number(c.id), rows: byCat.get(k) || [] });
    byCat.delete(k);
  }
  // 列表里有、分类表里没有的（老记录挂在已删的分类上）也得有落处，别让它们消失
  for (const [k, rs] of [...byCat]) {
    if (k === 'none' || !rs.length) continue;
    out.push({ key: `cat:${k}`, name: rs[0].category_name || '其他分类', catId: Number(k), rows: rs });
    byCat.delete(k);
  }
  out.push({ key: 'cat:none', name: '未分类', catId: null, rows: byCat.get('none') || [] });
  return out;
});

/** 眼睛看到的顺序（分类 → 行 → 卡片堆里的成员）：记录页 ↑↓ / 滚轮切换照这个走，
    这样才能从一条平行实验翻到**别的实验**去，而不是只在组里打转。 */
const visualOrder = computed(() =>
  sections.value.flatMap((sec) =>
    sec.rows.flatMap((r) => (r.one ? [Number(r.one.id)] : r.members.map((m) => Number(m.id))))
  )
);
watch(visualOrder, (v) => {
  store.listOrder = v;
}, { immediate: true });

/* 拖它自己那一格、或者紧后头那一格，都不用再画落点格（原地没动） */
function showSlot(sec, at) {
  const d = drop.value;
  if (!d || d.key !== sec.key || d.at !== at) return false;
  const s = sec.rows.findIndex((r) => r.anchor === dragId.value);
  return !(s >= 0 && (at === s || at === s + 1));
}

/* 把一条拖到另一条的正中间＝并成一组（pointdrag 的 `ontoId`）；落在边上还是排序 */
const groupHover = ref(null);

/* 从**组员行**拖起来的那个成员 id：拖到这一摞外面时就把这一条拆出去（用户：「不能直接拖拽出去吗」）。
   从面子卡拖 = 整摞一起挪（老行为），所以这里要区分是从哪儿按下去的。 */
let dragMemberId = null;
let dragMemberGid = '';
/* 拖组员行时鼠标底下压着哪一条组员：压在同一摞的另一条上就是「换位置」（跟日期无关，纯手排）。
   `after` = 落在那一行的下半截（放到它下面）。 */
const memberDrop = ref(null);
/* 松手时 pointdrag 先 `onCancel()` 再 `onDrop()`：取消那一刻把落点抄下来，onDrop 才有得用 */
let pendingMemberDrop = null;
function hitMember(x, y) {
  // 拖动时手上那张虚影卡（`.drag-ghost`）正压在光标底下，`elementFromPoint` 只会摸到它；
  // 所以用 `elementsFromPoint` 把这一串元素都拿出来，跳过虚影，找第一个真的组员行。
  const list = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
  for (const el of list) {
    if (!el || !el.closest || el.closest('.drag-ghost')) continue;
    const row = el.closest('[data-member-id]');
    if (!row) continue;
    const r = row.getBoundingClientRect();
    return {
      id: Number(row.getAttribute('data-member-id')),
      gid: row.getAttribute('data-member-gid') || '',
      after: y > r.top + r.height / 2,
    };
  }
  return null;
}
const sorter = createPointerSort({
  name: 'exp-list',
  onStart: (id) => {
    dragId.value = id;
    const el = document.querySelector(`[data-drag-card="${id}"]`);
    if (el) dragH.value = Math.round(el.getBoundingClientRect().height);
  },
  // 每一段（一个分类）自己是一个落区：gap = 插到这一段的第几行前面
  onTarget: (id, groupKey, gap, ontoId) => {
    const onto = ontoId && ontoId !== id ? ontoId : null;
    // 拖着组员行在**自己那一摞**里挪：只换位置，别去动列表的落点格（也别亮「并组」提示）
    if (dragMemberId) {
      const t = memberDrop.value;
      if (t && t.gid === dragMemberGid) return;
      memberDrop.value = null;
      groupHover.value = null;
      return;
    }
    if (onto) {
      // 要并组就别再摆占位格：占位格一插，整摞被顶下去，看着像「没接住」
      if (drop.value) drop.value = null;
      if (groupHover.value === onto) return;
      groupHover.value = onto;
      return;
    }
    if (groupHover.value) groupHover.value = null;
    const sec = sections.value.find((s) => s.key === groupKey);
    if (!sec) return;
    const at = Math.min(gap, sec.rows.length);
    if (drop.value && drop.value.key === sec.key && drop.value.at === at) return;
    // 占位格一插进去，下面的卡片就要下移：用 FLIP 滑过去，别瞬移
    withFlip([...document.querySelectorAll('.listpane .exp-card')], () => {
      drop.value = { key: sec.key, at };
    });
  },
  onDrop: (id, groupKey, gap, ontoId) => {
    // 组员行在同一摞里换位置：别的什么都不做（不并组、不拆出去）
    // 注意 pointdrag 的松手顺序是 `cleanup(); onCancel(); onDrop();`——
    // 落点要是在 onCancel 里清掉就没了，所以取消时先把它抄到 `pendingMemberDrop`。
    const md = memberDrop.value || pendingMemberDrop;
    const memberId = dragMemberId;
    pendingMemberDrop = null;
    logDrag({ surface: 'exp-list', phase: 'member-drop', id: memberId, hit: md, gid: dragMemberGid });
    memberDrop.value = null;
    if (memberId && md && md.gid === dragMemberGid && md.id !== memberId) {
      void reorderMember(memberId, md.id, md.after);
      return;
    }
    const onto = ontoId && ontoId !== id ? ontoId : null;
    if (onto) mergeRows(id, onto);
    else dropRow(id, groupKey, gap);
  },
  onCancel: () => {
    pendingMemberDrop = memberDrop.value;
    dragId.value = null; drop.value = null; groupHover.value = null; memberDrop.value = null;
  },
});

function onRowDown(ev, row) {
  // 面子卡：整摞挪
  dragMemberId = null;
  dragMemberGid = '';
  sorter.down(ev, row.anchor);
}

/** 组员行：**在同一摞里挪 = 换位置**；拖到这一摞外面才把这一条拆出去 */
function onMemberDown(ev, row, m) {
  dragMemberId = Number(m.id);
  dragMemberGid = row.gid;
  memberDrop.value = null;
  pendingMemberDrop = null;
  // 按一下鼠标/触控板会抖 1–2px：**没超过点拖的 6px 阈值之前不算落点**，
  // 否则一"点"组员行就闪出那道强调色落点线（用户：「点击子卡片的时候，可能会触发拖拽的那个线」）。
  // 阈值跟 `pointdrag` 判"算不算拖动"用的那个一致，两边不会打架。
  const x0 = ev.clientX;
  const y0 = ev.clientY;
  let armed = false;
  const track = (e) => {
    if (!armed) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
      armed = true;
    }
    memberDrop.value = hitMember(e.clientX, e.clientY);
  };
  const off = () => {
    window.removeEventListener('mousemove', track, true);
    window.removeEventListener('mouseup', off, true);
  };
  window.addEventListener('mousemove', track, true);
  window.addEventListener('mouseup', off, true);
  sorter.down(ev, row.anchor);
}

/**
 * 组员行换位置：存到组里（`exp_groups.order_json`），**排第一的那条就是基准**。
 * 只是顺序，不动任何记录内容。
 */
async function reorderMember(fromId, toId, after) {
  const row = rows.value.find((r) => (r.members || []).some((m) => Number(m.id) === fromId));
  if (!row) return;
  const ids = row.members.map((m) => Number(m.id)).filter((id) => id !== fromId);
  const at = ids.indexOf(toId);
  if (at < 0) return;
  ids.splice(after ? at + 1 : at, 0, fromId);
  try {
    await api.orderGroup(row.gid, ids);
    await loadList();
  } catch (e) {
    toast(e.message || '调不了顺序', 'err');
  }
}

/** 改动项的悬浮条：hover 出、移开就收（不展开卡片，`.listpane` 会裁掉溢出的东西所以走 Teleport） */
const diffTip = ref(null);
let diffTipTimer = 0;
function showDiffTip(ev, m) {
  if (!m.diffs || m.diffs.length <= 3) return;
  clearTimeout(diffTipTimer);
  const r = ev.currentTarget.getBoundingClientRect();
  const w = 300;
  diffTip.value = {
    left: Math.max(8, Math.min(r.left, window.innerWidth - w - 12)),
    top: r.bottom + 4,
    items: m.diffs,
  };
}
/* 收的时候留 200ms：从改动行移到浮层要跨 4px 的缝，立刻收会「够不着」 */
function hideDiffTip() {
  clearTimeout(diffTipTimer);
  diffTipTimer = window.setTimeout(() => { diffTip.value = null; }, 200);
}
/** 鼠标移进浮层就取消「待会儿收起来」（Vue 模板里不能直接调全局 clearTimeout，
    必须包一层方法，否则每次 mouseenter 都是一条 TypeError: clearTimeout is not a function） */
function keepDiffTip() {
  clearTimeout(diffTipTimer);
}
onBeforeUnmount(() => clearTimeout(diffTipTimer));

/** 点卡片：拖完那一下的 click 不要跳页面 */
function goRow(id) {
  if (sorter.clickIsDrag()) return;
  router.push(`/e/${id}`);
}

/**
 * 一摞「共有的那点信息」：底物 → 产物、状态汇总、日期范围。
 * 面子卡只放这些 —— 逐条的东西（编号 / 日期 / 附件数 / 改了什么）都在组员行上，别重复两遍。
 */
function shortDate(d) {
  return String(d || '').replace(/^\d{4}-/, '');
}

function groupInfo(row) {
  const ms = row.members || [];
  // 同一个字段在一摞里可能有几种值（底物换过没统一 / 有一条写错）：按值计数，
  // 多于一种就把它亮出来，别只闷头取第一个当成整组的底物
  const kinds = (f) => {
    const m = new Map();
    for (const x of ms) {
      const v = String(x[f] || '').trim();
      if (v) m.set(v, (m.get(v) || 0) + 1);
    }
    return m;
  };
  const dates = ms.map((m) => String(m.date || '')).filter(Boolean).sort();
  const range = dates.length
    ? dates[0] === dates[dates.length - 1]
      ? shortDate(dates[0])
      : `${shortDate(dates[0])} – ${shortDate(dates[dates.length - 1])}`
    : '';
  const counts = new Map();
  for (const m of ms) counts.set(m.status, (counts.get(m.status) || 0) + 1);
  const subs = kinds('substrates');
  const prods = kinds('product_name');
  const sub = [...subs.keys()][0] || '';
  const prod = [...prods.keys()][0] || '';
  return {
    sub,
    prod,
    // 一摞里有几种底物：>1 时卡片上写「多种底物 · N 种」，hover 看每种几条
    subKinds: subs.size,
    subMixed: subs.size > 1,
    subTip: [...subs].map(([k, v]) => `${k} ×${v}`).join(' / '),
    // 产物同理：底物都不一样了，再拿第一条的产物当整组产物就是错的
    prodKinds: prods.size,
    prodMixed: prods.size > 1,
    prodTip: [...prods].map(([k, v]) => `${k} ×${v}`).join(' / '),
    // 底物和产物同名时不写「A → A」，只留一次（脱羰这类反应常常同名，看着像写错了）
    same: Boolean(sub && prod && sub === prod),
    range,
    // 统计压成一段：「2/4 完成」比「已完成 2 · 进行中 2」省一半宽度，
    // 面子卡那一行才有地方给日期和「展开 ▾」（它们原来挤成一排五件事，视觉同权）
    stat: (() => {
      const done = counts.get('已完成') || 0;
      return done === ms.length ? '全部完成' : `${done}/${ms.length} 完成`;
    })(),
  };
}

/** 这一行的分类（一摞就看作面子上那条的分类） */
function rowCategory(row) {
  if (!row) return null;
  return (row.one ? row.one.category_id : row.face.category_id) ?? null;
}

/** 拖到另一行/另一摞上：并成一组（目标本来就是一组就并进去） */
async function mergeRows(anchor, targetAnchor) {
  const row = rows.value.find((r) => r.anchor === anchor);
  // 落点可能报上来的是**某一摞里某条组员**的 id（拖到子卡片上时），所以除了 anchor 也要认组员
  const dst = rows.value.find(
    (r) => r.anchor === targetAnchor || (r.members || []).some((m) => Number(m.id) === Number(targetAnchor))
  );
  dragId.value = null;
  drop.value = null;
  groupHover.value = null;
  if (!row || !dst) return;
  const ids = row.one ? [row.one.id] : row.members.map((m) => m.id);
  const dstIds = dst.one ? [dst.one.id] : dst.members.map((m) => m.id);
  if (dstIds.some((id) => ids.includes(id))) return;   // 本来就在同一组
  // 撤销用：被动到的每一条原来在哪一组（拖的那摞 + 被并进去的那摞）
  const prevGroups = {};
  for (const m of [...(row.one ? [row.one] : row.members), ...(dst.one ? [dst.one] : dst.members)]) {
    prevGroups[m.id] = String(m.group_id || '');
  }
  const into = String(dst.face?.group_id || dst.members?.map((m) => m.group_id).find(Boolean) || dst.one?.group_id || '');
  // 新建一组时两张卡都要报上去（只报拖的那张会被服务端拒）
  try {
    await api.adoptGroup(into ? ids : [...ids, ...dstIds], '', into);
    pushUndo(into ? '并入平行组' : '并成平行组', restoreGroups({ prev: prevGroups, reload: async () => { await loadList(); await loadBoot(); } }));
    toast(into ? '已并入该平行组' : `已将 ${ids.length + dstIds.length} 条并为一个平行组`);
    await loadList();
    await loadBoot();
  } catch (e) {
    toast(e.message || '未能并组', 'err');
  }
}

async function dropRow(anchor, groupKey, gap) {
  dragId.value = null;
  drop.value = null;
  const sec = sections.value.find((s) => s.key === groupKey);
  const row = rows.value.find((r) => r.anchor === anchor);
  if (!row || !sec) return;

  const at = Math.min(gap, sec.rows.length);
  const rest = sec.rows.filter((r) => r.anchor !== anchor);
  let pos = 0;
  for (let i = 0; i < at && i < sec.rows.length; i += 1) if (sec.rows[i].anchor !== anchor) pos += 1;
  const nextRow = rest[pos] || null;

  const curCat = rowCategory(row);
  // 平铺（正在按分类 / 状态筛）时 sec.catId 是 undefined，按「不换分类」处理
  const nextCat = sec.catId === undefined ? curCat : sec.catId;
  const changing = (curCat ?? null) !== (nextCat ?? null);

  // 原地没动（落点还是它自己后面那一行）就不发请求
  const curIdx = sec.rows.findIndex((r) => r.anchor === anchor);
  if (!changing && (sec.rows[curIdx + 1] || null) === nextRow) return;

  // 从组员行拖起来、而且落点在这一摞之外 → 这一条从平行组里拆出来，插到落点那里
  const ownIdx = sec.rows.findIndex((r) => r.anchor === anchor);
  const outsideOwnStack = !(at === ownIdx || at === ownIdx + 1);
  if (dragMemberId && !row.one && row.members.length > 1 && outsideOwnStack) {
    await pullOutOfStack(dragMemberId, nextCat, nextRow, row);
    return;
  }

  const ids = row.one ? [row.one.id] : row.members.map((m) => m.id);
  const before = nextRow ? nextRow.anchor : null;
  // 撤销用：这一摞原来在哪一类、插在谁前面
  const originNext = (sec.rows[curIdx + 1] || null)?.anchor ?? null;
  try {
    // 整摞按顺序插到同一个 before 前面：先面子、再组员，顺序就不会被打乱
    for (const one of ids) await api.moveExperiment(one, { category_id: nextCat, before_id: before });
    pushUndo('移动记录', moveRecordsBack({ ids, categoryId: curCat ?? null, beforeId: originNext, reload: async () => { await loadList(); await loadBoot(); } }));
    await loadList();
    await loadBoot();
    if (changing) toast(`已移到「${sec.name || '未分类'}」`, 'info', 1600);
  } catch (e) {
    toast(e.message || '移动不了', 'err');
  }
}

/** 把一条组员从平行组里拆出来，并按拖到的位置插好（服务端：组里剩不到两条会自动解散整组） */
async function pullOutOfStack(memberId, nextCat, nextRow, row) {
  dragId.value = null;
  drop.value = null;
  groupHover.value = null;
  dragMemberId = null;
  // 撤销用：原来在哪一组、组里还有谁、组名（组被解散时要靠它重建）
  const gid = String(row?.face?.group_id || row?.members?.map((m) => m.group_id).find(Boolean) || '');
  const siblings = (row?.members || []).map((m) => Number(m.id));
  const gtitle = String(row?.face?.group_title || '');
  try {
    await api.ungroupExperiment(memberId);
    await api.moveExperiment(memberId, { category_id: nextCat, before_id: nextRow ? nextRow.anchor : null });
    pushUndo('从平行组里拖出来', async () => {
      // 组还在 → 塞回去；组已被解散（剩不到两条）→ 用原组名重建，并把兄弟一起拉回来
      try {
        await api.adoptGroup([memberId], '', gid);
      } catch {
        await api.adoptGroup([...new Set([...siblings, memberId])], gtitle, '');
      }
      await loadList();
      await loadBoot();
    });
    await loadList();
    await loadBoot();
    toast('已从平行组里拖出来（这条变回普通卡片）');
  } catch (e) {
    toast(e.message || '拖不出来', 'err');
  }
}

/** 记录类型（试反应 / 条件筛选…）。反应类型单独做成一颗胶囊（`.tag.is-rxn`），不挤进那段文字里 */
const rxnDesc = (m) => String(m.kind || '').trim();
/* 两步反应那条链：`第 2 步`（单独一条记录、没接就不显示） */
const chainTag = (it) => (Number(it && it.chain_len) > 1 ? `第 ${Number(it.chain_step) || 1} 步` : '');
const rxnType = (m) => String(m.rxn_type || '').trim();

/* 组员段展开 / 收起：高度 + 上边距一起过渡，下面那些卡片跟着被推下去，
   不是「啪」地多出一块。每堆内容高度不一样，所以现场量 scrollHeight；
   动画收尾把内联样式清掉、高度交回内容自己算（内容变了也不会卡在某个定值）。 */
/* 展开/收起**不再做 height 动画**：高度过渡每帧都要让整列重新排版，是这一下卡顿的来源。
   改成纯 CSS 的淡入 + 4px 上移（只动 opacity / transform，走合成层），开合是瞬时的、很跟手。 */
const MEMBERS_MS = 120;
const membersMs = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : MEMBERS_MS;

/** 组里任意一条正在看，就把卡片堆标成选中 */
function isGroupActive(row) {
  return row.members.some((m) => m.id === activeId());
}

/**
 * 点卡片堆的面子：**正在看这一组**时不再重复跳同一条记录（页面没变化，看着像没反应），
 * 改成展开 / 收起组员；别的组还是照旧跳过去（跳过去会由 EditorView 自动展开）。
 */
/** 卡片堆上右键：整组的动作 + 「单独处理」里每条子实验一个子菜单 */
function onStackMenu(ev, row) {
  groupMenu(ev, row, router, { onRenameGroup: () => renameGroup(row) });
}

/** 给这一摞起名 / 改名（存 `exp_groups.title`；空 = 清掉，回到显示子实验标题） */
async function renameGroup(row) {
  const gid = String(row.face?.group_id || row.members?.map((m) => m.group_id).find(Boolean) || '');
  if (!gid) {
    toast('这一组还没收成平行组', 'warn');
    return;
  }
  const next = await prompt({
    title: '设置组名（留空 = 显示各条记录的标题）',
    value: row.face?.group_title || '',
    placeholder: '例如：配体筛选（P(Cy)₃ → RuPhos）',
    allowEmpty: true,
  });
  if (next == null) return;
  try {
    await api.setGroupTitle(gid, next);
    toast(next ? '名字已保存' : '已恢复显示子实验标题');
    await loadList();
    await loadBoot();
  } catch (e) {
    toast(e.message || '存不上', 'err');
  }
}

/**
 * 面子卡：**单击进记录，双击开合**（用户：「双击是展开卡片，然后单击就还是跳转到对应的记录」）。
 * 两次点击之间要等一小会儿才知道是不是双击：单击先挂 260ms 的定时器，
 * 第二下到了就撤掉跳转、改成开合。代价是单击进记录会慢 0.26s——
 * 这是"同一个元素上既要单击又要双击"绕不开的。
 */
let stackClickTimer = 0;
function onStackFace(row) {
  if (sorter.clickIsDrag()) return;
  if (stackClickTimer) {
    clearTimeout(stackClickTimer);
    stackClickTimer = 0;
    toggleGroup(row.gid);
    return;
  }
  stackClickTimer = window.setTimeout(() => {
    stackClickTimer = 0;
    router.push(`/e/${row.face.id}`);
  }, 260);
}
onBeforeUnmount(() => {
  if (stackClickTimer) clearTimeout(stackClickTimer);
  stackClickTimer = 0;
});
</script>

<template>
  <div class="listpane">
    <div class="listpane-head">
      <!-- 分类 + 状态都收进右边这个下拉，跟搜索框并排一行 -->
      <div class="searchrow">
        <div class="searchbox">
          <Icon name="search" :size="13" />
          <input v-model="q" type="search" placeholder="搜试剂、条件、表征…" autocomplete="off" />
        </div>
        <CatPick
          :value="filterValue"
          :categories="recordCategories('experiment')"
          :statuses="STATUSES"
          count-key="exp_count"
          @change="setFilter"
          @create="newCategory"
        />
      </div>
    </div>

    <div class="listpane-body" ref="bodyEl" @scroll="saveScroll">
      <!-- 「全部分类」时按分类分段：每段自己就是一个拖放落区（拖进去 = 换分类） -->
      <section
        v-for="sec in sections"
        :key="sec.key"
        class="list-cat"
        :class="{ 'is-drop-target': drop && drop.key === sec.key }"
        :data-drag-group="sec.key"
        :data-drag-count="sec.rows.length"
        @contextmenu="catMenu($event, sec)"
      >
        <!-- 分类这一行不在左键上做事（点一下就整列跳过去，太容易误触）：
             **右键**出菜单（只看这一类 / 在这里新建 / 改名 / 删掉），右边那颗＋是新建 -->
        <div v-if="grouping" class="list-cat-row">
          <span class="list-cat-head">
            <span class="list-cat-name">{{ sec.name }}</span>
            <span class="list-cat-count">{{ sec.rows.length }}</span>
          </span>
          <button
            type="button"
            class="list-cat-add"
            :title="`在「${sec.name}」里新建实验`"
            @click.stop="createIn(sec)"
          >
            <Icon name="plus" :size="11" />
          </button>
        </div>
        <template v-for="(row, ri) in sec.rows" :key="row.key">
          <div v-if="showSlot(sec, ri)" class="list-drop-slot" :style="{ height: `${dragH}px` }" />
        <!-- 普通记录 -->
        <button
          v-if="row.one"
          class="exp-card can-drag"
          :class="{ 'is-dragging': dragId === row.anchor, 'is-group-target': groupHover === row.anchor }"
          :aria-current="row.one.id === activeId() ? 'true' : 'false'"
          :data-drag-card="row.anchor"
          :data-drag-group="sec.key"
          :data-drag-index="ri"
          @mousedown="onRowDown($event, row)"
          @click="goRow(row.one.id)"
          @contextmenu="experimentMenu($event, row.one, router, { category: sec.catId == null ? null : { id: sec.catId, name: sec.name } })"
        >
          <div class="top">
            <span class="exp-code">{{ row.one.code }}</span>
            <span v-if="row.one.locked" class="exp-lock" title="已锁定，只能查看"><Icon name="lock" :size="11" /></span>
            <span class="tag" :class="STATUS_TONE[row.one.status]" style="font-size: 9px; padding: 1px 6px">{{ row.one.status }}</span>
            <span v-if="chainTag(row.one)" class="tag is-step">{{ chainTag(row.one) }}</span>
            <span v-if="rxnType(row.one)" class="tag is-rxn">{{ rxnType(row.one) }}</span>
            <span class="exp-date">{{ row.one.date }}</span>
          </div>
          <div class="exp-title">
            <span class="exp-name">{{ row.one.title || row.one.objective || '（未命名实验）' }}</span>
            <template v-if="row.one.objective && row.one.objective !== row.one.title">
              <span class="exp-rule" aria-hidden="true" />
              <span class="exp-desc-inline">{{ row.one.objective }}</span>
            </template>
          </div>
          <div class="exp-meta">
            <span v-if="!grouping && catName(row.one)" class="cat-tag">{{ catName(row.one) }}</span>
            <span v-if="row.one.project">{{ row.one.project }}</span>
            <template v-if="rxnDesc(row.one)"><span class="sep">·</span><span>{{ rxnDesc(row.one) }}</span></template>
            <template v-if="row.one.yield_pct != null"><span class="sep">·</span><span style="color: var(--ok)">{{ row.one.yield_pct }}%</span></template>
            <template v-if="row.one.attach_count"><span class="sep">·</span><span>{{ row.one.attach_count }} 附件</span></template>
          </div>
        </button>

        <!-- 平行组：叠成一张卡片，后面露出两层纸边；展开后组员一条一行 -->
        <div
          v-else
          class="exp-stack"
          :class="{ 'is-active': isGroupActive(row) }"
          :data-drag-group="sec.key"
          :data-drag-count="ri + 1"
          :data-drop-onto="row.anchor"
          :data-onto-group="sec.key"
          :data-onto-index="ri"
        >
          <!-- 两张垫纸挂在 stack-top 上，只跟着面子那张卡片，不跟着展开出来的组员行 -->
          <div class="stack-top">
            <div
              class="exp-card is-stack can-drag"
              :class="{ 'is-dragging': dragId === row.anchor, 'is-group-target': groupHover === row.anchor }"
              :aria-current="isGroupActive(row) && !isGroupOpen(row.gid) ? 'true' : 'false'"
              role="button"
              tabindex="0"
              :data-drag-card="row.anchor"
              :data-drag-group="sec.key"
              :data-drag-index="ri"
              :title="`单击打开 ${row.face.code} · 双击${isGroupOpen(row.gid) ? '收起' : '展开'}组员`"
              @mousedown="onRowDown($event, row)"
              @click="onStackFace(row)"
              @keydown.enter="onStackFace(row)"
              @contextmenu="onStackMenu($event, row)"
            >
              <!-- 面子卡只留「这一摞共有的一点信息」：条数 / 状态汇总 / 日期范围 + 底物 → 产物。
                   逐条的信息（编号 / 状态 / 日期 / 附件 / 改了什么）全在组员行上，不再重复一遍 -->
              <div class="top">
                <span v-if="row.face.locked" class="exp-lock" title="已锁定，只能查看"><Icon name="lock" :size="11" /></span>
                <span class="stack-badge">平行 ×{{ row.members.length }}</span>
                <span class="stack-stat">{{ groupInfo(row).stat }}</span>
                <span class="stack-range">{{ groupInfo(row).range }}</span>
                <button
                  type="button"
                  class="stack-more"
                  :title="isGroupOpen(row.gid) ? '收起组员' : '展开组员'"
                  :aria-label="isGroupOpen(row.gid) ? '收起组员' : '展开组员'"
                  :aria-expanded="isGroupOpen(row.gid) ? 'true' : 'false'"
                  @click.stop="toggleGroup(row.gid)"
                >
                  {{ isGroupOpen(row.gid) ? '▴' : '▾' }}
                </button>
              </div>
              <div v-if="row.face.group_title" class="exp-title is-group">
                <span class="exp-name is-group-name">{{ row.face.group_title }}</span>
              </div>
              <div v-if="groupInfo(row).sub || groupInfo(row).prod" class="stack-face-line">
                <span
                  class="stack-face-sub"
                  :class="{ 'is-mixed': groupInfo(row).subMixed }"
                  :title="groupInfo(row).subMixed
                    ? `这一组不是同一个底物：\n${groupInfo(row).subTip}`
                    : groupInfo(row).sub"
                >{{ groupInfo(row).subMixed ? `多种底物 · ${groupInfo(row).subKinds} 种` : groupInfo(row).sub }}</span>
                <template v-if="groupInfo(row).prod && !groupInfo(row).same">
                  <span class="stack-arrow">→</span>
                  <span
                    class="stack-face-prod"
                    :class="{ 'is-mixed': groupInfo(row).prodMixed }"
                    :title="groupInfo(row).prodMixed
                      ? `这一组产物不止一种：\n${groupInfo(row).prodTip}`
                      : groupInfo(row).prod"
                  >{{ groupInfo(row).prodMixed ? `多种产物 · ${groupInfo(row).prodKinds} 种` : groupInfo(row).prod }}</span>
                </template>
              </div>
            </div>
          </div>
          <div v-if="isGroupOpen(row.gid)" class="stack-members">
              <button
                v-for="m in row.members"
                :key="m.id"
                class="exp-card is-member"
                :class="{
                  'drop-before': memberDrop && memberDrop.gid === row.gid && memberDrop.id === m.id && !memberDrop.after,
                  'drop-after': memberDrop && memberDrop.gid === row.gid && memberDrop.id === m.id && memberDrop.after,
                  'is-dragged-member': dragMemberId === Number(m.id) && dragId === row.anchor,
                }"
                :aria-current="m.id === activeId() ? 'true' : 'false'"
                :data-member-id="m.id"
                :data-member-gid="row.gid"
                @mousedown="onMemberDown($event, row, m)"
                @click="router.push(`/e/${m.id}`)"
                @contextmenu.stop="experimentMenu($event, m, router, { groupSize: row.members.length, onRenameGroup: () => renameGroup(row) })"
              >
                <div class="top">
                  <!-- 左半边（编号 / 状态 / 分类 / 反应类型…）可以在自己的列里换行；
                       右半边（日期 · 产率 · 附件数）永远贴着这一行的右边缘，不会被挤到下一行 -->
                  <span class="top-left">
                  <span class="exp-code">{{ m.code }}</span>
                  <span v-if="m.locked" class="exp-lock" title="已锁定，只能查看"><Icon name="lock" :size="11" /></span>
                  <!-- 面子卡瘦身以后，分类这种「每条也能看」的信息就落在组员行上 -->
                  <span v-if="!grouping && catName(m)" class="cat-tag">{{ catName(m) }}</span>
                  <span class="tag" :class="STATUS_TONE[m.status]" style="font-size: 9px; padding: 1px 6px">{{ m.status }}</span>
                  <!-- 组员行不再显示「记录类型」（条件筛选 / 试反应）：它跟分类、组头的信息重复，
                       而且跟状态 / 反应类型 / 改动并排时永远挤成两行（「移除组分」孤零零掉到下一行）。
                       类型在记录页抬头和面子卡上都有。 -->
                  <span v-if="rxnType(m)" class="tag is-rxn">{{ rxnType(m) }}</span>
                  <span
                  v-if="(!m.diffs || !m.diffs.length) && m.variant !== '改：规模'"
                  class="stack-variant"
                  :title="m.scaleTip || ''"
                >{{ m.variant }}</span>
                  <span v-if="m.showScaleChip" class="stack-scale" :title="m.scaleTip">{{ m.scaleNote }}</span>
                  </span>
                  <!-- 右边这一组（日期 / 产率 / 附件数）整体靠右、自成一块：
                       以前它们几个跟在标签后面流式排，一挤就把「2 附件」甩到下一行去 -->
                  <span class="top-right">
                    <!-- 日期只写 月-日（跟封面那一行一致）：年份在记录页抬头有，这里省下 34px 就不会把标签挤换行 -->
                    <span class="exp-date" :title="m.date">{{ shortDate(m.date) }}</span>
                    <span v-if="m.yield_pct != null" class="member-yield">{{ m.yield_pct }}%</span>
                    <span v-if="m.attach_count" class="member-attach" :title="`${m.attach_count} 个附件`">
                      <Icon name="file" :size="10" />{{ m.attach_count }}
                    </span>
                  </span>
                </div>
                <div class="exp-title">
                  <span class="exp-name">{{ m.title || m.objective || '（未命名实验）' }}</span>
                  <template v-if="m.objective && m.objective !== m.title">
                    <span class="exp-rule" aria-hidden="true" />
                    <span class="exp-desc-inline">{{ m.objective }}</span>
                  </template>
                </div>
                <!-- 改了什么：**最多摆 3 项**，其余收成「+N」，hover 给全量。
                     以前一条改 10 项的记录（温度/时长/光照/气氛/装置 + 5 个投料增减）
                     会把组员行撑到 136px（正常 54–76），一摞里就它一个特别高。
                     行高一致比"一眼看全改动"更重要 —— 全量在 title 里。 -->
                <!-- 改了什么：默认只露前 3 项；鼠标移上来**弹一个悬浮条**列出全部，
                     不撑开卡片（用户：「就是类似悬浮条呢，不展开卡片」）。
                     浮层 Teleport 到 body：`.listpane` 是 overflow:hidden，留在里面会被裁掉。 -->
                <div
                  v-if="m.diffs && m.diffs.length"
                  class="member-diff"
                  @mouseenter="showDiffTip($event, m)"
                  @mouseleave="hideDiffTip"
                >
                  <span v-for="(d, di) in m.diffs.slice(0, 3)" :key="d" class="member-diff-item">{{ d }}</span>
                  <span v-if="m.diffs.length > 3" class="member-diff-more">+{{ m.diffs.length - 3 }}</span>
                </div>
              </button>
            </div>
        </div>
      </template>

        <div v-if="showSlot(sec, sec.rows.length)" class="list-drop-slot" :style="{ height: `${dragH}px` }" />
        <div v-if="grouping && !sec.rows.length" class="list-cat-blank">拖一条记录到这里</div>
      </section>

      <div v-if="!store.items.length" class="empty-note">
        {{ store.filters.q ? '无匹配记录' : '暂无实验记录。' }}
      </div>
    </div>

    <!-- 改动项的悬浮条：列全部的「改了什么」，不撑开卡片 -->
    <Teleport to="body">
      <div
        v-if="diffTip"
        class="diff-tip"
        :style="{ left: `${diffTip.left}px`, top: `${diffTip.top}px` }"
        @mouseenter="keepDiffTip"
        @mouseleave="hideDiffTip"
      >
        <span v-for="d in diffTip.items" :key="d" class="member-diff-item">{{ d }}</span>
      </div>
    </Teleport>
  </div>
</template>
