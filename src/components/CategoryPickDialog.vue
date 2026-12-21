<script setup>
import AppModal from './AppModal.vue';

/**
 * 「这个文件归哪一类」的挑选项弹窗：记录页附件（AttachmentsBlock）和化合物档案（CompoundDetail）共用。
 * 选项和当前值由调用方给，选中就 emit `pick`；不让弹窗自己碰接口 / 业务状态。
 */
defineProps({
  title: { type: String, default: '' },
  value: { type: String, default: '' },
  options: { type: Array, default: () => [] },   // [{ key, label }]
  closeText: { type: String, default: '取消' },
});
defineEmits(['close', 'pick']);
</script>

<template>
  <AppModal :model-value="true" :title="title" :show-confirm="false" :cancel-text="closeText" @close="$emit('close')">
    <div class="cat-picker">
      <button
        v-for="o in options"
        :key="o.key"
        type="button"
        class="cat-opt"
        :aria-selected="o.key === value ? 'true' : 'false'"
        @click="$emit('pick', o.key)"
      >
        {{ o.label }}
      </button>
    </div>
  </AppModal>
</template>
