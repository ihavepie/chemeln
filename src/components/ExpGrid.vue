<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from './Icon.vue';
import { api } from '../api.js';
import { moveRecordsBack, pushUndo, restoreGroups } from '../lib/undo.js';
import { store, loadBoot, loadList, recordCategories, createExperiment } from '../store.js';
import { createPointerSort } from '../lib/pointdrag.js';
import { sortMembers } from '../lib/groupsort.js';
import { withFlip } from '../lib/flip.js';
import { STATUS_TONE } from '../lib/ui.js';
import { confirm, prompt, toast } from '../lib/feedback.js';
import { CTX_SEP, openCtxMenu } from '../lib/ctxmenu.js';
import { experimentMenu } from '../lib/rowmenu.js';

const route = useRoute();
const router = useRouter();

onMounted(() => {
  void loadList();
});

/* 正筛着某个分类时，新建的记录直接放进那个分类 */
/** 指定分类的空组就地新建（点空分类那一行的小「＋」）；不传就跟当前筛选走 */
async function create(categoryId = undefined) {
  const exp = await createExperiment(categoryId);
  router.push(`/e/${exp.id}`);
}

const activeId = () => (route.name === 'editor' ? Number(route.params.id) : null);

/**
 * 缩略图：**优先记录页那张**（按投料表拼好、缓存过的），退其次反应式附件，最后产物/底物的结构式。
 * 附件是生成那一刻的快照，改了投料表它不会变，卡片和记录页就会显示两个不同的反应式（用户报过）。
 * 缓存里的图可能已经作废（化合物结构改过，服务端指纹对不上会回 404）→ 那张加载失败就退回附件。
 */
/* 两步反应那条链：卡片上标「第 2 步」（没接的记录不标） */
const chainTag = (it) => (Number(it && it.chain_len) > 1 ? `第 ${Number(it.chain_step) || 1} 步` : '');
const badThumb = reactive(new Set());
function onThumbErr(it) {
  if (!badThumb.has(it.id)) badThumb.add(it.id);
}
const thumbOf = (it) =>
  it.has_scheme && !badThumb.has(it.id)
    ? `/api/experiments/${it.id}/scheme.svg`
    : it.preview_id
      ? `/api/files/${it.preview_id}`
      : it.preview_cmp_file
        ? `/api/compound-files/${it.preview_cmp_file}`
        : '';

/* 悬停浮出大图：176px 的卡片上反应式只能缩到 ~70px 高，想看清就悬停（400ms 再弹，别跟手乱闪）。
   浮层 Teleport 到 body + position:fixed —— `.editor` 是滚动容器，overflow 会把浮层裁掉。
   鼠标一离开卡片就收，浮层本身 `pointer-events: none`，不会抢 hover。 */
const peek = ref(null);   // { src, code, title, x, y, w, h }
let peekTimer = null;
function peekEnter(e) {
  if (document.body.classList.contains('is-pointer-dragging')) return;   // 正拖着卡片，别弹
  const el = e.currentTarget;              // 原生事件过了这一拍 currentTarget 就没了，先存下来
  const it = peekItemOf(el);
  const src = it && thumbOf(it);
  if (!src) return;
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => {
    if (document.body.classList.contains('is-pointer-dragging')) return;
    const r = el.getBoundingClientRect();
    const W = Math.min(560, Math.round(window.innerWidth * 0.46));
    const H = Math.round(W / 2.3);        // 反应式大约 2.3:1，先按这个估高度（图加载完会自己撑）
    const right = r.right + 14;
    const x = right + W <= window.innerWidth - 12 ? right : Math.max(12, r.left - 14 - W);
    const y = Math.max(12, Math.min(r.top - 20, window.innerHeight - H - 12));
    peek.value = { src, code: it.code, title: it.title || it.objective || '', x, y, w: W };
  }, 400);
}
function peekLeave() {
  clearTimeout(peekTimer);
  peek.value = null;
}
/** 从缩略图元素找回它属于哪条记录（卡片上挂了 data-drag-card = id） */
function peekItemOf(el) {
  const card = el.closest('[data-drag-card]');
  const id = card ? Number(card.dataset.dragCard) : 0;
  const all = store.items || [];
  return all.find((x) => Number(x.id) === id) || null;
}
const peekStyle = computed(() =>
  peek.value ? { left: `${peek.value.x}px`, top: `${peek.value.y}px`, width: `${peek.value.w}px` } : {});

