import { computed, ref } from 'vue';
import { uiGet, uiSetIfChanged } from './uiprefs.js';

/**
 * 表格视图的排序（实验表 / 化合物表共用）：
 * 点列头切换升降，方向记进 uiprefs 的 `tableSort`（按表名分开存）；空值永远沉底。
 *
 * @param {{ value: any[] }} rows 当前表格的行（跟着中栏筛选变）
 * @param {{ table: string, keys: string[], defaultKey: string, defaultDir?: 'asc'|'desc',
 *           descKeys?: string[], numeric?: boolean, valueOf: (row: any, key: string) => any }} opts
 */
export function useTableSort(rows, opts) {
  const { table, keys, defaultKey, defaultDir = 'asc', descKeys = [], numeric = false, valueOf } = opts;
  const allowed = new Set(keys);
  const saved = (uiGet('tableSort', {}) || {})[table] || {};
  const sortKey = ref(allowed.has(saved.key) ? saved.key : defaultKey);
  const sortDir = ref(saved.dir === 'asc' || saved.dir === 'desc' ? saved.dir : defaultDir);

  function persist() {
    const cur = uiGet('tableSort', {}) || {};
    uiSetIfChanged('tableSort', { ...cur, [table]: { key: sortKey.value, dir: sortDir.value } });
  }

  function setSort(key) {
    if (sortKey.value === key) {
      sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
    } else {
      sortKey.value = key;
      sortDir.value = descKeys.includes(key) ? 'desc' : 'asc';
    }
    persist();
  }

  const sorted = computed(() => {
    const key = sortKey.value;
    const dir = sortDir.value === 'asc' ? 1 : -1;
    return [...rows.value].sort((a, b) => {
      const x = valueOf(a, key);
      const y = valueOf(b, key);
      // 空值永远沉底，不管升序降序
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
      return String(x).localeCompare(String(y), 'zh', numeric ? { numeric: true } : undefined) * dir;
    });
  });

  return { sortKey, sortDir, setSort, sorted };
}
