import { computed, reactive } from 'vue';

/**
 * 表格视图的勾选状态（ExpTable / CmpTable 共用）。
 * `ordered` 是当前排序后、导出要照着的顺序；勾了行就只导出勾中的那些。
 */
export function useRowPick(ordered) {
  const picked = reactive({});
  const pickedRows = computed(() => ordered.value.filter((x) => picked[x.id]));
  const pickedCount = computed(() => pickedRows.value.length);
  const allPicked = computed(() => ordered.value.length > 0 && ordered.value.every((x) => picked[x.id]));

  function toggleAll() {
    const on = !allPicked.value;
    for (const r of ordered.value) {
      if (on) picked[r.id] = true;
      else delete picked[r.id];
    }
  }

  function toggle(id) {
    if (picked[id]) delete picked[id];
    else picked[id] = true;
  }

  const exportRows = computed(() => (pickedCount.value ? pickedRows.value : ordered.value));

  return { picked, pickedRows, pickedCount, allPicked, toggleAll, toggle, exportRows };
}
