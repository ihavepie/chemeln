<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import Icon from './Icon.vue';
import AppButton from './AppButton.vue';
import ExpListPane from './ExpListPane.vue';
import CmpListPane from './CmpListPane.vue';
import ExpGrid from './ExpGrid.vue';
import CmpGrid from './CmpGrid.vue';
import ExpTable from './ExpTable.vue';
import CmpTable from './CmpTable.vue';
import { viewOf, setView, createExperiment, createCompound } from '../store.js';
import { toast } from '../lib/feedback.js';
import { promptNewCategory } from '../lib/catmenu.js';

/**
 * 实验记录页 / 化合物库的公共壳：左中栏列表 + 右边工具行 + 卡片墙 / 表格。
 * 两边只有名词和「批量标签」那一颗按钮不同，所以差异走 `#tools` 插槽，别在两页各写一份。
 */
const props = defineProps({
  scope: { type: String, default: 'experiment' },   // experiment | compound
});

const router = useRouter();
const cmp = computed(() => props.scope === 'compound');
const kind = computed(() => (cmp.value ? 'cmp' : 'exp'));
const noun = computed(() => (cmp.value ? '化合物' : '实验'));
const table = computed(() => viewOf(kind.value) === 'table');

const listPane = computed(() => (cmp.value ? CmpListPane : ExpListPane));
const gridView = computed(() => (cmp.value ? CmpGrid : ExpGrid));
const tableView = computed(() => (cmp.value ? CmpTable : ExpTable));

const toggleView = () => setView(kind.value, table.value ? 'card' : 'table');
const newCategory = () => promptNewCategory(props.scope);

async function create() {
  try {
    const row = cmp.value ? await createCompound() : await createExperiment();
    router.push(cmp.value ? `/c/${row.id}` : `/e/${row.id}`);
  } catch (e) {
    toast(e.message || (cmp.value ? '建不了这个化合物' : '建不了这条记录'), 'err');
  }
}
</script>

<template>
  <div class="panes">
    <component :is="listPane" />
    <div class="editor">
      <div class="grid-tools">
        <AppButton :title="table ? '切成卡片墙' : '切成一行一条的表格'" @click="toggleView" variant="ghost">
          <Icon name="grid" :size="12" /> {{ table ? '卡片视图' : '表格视图' }}
        </AppButton>
        <slot name="tools" />
        <AppButton :title="`新建一个${noun}分类（卡片墙上多出一格）`" @click="newCategory" variant="ghost">
          <Icon name="plus" :size="12" /> 新建分类
        </AppButton>
        <AppButton :title="cmp ? '新建一个化合物' : '新建一条实验记录'" @click="create" variant="ghost">
          <Icon name="plus" :size="12" /> 新建{{ noun }}
        </AppButton>
      </div>
      <component :is="table ? tableView : gridView" />
    </div>
  </div>
  <slot name="after" />
</template>
