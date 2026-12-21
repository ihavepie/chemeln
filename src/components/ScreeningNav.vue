<script setup>
import { nextTick, onMounted, ref, watch } from 'vue';
import AppButton from './AppButton.vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from './Icon.vue';
import ExpPick from './ExpPick.vue';
import { api } from '../api.js';
import { store } from '../store.js';
import { entriesFromPicked } from '../lib/screenEntries.js';
import { DEFAULT_FIELDS, screeningSections } from '../lib/sctfields.js';
import { confirm, toast } from '../lib/feedback.js';
import { openScreeningMenu, screeningRowLabel } from '../lib/sctmenu.js';
import { entryLetter } from '../lib/entryname.js';

/**
 * 「条件筛选」页左边那栏：**我的筛选表**列表 + 新建筛选表。
 * 右边内容区就是当前选中的那张筛选表（ScreeningView）。
 * 从 /screenings 进来会先落在最新一张表（ScreeningsView 负责跳）；一张都没有就在这儿点「＋ 新建筛选表」。
 */
const props = defineProps({ activeId: { type: [Number, String], default: 0 } });
const emit = defineEmits(['changed', 'merge-request', 'footnotes']);
const route = useRoute();
const router = useRouter();
const items = ref([]);
const loading = ref(true);
const pickOpen = ref(false);
const editingId = ref(null);
const editDraft = ref('');
const editOriginal = ref('');