const cats = computed(() => recordCategories('experiment'));

/** 同一 group_id 的实验在墙上收成一摞：面子是正在看的那条（没有就看最早那条），
 *  后面露两层纸边，垫一个「平行 ×N」。点开的是面子那条，其余的在左栏卡片堆 / 书签里切。 */
function stackOf(items) {
  const out = [];
  const byGid = new Map();
  for (const it of items) {
    const gid = it.group_id || '';
    if (!gid || !(it.group_size > 1)) {
      out.push({ key: `i${it.id}`, it, members: [it], anchor: it.id });
      continue;
    }
    const found = byGid.get(gid);
    if (found) {
      found.members.push(it);
      continue;
    }
    const card = { key: `g${gid}`, it, members: [it], anchor: it.id };
    byGid.set(gid, card);
    out.push(card);
  }
  for (const c of out) {
    if (c.members.length < 2) continue;
    c.members = sortMembers(c.members);   // 组里手排过顺序就按它（跟中栏卡片堆、记录页书签同一套）
    c.it = c.members.find((m) => m.id === activeId()) || c.members[0];
    c.anchor = c.members[0].id;      // 位置按「基准那条」（手排过的话就是排第一的那条）算
  }
  // 按「基准那条」在列表里的位置排：新建一条平行实验会排到最前面，
  // 但那一摞不该跟着跳到最上面去
  const slot = new Map(items.map((x, i) => [x.id, i]));
  return out.sort((a, b) => (slot.get(a.anchor) ?? 1e9) - (slot.get(b.anchor) ?? 1e9));
}

/** 每个分类都占一格（空的也显示），筛了某类就只留那一组；未分类放最后 */
const groups = computed(() => {
  const all = store.items;
  const filter = store.filters.category;          // '' 全部 / 'none' 未分类 / id
  const out = [];
  for (const g of cats.value) {
    if (filter && filter !== String(g.id)) continue;
    out.push({
      key: `c${g.id}`,
      id: g.id,
      name: g.name,
      project: g.project || '',
      items: all.filter((it) => Number(it.category_id) === g.id),
      cards: stackOf(all.filter((it) => Number(it.category_id) === g.id)),
    });
  }
  if (!filter || filter === 'none') {
    const rest = all.filter((it) => !it.category_id);
    out.push({ key: 'none', id: null, name: '未分类', project: '', items: rest, cards: stackOf(rest) });
  }
  return out;
});

/** 只在「看全部」且确实分了组的时候显示分组标题 */
const showHeads = computed(() => !store.filters.category && groups.value.length > 1);

/* ---- 拖卡片换分类 / 换位置 ----
   自己实现（`lib/pointdrag.js`）：卡片是 <button>，Safari 里原生 draggable 经常起不了拖。 */
const dragId = ref(null);      // 用「面子那条」的 id 认卡片；一摞就整摞一起挪
const dropKey = ref('');
const gapAt = ref(-1);         // 落在该组第几张卡片前面（等于数量 = 放到最后）

/** 拖起来的那张卡片在哪一组（卡片身份按 card.it.id 认） */
function cardOf(id) {
  for (const g of groups.value) {
    // 卡片的 `data-drag-card` 是面子那条的 id，但落点也可能来自组员 —— 两种都认
    const card =
      g.cards.find((c) => c.it.id === id) ||
      g.cards.find((c) => (c.members || []).some((m) => Number(m.id) === Number(id)));
    if (card) return { g, card };
  }
  return null;
}

/* 把一张卡拖到**另一张卡的正中间**＝并成一组（pointdrag 会回 `ontoId`）。
   落在卡片边上还是插到它前面/后面。 */
const groupHover = ref(null);

