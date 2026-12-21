<script setup>
/** 全局按钮基件：只用已有的 `.btn` 设计 token，别在页面里再写一套手搓按钮。 */
defineProps({
  variant: { type: String, default: '' },   // '' | primary | ghost | danger | danger-solid
  size: { type: String, default: 'sm' },    // sm | md
  active: { type: Boolean, default: false },
});
</script>

<template>
  <button
    type="button"
    class="btn"
    :class="[
      size === 'sm' ? 'btn-sm' : '',
      variant === 'primary' ? 'btn-primary' : variant === 'ghost' ? 'btn-ghost' : variant === 'danger' ? 'btn-danger' : variant === 'danger-solid' ? 'btn-danger-solid' : '',
      { 'is-on': active },
    ]"
    :aria-pressed="active ? 'true' : undefined"
  >
    <slot />
  </button>
</template>