async function load() {
  loading.value = true;
  try {
    const list = await api.screenings(store.project);
    items.value = Array.isArray(list) ? list : list?.items || [];
  } catch {
    items.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => store.project, load);
watch(() => route.fullPath, load); // 切表 / 改名后回来，列表跟着刷新

async function createTable(picked) {
  pickOpen.value = false;
  try {
    const sc = await api.createScreening({
      title: '未命名条件筛选',
      entries: await entriesFromPicked(picked),
      vars: DEFAULT_FIELDS,
      project: store.project,
    });
    await load();
    router.push(`/s/${sc.id}`);
  } catch (e) {
    toast(e.message || '新建失败', 'err');
  }
}

/** 侧栏就地改名：右键「修改表名」→ 标题变 input，Enter / blur 提交，Esc 取消 */
function beginRename(t) {
  editingId.value = String(t.id);
  editDraft.value = t.title || '';
  editOriginal.value = editDraft.value;
  nextTick(() => {
    const el = document.querySelector('.sct-nav-edit');
    el?.focus();
    el?.select?.();
  });
}
function cancelRename() {
  editingId.value = null;
}
async function commitRename(t) {
  if (editingId.value !== String(t.id)) return;
  const title = editDraft.value.trim();
  editingId.value = null;
  if (!title || title === editOriginal.value) return;
  try {
    await api.saveScreening(t.id, { title });
    await afterMenuChange(t.id, 'update');
  } catch (e) {
    toast(e.message || '表名保存失败', 'err');
  }
}

async function afterMenuChange(id, action) {
  await load();
  emit('changed', { id: Number(id), action });
}

/** 左侧筛选表的右键：当前这张的菜单（设置 / 取消基准、改表名、删表） */
async function onItemMenu(ev, t) {
  ev.preventDefault();
  ev.stopPropagation();
  let d;
  try {
    d = await api.screening(t.id);
  } catch (e) {
    toast(e.message || '筛选表不存在', 'err');
    return;
  }
  const sc = d.screening;
  const rows = d.rows || [];
  const secs = screeningSections(sc, rows);
  const hasGroups = secs.length > 1;
  const gs = Array.isArray(sc.groups) ? sc.groups : [];
  const flat = secs.flatMap((sec) => sec.rows);
  const rowLabel = (r) => {
    const base = screeningRowLabel(r, rows.indexOf(r));
    if (!hasGroups) return base;
    const si = secs.findIndex((sec) => sec.rows.includes(r));
    return `${(String(secs[si]?.title || '').trim() || entryLetter(si).toUpperCase())} · ${base}`;
  };
  const isActive = Number(props.activeId) === Number(t.id);
  openScreeningMenu(ev, {
    rows: flat,
    rowLabel,
    hasGroups,
    onFootnotes: isActive ? () => emit('footnotes') : undefined,
    onMerge: !isActive && Number(props.activeId) ? () => emit('merge-request', Number(t.id)) : undefined,
    baseNone: secs.length > 0 && secs.every((sec) => !sec.baseRow),
    onBase: async (r) => {
      if (!r) return;
      try {
        if (gs.length) {
          const g = gs.find((x) => String(x.id) === String(r.group));
          if (!g) return;
          g.base = { exp_id: r.exp_id, cond: r.cond ?? null };
          await api.saveScreening(t.id, { groups: gs });
        } else {
          await api.saveScreening(t.id, { base: { exp_id: r.exp_id, cond: r.cond ?? null } });
        }
        toast('已设置基准条件');
        await afterMenuChange(t.id, 'update');
      } catch (e) {
        toast(e.message || '基准保存失败', 'err');
      }
    },
    onNoBase: async () => {
      try {
        if (gs.length) {
          gs.forEach((g) => { g.base = { none: true }; });
          await api.saveScreening(t.id, { groups: gs });
        } else {
          await api.saveScreening(t.id, { base: { none: true } });
        }
        toast('已取消基准');
        await afterMenuChange(t.id, 'update');
      } catch (e) {
        toast(e.message || '基准保存失败', 'err');
      }
    },
    onUngroup: async () => {
      if (!gs.length) return;
      const ok = await confirm({
        title: '取消全部分组？',
        body: '所有行合回一张表，只保留第一组的基准。',
        confirmText: '取消分组',
      });
      if (!ok) return;
      try {
        await api.saveScreening(t.id, { groups: [], base: gs[0]?.base ?? null });
        await afterMenuChange(t.id, 'update');
      } catch (e) {
        toast(e.message || '取消不了分组', 'err');
      }
    },
    onRename: () => beginRename(t),
    onDelete: async () => {
      const ok = await confirm({
        title: `删掉「${t.title || '未命名条件筛选'}」？`,
        body: '只是这张表没了，记录本身不受影响。',
        confirmText: '删掉',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.deleteScreening(t.id);
        if (Number(props.activeId) === Number(t.id)) router.replace('/screenings');
        await afterMenuChange(t.id, 'deleted');
      } catch (e) {
        toast(e.message || '删除失败', 'err');
      }
    },
  });
}

defineExpose({ load });
</script>

<template>
  <aside class="listpane sct-nav">
    <div class="listpane-head sct-nav-head">
      <h1 class="sct-nav-title">条件筛选</h1>
      <AppButton title="挑几条实验做一张筛选表" @click="pickOpen = true" variant="primary">
        <Icon name="plus" :size="12" /> 新建筛选表
      </AppButton>
    </div>
    <div class="listpane-body sct-nav-body">
      <template v-if="items.length">
        <button
          v-for="t in items"
          :key="t.id"
          type="button"
          class="sct-nav-item"
          :class="{ 'is-active': Number(t.id) === Number(activeId) }"
          :aria-current="Number(t.id) === Number(activeId) ? 'true' : undefined"
          @click="router.push(`/s/${t.id}`)"
          @contextmenu="(ev) => onItemMenu(ev, t)"
        >
          <input
            v-if="editingId === String(t.id)"
            v-model="editDraft"
            :size="Math.max(4, [...editDraft].length + 1)"
            class="sct-nav-edit"
            aria-label="表名"
            @click.stop
            @mousedown.stop
            @keydown.enter.prevent.stop="commitRename(t)"
            @keydown.esc.prevent.stop="cancelRename"
            @blur="commitRename(t)"
          />
          <span v-else class="sct-nav-t">{{ t.title || '未命名条件筛选' }}</span>
          <span class="sct-nav-m">{{ t.entryCount }} 条 · {{ t.varCount }} 列</span>
        </button>
      </template>
      <p v-else-if="!loading" class="sct-nav-empty">还没有筛选表。<br />点上面「＋ 新建筛选表」，从记录里挑几条。</p>
    </div>

    <ExpPick
      :model-value="pickOpen"
      title="挑几条实验做一张筛选表"
      @close="pickOpen = false"
      @confirm="createTable"
    />
  </aside>
</template>
