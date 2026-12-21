<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import Icon from './Icon.vue';
import AppButton from './AppButton.vue';
import TableHead from './TableHead.vue';
import { store } from '../store.js';
import { round } from '../lib/reagent.js';
import { downloadBlob } from '../lib/print.js';
import { toast } from '../lib/feedback.js';
import { useColResize } from '../lib/colresize.js';
import { uiGet, uiSetIfChanged } from '../lib/uiprefs.js';
import { compoundSourceLabel } from '../lib/ui.js';
import { csvCell, dateStamp, mdCell, toCsvText } from '../lib/csv.js';
import { useRowPick } from '../lib/rowpick.js';
import { compoundMenu } from '../lib/rowmenu.js';

/**
 * 化合物库的表格视图（卡片墙的另一种看法）：一行 = 一个化合物。
 * 数据就是 store.compounds——中栏列表搜什么、筛什么，这张表跟着变。
 */
const router = useRouter();

const rows = computed(() => store.compounds);
const COLS = [
  { key: 'structure', label: '结构', nosort: true },
  { key: 'code', label: '编号' },
  { key: 'name', label: '名称' },
  { key: 'source', label: '来源' },
  { key: 'formula', label: '分子式' },
  { key: 'mw', label: 'MW', align: 'right' },
  { key: 'tlc_rf', label: 'Rf', align: 'right' },
  { key: 'category_name', label: '分类' },
  { key: 'used_count', label: '引用', align: 'right' },
];

/* 表头拖拽改列宽：弹性列是「名称」那列；宽度按表存浏览器 */
const COLDEFS = [
  { key: 'pick', w: 30 },
  { key: 'structure', w: 76 },
  { key: 'code', w: 80 },
  { key: 'name', w: 300 },
  { key: 'source', w: 78 },
  { key: 'formula', w: 96 },
  { key: 'mw', w: 72 },
  { key: 'tlc_rf', w: 52 },
  { key: 'category_name', w: 90 },
  { key: 'used_count', w: 54 },
];
const { tableEl, start: startResize, colStyle } = useColResize(
  'cmp',
  Object.fromEntries(COLDEFS.map((c) => [c.key, c.w]))
);

/* 排序记进 uiprefs（跟实验表共用 key：`tableSort` = {exp:{key,dir}, cmp:{key,dir}}） */
const TABLE_KEYS = new Set(COLDEFS.map((c) => c.key));
const savedSort = (uiGet('tableSort', {}) || {}).cmp || {};
const sortKey = ref(TABLE_KEYS.has(savedSort.key) ? savedSort.key : 'code');
const sortDir = ref(savedSort.dir === 'desc' ? 'desc' : 'asc');
function persistSort() {
  const cur = uiGet('tableSort', {}) || {};
  uiSetIfChanged('tableSort', { ...cur, cmp: { key: sortKey.value, dir: sortDir.value } });
}

const sorted = computed(() => {
  const key = sortKey.value;
  const dir = sortDir.value === 'asc' ? 1 : -1;
  const val = (c) => {
    if (key === 'mw') return c.mw === null || c.mw === undefined ? null : Number(c.mw);
    if (key === 'tlc_rf') return c.tlc_rf === null || c.tlc_rf === undefined || c.tlc_rf === '' ? null : Number(c.tlc_rf);
    if (key === 'used_count') return Number(c.used_count) || 0;
    return c[key] ?? '';
  };
  return [...rows.value].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    // 空值永远沉底；编号/分子式这类字母数字混排按自然顺序
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
    return String(x).localeCompare(String(y), 'zh', { numeric: true }) * dir;
  });
});

function setSort(key) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortDir.value = key === 'mw' || key === 'used_count' ? 'desc' : 'asc';
  }
  persistSort();
}

const { picked, pickedCount, allPicked, toggleAll, toggle, exportRows } = useRowPick(sorted);

const open = (id) => router.push(`/c/${id}`);

/** 整行的右键：跟化合物卡片同一套档案菜单 */
function rowMenu(ev, c) {
  compoundMenu(ev, c, router);
}
const thumbUrl = (c) => (c.structure_id ? `/api/compound-files/${c.structure_id}` : '');
const mwText = (c) => (c.mw ? round(c.mw, 2) : '—');

/* ------------------------------------------------------------ 导出 */

