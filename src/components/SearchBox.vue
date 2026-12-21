<script setup>
import Icon from './Icon.vue';

/** 搜索框基件：图标 + 原生 search input；输入框的按键事件会冒泡到根上，照常挂在组件上即可。 */
defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  iconSize: { type: Number, default: 13 },
  inputType: { type: String, default: 'search' },
  spellcheck: { type: Boolean, default: undefined },
});
defineEmits(['update:modelValue']);
</script>

<template>
  <div class="searchbox">
    <Icon name="search" :size="iconSize" />
    <input
      :value="modelValue"
      :type="inputType"
      :placeholder="placeholder"
      :spellcheck="spellcheck"
      autocomplete="off"
      @input="$emit('update:modelValue', $event.target.value)"
    />
  </div>
</template>