const sorter = createPointerSort({
  name: 'exp-grid',
  onStart: (id) => { dragId.value = id; },
  onTarget: (id, groupKey, gap, ontoId) => {
    const onto = ontoId && ontoId !== id ? ontoId : null;
    if (onto) {
      // 想并成一组：不要插位占位格，只把目标卡点亮
      if (groupHover.value === onto) return;
      groupHover.value = onto;
      return;
    }
    if (groupHover.value) groupHover.value = null;
    if (groupKey === dropKey.value && gap === gapAt.value) return;   // 同一个落点就不折腾
    // 占位格一插进去整面墙就重排：用 FLIP 让它「滑」过去，而不是瞬移一格
    withFlip([...document.querySelectorAll('.grid-card, .grid-stack')], () => {
      dropKey.value = groupKey;
      gapAt.value = gap;
    });
  },
  onDrop: (id, groupKey, gap, ontoId) => {
    const onto = ontoId && ontoId !== id ? ontoId : null;
    if (onto) mergeCards(id, onto);
    else dropCard(id, groupKey, gap);
  },
  onCancel: () => {
    dragId.value = null;
    dropKey.value = '';
    gapAt.value = -1;
    groupHover.value = null;
  },
});

function onCardDown(ev, card) {
  // 不设「有分类才能拖」的门槛：未分类里也要能排顺序
  sorter.down(ev, card.it.id);
}

/** 拖完松手那一下会再冒一个 click，别让它跳进那条记录 */
function openCard(card) {
  if (sorter.clickIsDrag()) return;
  router.push(`/e/${card.it.id}`);
}

/** 拖到另一张卡上：并成一组（目标本来就是一堆的话，并进它那一组） */
async function mergeCards(id, targetId) {
  const src = cardOf(id);
  const dst = cardOf(targetId);
  dragId.value = null;
  dropKey.value = '';
  gapAt.value = -1;
  groupHover.value = null;
  if (!src || !dst) return;
  const ids = src.card.members.map((m) => m.id);
  const dstIds = dst.card.members.map((m) => m.id);
  if (dstIds.some((id) => ids.includes(id))) return;   // 本来就在同一组
  const prevGroups = {};
  for (const m of [...src.card.members, ...dst.card.members]) prevGroups[m.id] = String(m.group_id || '');
  const into = String(dst.card.it.group_id || dst.card.members.map((m) => m.group_id).find(Boolean) || '');
  // 新建一组时**两张卡都要报上去**（只报拖的那张会被服务端拒：「至少要两条才能成一组」）；
  // 并进已有组只报拖的那张就够了。
  try {
    await api.adoptGroup(into ? ids : [...ids, ...dstIds], '', into);
    pushUndo(into ? '并入平行组' : '并成平行组', restoreGroups({ prev: prevGroups, reload: async () => { await loadList(); await loadBoot(); } }));
    toast(into ? '已并入该平行组' : `已将 ${ids.length + 1} 条并为一个平行组`);
    await loadList();
    await loadBoot();
  } catch (e) {
    toast(e.message || '未能并组', 'err');
  }
}

/**
 * 卡片墙的 meta 只显示一行、超出用渐变淡出：hover 给全量，信息不丢。
 * 用户：「1 感觉可能不太好吧，不然信息不太全了」——保留一行排版的稳定，
 * 但把被截掉的那部分放到 title 上。
 */
function metaTitle(it) {
  const bits = [];
  if (it.category_name) bits.push(it.category_name);
  if (it.project) bits.push(it.project);
  if (it.group_diff && it.group_diff !== '基准') bits.push(it.group_diff);
  else if (it.rxn_type) bits.push(it.rxn_type);
  if (it.yield_pct != null) bits.push(`${it.yield_pct}%`);
  if (it.reagent_count) bits.push(`${it.reagent_count} 投料`);
  return bits.join(' · ');
}

