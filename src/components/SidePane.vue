<script setup>
/** 二级侧边栏的共用骨架：跟其他页同一套 `.listpane`（bone 底 / 分隔线 / 自己滚）。 */
defineProps({ title: { type: String, default: '' } });
</script>

<template>
  <aside class="listpane side-pane" :aria-label="title || undefined">
    <div v-if="title || $slots.head || $slots.actions" class="listpane-head side-pane-head">
      <div v-if="title || $slots.actions" class="side-pane-head-row">
        <h2 v-if="title" class="side-pane-title">{{ title }}</h2>
        <div v-if="$slots.actions" class="side-pane-actions"><slot name="actions" /></div>
      </div>
      <slot name="head" />
    </div>
    <div class="listpane-body side-pane-body"><slot /></div>
  </aside>
</template>
