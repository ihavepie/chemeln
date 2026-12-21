<script setup>
import { ref } from 'vue';
import AppButton from '../components/AppButton.vue';
import Icon from '../components/Icon.vue';
import LabelBatchPanel from '../components/LabelBatchPanel.vue';
import LibraryShell from '../components/LibraryShell.vue';
import { store } from '../store.js';

/** 化合物库：跟实验记录页共用 LibraryShell，这里只补一颗「批量标签」和它的面板。 */
const batchOpen = ref(false);
</script>

<template>
  <LibraryShell scope="compound">
    <template #tools>
      <AppButton title="批量打印标签（当前列表里的化合物）" @click="batchOpen = true" variant="ghost">
        <Icon name="qr" :size="12" /> 批量标签
      </AppButton>
    </template>
    <template #after>
      <LabelBatchPanel
        v-if="batchOpen"
        :compounds="store.compounds"
        :owner="store.boot?.settings?.owner_name || ''"
        @close="batchOpen = false"
      />
    </template>
  </LibraryShell>
</template>
