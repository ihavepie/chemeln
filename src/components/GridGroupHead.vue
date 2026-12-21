<script setup>
import Icon from './Icon.vue';

/**
 * 卡片墙分类组头（实验墙 / 化合物墙共用）：分类名 + 条数 + 来源课题 + 就地新建。
 * 右键菜单由父组件挂在组件上（落在根 div），`@add` 交给父组件建在当前分类里。
 */
defineProps({
  name: { type: String, default: '' },
  count: { type: Number, default: 0 },
  project: { type: String, default: '' },
  /** 新建什么：实验 / 化合物 */
  noun: { type: String, default: '实验' },
});
defineEmits(['add']);
</script>

<template>
  <div class="grid-group-head">
    <span class="grid-group-name">{{ name }}</span>
    <span class="grid-group-n">{{ count }}</span>
    <span v-if="project" class="grid-group-proj">{{ project }}</span>
    <button
      type="button"
      class="grid-group-add"
      :class="{ 'is-quiet': count }"
      :title="`在「${name}」里新建${noun}`"
      @click.stop="$emit('add')"
    >
      <Icon name="plus" :size="11" /><span v-if="!count">新建{{ noun }}</span>
    </button>
  </div>
</template>