function exportCsv() {
  const list = exportRows.value;
  if (!list.length) return toast('没有可以导出的行', 'err');
  const origin = window.location.origin;
  const head = ['编号', '名称', '来源', '分子式', 'MW', 'Rf', '分类', '引用次数', '结构图URL', '记录链接'];
  const body = list.map((c) =>
    [
      c.code,
      c.name,
      compoundSourceLabel(c),
      c.formula,
      c.mw ?? '',
      c.tlc_rf ?? '',
      c.category_name,
      c.used_count ?? 0,
      c.structure_id ? `${origin}/api/compound-files/${c.structure_id}` : '',
      `${origin}/#/c/${c.id}`,
    ]
      .map(csvCell)
      .join(',')
  );
  const csv = toCsvText(head, body);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `化合物库-${store.project || '全部'}-${dateStamp()}.csv`);
  toast(`导出了 ${list.length} 个`);
}

function exportMd() {
  const list = exportRows.value;
  if (!list.length) return toast('没有可以导出的行', 'err');
  const body = list.map((c) => {
    const cells = [c.code || '', c.name || '', compoundSourceLabel(c), c.formula || '', mwText(c) === '—' ? '' : mwText(c), c.tlc_rf || '']
      .map(mdCell);
    return `| ${cells.join(' | ')} |`;
  });
  const md = ['| 编号 | 名称 | 来源 | 分子式 | MW | Rf |', '|---|---|---|---|---:|---:|', ...body].join('\n');
  const title = `## 化合物库${store.project ? `（${store.project}）` : ''}\n\n`;
  downloadBlob(new Blob([`${title}${md}\n`], { type: 'text/markdown;charset=utf-8' }), `化合物库-${store.project || '全部'}-${dateStamp()}.md`);
  toast(`导出了 ${list.length} 个`);
}
</script>

<template>
  <div class="table-page">
  <div v-if="!rows.length" class="scope-empty">
    {{
      store.compoundFilters.q || store.compoundFilters.kind || store.compoundFilters.category
        ? '无匹配化合物。'
        : '暂无化合物。点右上角「新建化合物」，或在实验页把产物存入化合物库。'
    }}
  </div>
  <div v-else class="scope-wrap">
    <table ref="tableEl" class="scope-table cmp-table">
      <colgroup>
        <col v-for="c in COLDEFS" :key="c.key" :style="colStyle(c.key)" />
      </colgroup>
      <TableHead
        :cols="COLS"
        :sort-key="sortKey"
        :sort-dir="sortDir"
        :all-picked="allPicked"
        :col-style="colStyle"
        @sort="setSort"
        @toggle-all="toggleAll"
        @resize="startResize"
      />
      <tbody>
        <tr v-for="c in sorted" :key="c.id" :class="{ 'is-picked': picked[c.id] }" @click="open(c.id)" @contextmenu="rowMenu($event, c)">
          <td class="c-pick" @click.stop>
            <button type="button" class="pick-one" :aria-pressed="picked[c.id] ? 'true' : 'false'" @click.stop="toggle(c.id)">
              {{ picked[c.id] ? '✓' : '' }}
            </button>
          </td>
          <td class="c-structure">
            <img v-if="thumbUrl(c)" :src="thumbUrl(c)" alt="" loading="lazy" />
            <span v-else class="no-struct">—</span>
          </td>
          <td class="c-code"><button type="button" class="linklike mono">{{ c.code || '—' }}</button></td>
          <td class="c-name">
            <div class="sub-line"><span class="sub-name">{{ c.name || '（未命名）' }}</span></div>
            <div v-if="c.standard_code" class="sub-title">标准实验 {{ c.standard_code }}</div>
          </td>
          <td class="c-kind">{{ compoundSourceLabel(c) || '—' }}</td>
          <td class="c-formula mono">{{ c.formula || '—' }}</td>
          <td class="c-mw is-right mono">{{ mwText(c) }}</td>
          <td class="c-tlc_rf is-right mono">{{ c.tlc_rf || '—' }}</td>
          <td class="c-category_name">{{ c.category_name || '未分类' }}</td>
          <td class="c-used_count is-right mono">{{ c.used_count || 0 }}</td>
        </tr>
      </tbody>
    </table>

    <div class="scope-foot">
      <span v-if="store.compoundTotal > rows.length">
        显示 {{ rows.length }} / 共 {{ store.compoundTotal }} 个
      </span>
      <span v-else>{{ rows.length }} 个</span>
      <span v-if="pickedCount">· 已勾选 {{ pickedCount }} 个</span>
      <span class="spacer" />
      <AppButton variant="ghost" :disabled="!sorted.length" @click="exportMd">
        <Icon name="download" :size="12" /> 导出表格
      </AppButton>
      <AppButton variant="ghost" :disabled="!sorted.length" @click="exportCsv">
        <Icon name="download" :size="12" /> 导出 CSV
      </AppButton>
    </div>
  </div>
  </div>
</template>
