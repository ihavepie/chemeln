<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from './Icon.vue';
import CatPick from './CatPick.vue';
import { loadBoot, loadCompounds, setProject, store, recordCategories, addCategory, createCompound } from '../store.js';
import { api } from '../api.js';
import { createPointerSort } from '../lib/pointdrag.js';
import { withFlip } from '../lib/flip.js';
import { prompt, toast } from '../lib/feedback.js';
import { compoundMenu } from '../lib/rowmenu.js';
import { round } from '../lib/reagent.js';
import { compoundSourceLabel } from '../lib/ui.js';

const route = useRoute();
const router = useRouter();
const q = ref(store.compoundFilters.q);
let timer = null;

onMounted(() => {
  if (!store.compounds.length) void loadCompounds();
});

watch(q, (v) => {
  store.compoundFilters.q = v;
  clearTimeout(timer);
  timer = setTimeout(() => void loadCompounds(), 220);
});

/** 下拉里的一个值：分类 id / 'none' / 'kind:底物' —— 两者互斥，选一个清另一个 */
const filterValue = computed(
  () => store.compoundFilters.category || (store.compoundFilters.kind ? `kind:${store.compoundFilters.kind}` : '')
);

/* ---- 按分类分段：不筛分类时每一段一个组头（跟实验记录的中栏、化合物卡片墙一致）---- */
const grouping = computed(() => !store.compoundFilters.category && !store.compoundFilters.kind);
const sections = computed(() => {
  const all = store.compounds;
  if (!grouping.value) return [{ key: 'list', name: '', catId: undefined, list: all }];
  const byCat = new Map();
  for (const c of all) {
    const k = c.category_id == null || c.category_id === '' ? 'none' : String(c.category_id);
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k).push(c);
  }
  const out = [];
  for (const cat of recordCategories('compound')) {
    const k = String(cat.id);
    out.push({ key: `cat:${k}`, name: cat.name, catId: Number(cat.id), list: byCat.get(k) || [] });
    byCat.delete(k);
  }
  // 分类表里没有、卡片上却挂着名字的（挂在已删分类上）也得有落处，别让它们消失
  for (const [k, list] of [...byCat]) {
    if (k === 'none' || !list.length) continue;
    out.push({ key: `cat:${k}`, name: list[0].category_name || '其他分类', catId: Number(k), list });
    byCat.delete(k);
  }
  out.push({ key: 'cat:none', name: '未分类', catId: null, list: byCat.get('none') || [] });
  return out;
});

/* ---- 中栏列表拖动排序 ----
   用自己实现的 pointer 拖拽（`lib/pointdrag.js`）：卡片是 button，Safari 里原生拖放起不来。 */
const dragId = ref(null);
const drop = ref(null);       // { key: 段, at: 插到这一段第几张前面 }
const dragH = ref(74);        // 占位格高度 = 被拖那张卡的真实高度

/** 拖它自己那一格、或者紧后头那一格，都不用再画落点格（原地没动） */
function showSlot(sec, at) {
  const d = drop.value;
  if (!d || d.key !== sec.key || d.at !== at) return false;
  const i = sec.list.findIndex((c) => c.id === dragId.value);
  return !(i >= 0 && (at === i || at === i + 1));
}

const sorter = createPointerSort({
  name: 'cmp-list',
  onStart: (id) => {
    dragId.value = id;
    const el = document.querySelector(`[data-drag-card="${id}"]`);
    if (el) dragH.value = Math.round(el.getBoundingClientRect().height);
  },
  // 每一段（一个分类）自己是一个落区：gap = 插到这一段的第几张前面
  onTarget: (id, groupKey, gap) => {
    const sec = sections.value.find((s) => s.key === groupKey);
    if (!sec) return;
    const at = Math.min(gap, sec.list.length);
    if (drop.value && drop.value.key === sec.key && drop.value.at === at) return;
    // 占位格一插进去，下面的卡片就要下移：用 FLIP 滑过去，别瞬移
    withFlip([...document.querySelectorAll('.listpane .exp-card')], () => {
      drop.value = { key: sec.key, at };
    });
  },
  onDrop: (id, groupKey, gap) => dropList(id, groupKey, gap),
  onCancel: () => { dragId.value = null; drop.value = null; },
});

function onCardDown(ev, c) {
  sorter.down(ev, c.id);
}

/** 拖完那一下的 click 不要跳页面 */
function openCard(c) {
  if (sorter.clickIsDrag()) return;
  router.push(`/c/${c.id}`);
}

/** 丢进某一段：同一段里 = 排序；丢进另一个分类段 = 换分类（跟卡片视图一样） */
async function dropList(id, groupKey, gap) {
  dragId.value = null;
  drop.value = null;
  const sec = sections.value.find((s) => s.key === groupKey);
  const c = store.compounds.find((x) => x.id === id);
  if (!sec || !c) return;

  const at = Math.min(gap, sec.list.length);
  const rest = sec.list.filter((x) => x.id !== id);
  let pos = 0;
  for (let i = 0; i < at && i < sec.list.length; i += 1) if (sec.list[i].id !== id) pos += 1;
  const before = rest[pos] || null;

  const curCat = c.category_id ?? null;
  // 平铺时（正在按分类 / 来源筛）sec.catId 是 undefined，按「不换分类」处理
  const nextCat = sec.catId === undefined ? curCat : sec.catId;
  const changing = (curCat ?? null) !== (nextCat ?? null);

  const curIdx = sec.list.findIndex((x) => x.id === id);
  if (!changing && (sec.list[curIdx + 1] || null) === before) return;   // 原地没动

  // 撤销用：原来在哪一类、插在谁前面
  const originNext = (sec.list[curIdx + 1] || null)?.id ?? null;
  try {
    await api.moveCompound(id, { category_id: nextCat, before_id: before ? before.id : null });
    pushUndo('移动化合物', moveCompoundsBack({ id, categoryId: curCat ?? null, beforeId: originNext, reload: async () => { await loadCompounds(); await loadBoot(); } }));
    await loadCompounds();
    await loadBoot();
  } catch (e) {
    toast(e.message || '移动不了', 'err');
  }
}