/** 给这一摞起名 / 改名（跟中栏列表、条件筛选页共用 `exp_groups.title`） */
async function renameGroup(card) {
  const gid = String(card.it.group_id || card.members.map((m) => m.group_id).find(Boolean) || '');
  if (!gid) {
    toast('这一组还没收成平行组', 'warn');
    return;
  }
  const next = await prompt({
    title: '设置组名（留空 = 显示各条记录的标题）',
    value: card.it.group_title || '',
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

async function dropCard(id, groupKey, at) {
  const src = cardOf(id);
  dragId.value = null;
  dropKey.value = '';
  gapAt.value = -1;
  if (!src) return;
  const g = groups.value.find((x) => x.key === groupKey);
  if (!g) return;

  const ids = src.card.members.map((m) => m.id);   // 一摞就整组按顺序挪，别把平行实验拆到两个分类
  const it = src.card.it;

  // 组内除自己这一摞之外的顺序里，这个落点原本是哪一张 → 插到它前面（没有就是最后）
  const rest = g.cards.filter((c) => !c.members.some((m) => ids.includes(m.id)));
  let pos = 0;
  for (let i = 0; i < at && i < g.cards.length; i += 1) {
    if (!g.cards[i].members.some((m) => ids.includes(m.id))) pos += 1;
  }
  const before = rest[pos]?.it.id ?? null;

  const target = g.id;
  const sameCat = (it.category_id ?? null) === target;
  const curIdx = g.cards.findIndex((c) => c.members.some((m) => ids.includes(m.id)));
  // 原地没动（本来就在这个分类里，落点还是它现在那一格）就不发请求
  if (sameCat && curIdx >= 0 && (at === curIdx || at === curIdx + 1)) return;

  // 撤销用：原来在哪一类、插在谁前面
  const originNext = (g.cards[curIdx + 1]?.it?.id) ?? null;
  const originCat = it.category_id ?? null;
  try {
    for (const one of ids) await api.moveExperiment(one, { category_id: target, before_id: before });
    pushUndo('移动记录', moveRecordsBack({ ids, categoryId: originCat, beforeId: originNext, reload: async () => { await loadList(); await loadBoot(); } }));
    await loadList();
    await loadBoot();
    const what = ids.length > 1 ? `${ids.length} 条平行实验` : `「${it.code}」`;
    toast(target ? `已把${what}移到「${g.name}」` : `已把${what}移到未分类`);
  } catch (e) {
    toast(e.message || '移动不了', 'err');
  }
}

/** 分类组头右键：就地改名 / 删除。分类管理就挂在这个分类自己身上，不往一级侧栏塞东西 */
function groupMenu(ev, g) {
  if (g.id == null) return; // 「未分类」是固定桶，没有动作
  openCtxMenu(
    ev,
    [
      { key: 'only', label: `筛选「${g.name}」`, icon: 'search' },
      { key: 'add', label: '在此分类新建实验', icon: 'plus' },
      CTX_SEP,
      { key: 'rename', label: '重命名分类', icon: 'edit' },
      { key: 'delete', label: '删除分类', icon: 'trash', danger: true },
    ],
    async (key) => {
      if (key === 'only') {
        store.filters.category = String(g.id);
        await loadList();
        return;
      }
      if (key === 'add') {
        create(g.id);
        return;
      }
      if (key === 'rename') {
        const name = await prompt({ title: '重命名分类', value: g.name, confirmText: '改名' });
        if (!name || name === g.name) return;
        try {
          await api.saveCategory(g.id, { name });
          await loadBoot();
          await loadList();
        } catch (e) {
          toast(e.message || '改不了', 'err');
        }
        return;
      }
      const ok2 = await confirm({
        title: `删除「${g.name}」这个分类？`,
        body: '分类里的记录会变成「未分类」，记录本身不会被删掉。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok2) return;
      try {
        await api.deleteCategory(g.id);
        if (String(store.filters.category) === String(g.id)) store.filters.category = '';
        await loadBoot();
        await loadList();
        toast('分类已删除');
      } catch (e) {
        toast(e.message || '删不掉', 'err');
      }
    }
  );
}
    </script>

<template>
  <div class="grid-page" :class="{ 'is-dragging': !!dragId }">

      <section
        v-for="g in groups"
        :key="g.key"
        class="grid-group"
        :class="{ 'is-drop': dropKey === g.key }"
        :data-drag-group="g.key"
        :data-drag-count="g.cards.length"
      >
        <div v-if="showHeads" class="grid-group-head" @contextmenu="groupMenu($event, g)">
          <span class="grid-group-name">{{ g.name }}</span>
          <span class="grid-group-n">{{ g.items.length }}</span>
          <span v-if="!store.project && g.project" class="grid-group-proj">{{ g.project }}</span>
          <!-- 每个分类的组头都能就地新建（在这个分类里，不是「未分类」）；
               0 条的分类直接写出「新建实验」，有内容的平时只露一颗小「＋」，鼠标进这一组才显形 -->
          <button
            class="grid-group-add"
            :class="{ 'is-quiet': g.items.length }"
            :title="`在「${g.name}」里新建实验`"
            @click="create(g.id)"
          >
            <Icon name="plus" :size="11" /><span v-if="!g.items.length">新建实验</span>
          </button>
        </div>

        <!-- 空分类：只留拖拽落点 -->
        <!-- 空分类：平时只占组头那一行；拖起来时这一行长成一个够大的落点，不然只有 20 多像素高，很难拖进去 -->
        <div
          v-if="showHeads && !g.items.length"
          class="grid-drop-line"
          :class="{ 'is-live': dropKey === g.key, 'is-armed': !!dragId }"
        >
          <template v-if="dragId">{{ dropKey === g.key ? `松手放到「${g.name}」` : `拖到这里放进「${g.name}」` }}</template>
        </div>

        <div v-else class="card-grid is-even">
          <button v-if="g.key === 'none' || !g.items.length" class="grid-new" @click="create(g.id)">
            <Icon name="plus" :size="16" />
            <span>{{ dragId && dropKey === g.key ? '松手就放到这里' : '新建实验' }}</span>
          </button>

          <template v-for="(card, ci) in g.cards" :key="card.key">
            <div v-if="dropKey === g.key && gapAt === ci" class="drop-gap" />
            <!-- 平行组：一摞纸（后面两层纸边），点开是面子那条 -->
            <div
              v-if="card.members.length > 1"
              class="grid-stack"
              :class="{
                'is-dragging': card.members.some((m) => m.id === dragId) }"
              :data-drop-onto="card.it.id"
              :data-onto-group="g.key"
              :data-onto-index="ci"
            >
              <button
                class="grid-card"
                :class="{ 'is-group-target': groupHover === card.it.id }"
                :aria-current="card.members.some((m) => m.id === activeId()) ? 'true' : 'false'"
                :data-drag-card="card.it.id"
                :data-drag-group="g.key"
                :data-drag-index="ci"
                @mousedown="onCardDown($event, card)"
                @click="openCard(card)"
                @contextmenu="experimentMenu($event, card.it, router, { groupSize: card.members.length, category: g.id == null ? null : { id: g.id, name: g.name }, onRenameGroup: () => renameGroup(card) })"
              >
                <div
                  class="grid-thumb"
                  :class="{ 'is-scheme': card.it.scheme_thumb }"
                  @mouseenter="peekEnter($event)"
                  @mouseleave="peekLeave()"
                >
                  <img v-if="thumbOf(card.it)" :src="thumbOf(card.it)" alt="" loading="lazy" draggable="false" @error="onThumbErr(card.it)" />
                  <Icon v-else name="flask" :size="20" class="i-empty" />
                  <span class="stack-badge is-corner" :title="card.members.map((m) => `${m.code} ${m.status}`).join(' / ')">
                    平行 ×{{ card.members.length }}
                  </span>
                </div>
                <div class="grid-body">
                  <div class="top">
                    <span class="exp-code">{{ card.it.code }}</span>
                    <span v-if="chainTag(card.it)" class="tag is-step">{{ chainTag(card.it) }}</span>
                    <span class="tag" :class="STATUS_TONE[card.it.status]" style="font-size: 9px; padding: 1px 6px">{{ card.it.status }}</span>
                    <span class="exp-date">{{ card.it.date }}</span>
                  </div>
                  <div v-if="card.it.group_title" class="exp-title is-group-name">{{ card.it.group_title }}</div>
                  <template v-else>
                  <div class="exp-title">{{ card.it.title || card.it.objective || '（未命名实验）' }}</div>
                  <div v-if="card.it.objective && card.it.objective !== card.it.title" class="exp-desc">{{ card.it.objective }}</div>
                  </template>
                  <div class="exp-meta" :title="metaTitle(card.it)">
                    <span v-if="card.it.category_name" class="cat-tag">{{ card.it.category_name }}</span>
                    <span v-if="card.it.project">{{ card.it.project }}</span>
                    <template v-if="card.it.group_diff && card.it.group_diff !== '基准'">
                    <span class="sep">·</span><span class="exp-diff">{{ card.it.group_diff }}</span>
                  </template>
                  <template v-else-if="card.it.rxn_type"><span v-if="card.it.project" class="sep">·</span><span>{{ card.it.rxn_type }}</span></template>
                    <template v-if="card.it.yield_pct != null"><span class="sep">·</span><span style="color: var(--ok)">{{ card.it.yield_pct }}%</span></template>
                    <template v-if="card.it.reagent_count"><span class="sep">·</span><span>{{ card.it.reagent_count }} 投料</span></template>
                  </div>
                </div>
              </button>
            </div>
            <button
              v-else
              class="grid-card"
              :class="{ 'is-dragging': dragId === card.it.id, 'is-group-target': groupHover === card.it.id }"
              :aria-current="card.it.id === activeId() ? 'true' : 'false'"
              :data-drag-card="card.it.id"
              :data-drag-group="g.key"
              :data-drag-index="ci"
              @mousedown="onCardDown($event, card)"
              @click="openCard(card)"
              @contextmenu="experimentMenu($event, card.it, router, { category: g.id == null ? null : { id: g.id, name: g.name } })"
            >
              <div
                  class="grid-thumb"
                  :class="{ 'is-scheme': card.it.scheme_thumb }"
                  @mouseenter="peekEnter($event)"
                  @mouseleave="peekLeave()"
                >
                <img v-if="thumbOf(card.it)" :src="thumbOf(card.it)" alt="" loading="lazy" draggable="false" @error="onThumbErr(card.it)" />
                <Icon v-else name="flask" :size="20" class="i-empty" />
                <!-- 平行组标记钉在缩略图角上：塞进下面那行会把编号/日期挤出去 -->
                <span v-if="card.it.group_size > 1" class="stack-badge is-corner" :class="{ 'is-below': card.it.kind }" :title="`属于一个平行组（共 ${card.it.group_size} 条，筛出来的只有这一条）`">平行 ×{{ card.it.group_size }}</span>
              </div>
              <div class="grid-body">
                <div class="top">
                  <span class="exp-code">{{ card.it.code }}</span>
                  <span v-if="chainTag(card.it)" class="tag is-step">{{ chainTag(card.it) }}</span>
                  <span class="tag" :class="STATUS_TONE[card.it.status]" style="font-size: 9px; padding: 1px 6px">{{ card.it.status }}</span>
                  <span class="exp-date">{{ card.it.date }}</span>
                </div>
                <div class="exp-title">{{ card.it.title || card.it.objective || '（未命名实验）' }}</div>
                  <div v-if="card.it.objective && card.it.objective !== card.it.title" class="exp-desc">{{ card.it.objective }}</div>
                <div class="exp-meta" :title="metaTitle(card.it)">
                  <span v-if="card.it.category_name" class="cat-tag">{{ card.it.category_name }}</span>
                  <span v-if="card.it.project">{{ card.it.project }}</span>
                  <template v-if="card.it.group_diff && card.it.group_diff !== '基准'">
                    <span class="sep">·</span><span class="exp-diff">{{ card.it.group_diff }}</span>
                  </template>
                  <template v-else-if="card.it.rxn_type"><span v-if="card.it.project" class="sep">·</span><span>{{ card.it.rxn_type }}</span></template>
                  <template v-if="card.it.yield_pct != null"><span class="sep">·</span><span style="color: var(--ok)">{{ card.it.yield_pct }}%</span></template>
                  <template v-if="card.it.reagent_count"><span class="sep">·</span><span>{{ card.it.reagent_count }} 投料</span></template>
                </div>
              </div>
            </button>
          </template>

          <div v-if="dropKey === g.key && gapAt === g.cards.length" class="drop-gap" />
        </div>
      </section>

    <div v-if="store.listTotal > store.items.length" class="grid-note">
      只显示了前 {{ store.items.length }} 条（共 {{ store.listTotal }} 条），用上面的搜索或筛选缩小范围。
    </div>
    <div v-else-if="!store.items.length" class="grid-note">
      {{ store.filters.q || store.filters.status || store.filters.category ? '无匹配记录。' : '暂无实验记录。点上方卡片新建一条。' }}
    </div>
  </div>

  <!-- 悬停浮出的大图：不进 `.editor` 的滚动容器，否则会被裁 -->
  <Teleport to="body">
    <div v-if="peek" class="scheme-peek" :style="peekStyle">
      <img :src="peek.src" alt="" draggable="false" />
      <div class="scheme-peek-foot">
        <span class="scheme-peek-code">{{ peek.code }}</span>
        <span class="scheme-peek-title">{{ peek.title }}</span>
      </div>
    </div>
  </Teleport>
</template>
