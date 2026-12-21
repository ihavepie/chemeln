<script setup>
defineProps({
  label: { type: String, default: '' },
  count: { type: [Number, String], default: '' },
  active: { type: Boolean, default: false },
  editable: { type: Boolean, default: false },
});
defineEmits(['select', 'edit']);
</script>

<template>
  <div class="side-pane-row">
    <button
      type="button"
      class="side-pane-item"
      :class="{ 'is-on': active }"
      :aria-current="active ? 'page' : undefined"
      @click="$emit('select')"
    >
      <span class="side-pane-label">{{ label }}</span>
      <span class="side-pane-count">{{ count }}</span>
    </button>
    <button v-if="editable" type="button" class="side-pane-edit" title="编辑分类规则" @click.stop="$emit('edit')">⋯</button>
  </div>
</template>
