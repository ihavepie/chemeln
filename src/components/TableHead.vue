<script setup>
/**
 * 实验室两张表格（实验 / 化合物）共用的表头：
 * 全选勾、可排序列头、右边界拖宽的抓手。表格正文由各自页面写，因为两列内容完全不同。
 */
defineProps({
  cols: { type: Array, required: true },
  sortKey: { type: String, default: '' },
  sortDir: { type: String, default: 'asc' },
  allPicked: { type: Boolean, default: false },
  colStyle: { type: Function, required: true },
});
defineEmits(['sort', 'resize', 'toggle-all']);
</script>

<template>
  <thead>
    <tr>
      <th class="c-pick">
        <button type="button" class="pick-all" :aria-pressed="allPicked ? 'true' : 'false'" @click="$emit('toggle-all')">
          {{ allPicked ? '✓' : '' }}
        </button>
      </th>
      <th
        v-for="c in cols"
        :key="c.key"
        :data-col="c.key"
        :class="[`c-${c.key}`, c.align === 'right' ? 'is-right' : '', c.nosort ? '' : 'is-sortable']"
        @click="c.nosort ? null : $emit('sort', c.key)"
      >
        {{ c.label }}
        <span v-if="!c.nosort && sortKey === c.key" class="sort-mark">{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
        <span
          class="col-grip"
          :title="'拖动改「' + c.label + '」的列宽'"
          @mousedown="$emit('resize', $event, c.key)"
          @click.stop
        />
      </th>
    </tr>
  </thead>
</template>