/** 在这一段里新建一个化合物（新建完直接打开） */
async function createIn(sec) {
  const cmp = await createCompound(sec.catId === undefined ? null : sec.catId);
  if (cmp && cmp.id) router.push(`/c/${cmp.id}`);
}

async function setFilter(v) {
  if (v.startsWith('kind:')) {
    store.compoundFilters.kind = v.slice(5);
    store.compoundFilters.category = '';
  } else {
    store.compoundFilters.kind = '';
    store.compoundFilters.category = v;
  }
  await loadCompounds();
}

async function newCategory() {
  const name = await prompt({ title: '新建分类', placeholder: '比如：手性配体库、中间体', confirmText: '建' });
  if (!name) return;
  try {
    await addCategory(name, 'compound');
    toast(`建好了「${name}」，在化合物页的「分类」里选它`);
  } catch (e) {
    toast(e.message || '建不了这个分类', 'err');
  }
}

const catName = (c) => c.category_name || '';

/** 没归课题的化合物属于「共用课题」，只在「全部课题」里看得到，这里给个入口 */
const unassigned = () => store.boot?.sharedCounts?.cmp || 0;
const goAllProjects = () => setProject('');

const activeId = () => (route.name === 'compound' ? Number(route.params.id) : null);
</script>

<template>
  <div class="listpane">
    <div class="listpane-head">
      <!-- 分类/类型筛选和搜索并排一行，省掉单独那一行（新建分类在菜单最下面） -->
      <div class="searchrow">
        <div class="searchbox">
          <Icon name="search" :size="13" />
          <input v-model="q" type="search" placeholder="搜编号、名称、CAS、分子式、核磁…" autocomplete="off" />
        </div>
        <CatPick
          :value="filterValue"
          :categories="recordCategories('compound')"
          count-key="cmp_count"
          @change="setFilter"
          @create="newCategory"
        />
      </div>
      <div v-if="store.project && unassigned()" class="hint unassigned-note">
        另有 {{ unassigned() }} 个在「共用课题」，<span class="linkish" @click="goAllProjects">切到全部课题</span>能看到
      </div>
    </div>

    <div class="listpane-body">
      <!-- 不筛分类时按分类分段：每段自己就是一个拖放落区（拖进去 = 换分类） -->
      <section
        v-for="sec in sections"
        :key="sec.key"
        class="list-cat"
        :data-drag-group="sec.key"
        :data-drag-count="sec.list.length"
      >
        <div v-if="grouping" class="list-cat-row">
          <span class="list-cat-head">
            <span class="list-cat-name">{{ sec.name }}</span>
            <span class="list-cat-count">{{ sec.list.length }}</span>
          </span>
          <button
            type="button"
            class="list-cat-add"
            :title="`在「${sec.name}」里新建化合物`"
            @click.stop="createIn(sec)"
          >
            <Icon name="plus" :size="11" />
          </button>
        </div>
        <template v-for="(c, i) in sec.list" :key="c.id">
          <div v-if="showSlot(sec, i)" class="list-drop-slot" :style="{ height: `${dragH}px` }" />
          <button
            class="exp-card cmp-card"
            :class="{ 'is-dragging': dragId === c.id }"
            :aria-current="c.id === activeId() ? 'true' : 'false'"
            :style="{ '--i': Math.min(i, 12) }"
            :data-drag-card="c.id"
            :data-drag-group="sec.key"
            :data-drag-index="i"
            @mousedown="onCardDown($event, c)"
            @click="openCard(c)"
            @contextmenu="compoundMenu($event, c, router)"
          >
            <div class="top">
              <span class="exp-code">{{ c.code || '—' }}</span>
              <span v-if="compoundSourceLabel(c)" class="tag plain" style="font-size: 9px; padding: 1px 6px">{{ compoundSourceLabel(c) }}</span>
              <span class="exp-date">{{ c.file_count ? `${c.file_count} 文件` : '' }}</span>
            </div>
            <div class="exp-title">{{ c.name || '（未命名）' }}</div>
            <div class="exp-meta">
              <!-- 已经按分类分段了就不再重复贴分类标签 -->
              <span v-if="!grouping && catName(c)" class="cat-tag">{{ catName(c) }}</span>
              <span v-if="c.formula" class="mono">{{ c.formula }}</span>
              <template v-if="c.mw"><span class="sep">·</span><span>MW {{ round(c.mw, 2) }}</span></template>
              <template v-if="c.tlc_rf"><span class="sep">·</span><span>Rf {{ c.tlc_rf }}</span></template>
              <template v-if="c.used_count"><span class="sep">·</span><span>{{ c.used_count }} 处引用</span></template>
            </div>
          </button>
        </template>
        <div v-if="showSlot(sec, sec.list.length)" class="list-drop-slot" :style="{ height: `${dragH}px` }" />
      </section>

      <div v-if="!store.compounds.length" class="empty-note">
        <template v-if="store.compoundFilters.q">无匹配化合物</template>
        <template v-else>暂无化合物。<br />点右上角「新建化合物」，或在实验中将产物存入化合物库。</template>
      </div>
    </div>
  </div>
</template>
