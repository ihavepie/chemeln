<script setup>
import { ref, watch } from 'vue';
import AppModal from './AppModal.vue';

/**
 * 「从本机路径导入」弹窗：记录页附件和化合物档案共用。
 * 只负责收一段路径；真正调用哪个接口由父组件在 `confirm(path)` 里处理。
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  placeholder: { type: String, default: '/Users/you/NMR/…/10' },
  confirmText: { type: String, default: '导入' },
});
const emit = defineEmits(['close', 'confirm']);

const path = ref('');
watch(() => props.open, (v) => { if (v) path.value = ''; });

function submit() {
  emit('confirm', path.value.trim());
}
</script>

<template>
  <AppModal
    v-if="open"
    :model-value="open"
    title="从路径导入"
    :confirm-text="confirmText"
    @close="emit('close')"
    @confirm="submit"
  >
    <slot>请输入本机绝对路径（文件或文件夹）。Bruker 原始数据通常为 <span class="mono">…/实验名/10</span> 形式的目录。</slot>
    <input
      v-model="path"
      class="input"
      :placeholder="placeholder"
      style="font-family: var(--mono); font-size: 12px; margin-top: 10px"
    />
  </AppModal>
</template>
