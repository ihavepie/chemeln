<script setup>
import { ElDialog } from 'element-plus';
import AppButton from './AppButton.vue';

const props = defineProps({
  /** 显示与否。想「关了但别销毁里面东西」（iframe 之类）时，自己拿一个 ref 控制它，
      组件常挂着、`v-model` 置 false —— Element Plus 关掉只是隐藏，内容还在 */
  modelValue: { type: Boolean, default: true },
  title: { type: String, default: '' },
  confirmText: { type: String, default: '确定' },
  cancelText: { type: String, default: '取消' },
  danger: { type: Boolean, default: false },
  showConfirm: { type: Boolean, default: true },
  /** 整个底部按钮区（取消 / 确定）要不要 */
  showFooter: { type: Boolean, default: true },
  width: { type: String, default: '480px' },
  /** 点遮罩是否关闭：选东西的弹窗建议关掉这个，免得手一抖就没了 */
  closeOnBackdrop: { type: Boolean, default: true },
});
const emit = defineEmits(['close', 'confirm']);
</script>

<template>
  <!-- 遮罩、焦点锁、Esc、滚动锁都交给 Element Plus；里面继续用 v1 的 .modal-* 排版 -->
  <el-dialog
    :model-value="modelValue"
    :show-close="false"
    :width="width"
    align-center
    append-to-body
    class="eln-dialog"
    transition=""
    :close-on-click-modal="closeOnBackdrop"
    @close="emit('close')"
  >
    <template #header>
      <div class="modal-title">{{ title }}</div>
    </template>

    <div class="modal-body"><slot /></div>

    <template v-if="showFooter || $slots.footer" #footer>
      <slot name="footer">
        <div class="modal-actions">
          <AppButton @click="emit('close')">{{ cancelText }}</AppButton>
          <AppButton
            v-if="showConfirm"
            :variant="danger ? 'danger-solid' : 'primary'"
            @click="emit('confirm')"
          >
            {{ confirmText }}
          </AppButton>
        </div>
      </slot>
    </template>
  </el-dialog>
</template>
