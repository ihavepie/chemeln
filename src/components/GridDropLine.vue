<script setup>
/** 卡片墙里空分类的拖拽落点行（平时只占一行，拖起来才成长成落点）。 */
defineProps({
  name: { type: String, default: '' },
  active: { type: Boolean, default: false },
  armed: { type: Boolean, default: false },
});
</script>

<template>
  <div class="grid-drop-line" :class="{ 'is-live': active, 'is-armed': armed }">
    <template v-if="armed">{{ active ? `松手放到「${name}」` : `拖到这里放进「${name}」` }}</template>
  </div>
</template>
