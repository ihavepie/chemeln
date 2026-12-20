<script setup>
import { onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import ScreeningNav from '../components/ScreeningNav.vue';
import { api } from '../api.js';
import { store } from '../store.js';

/**
 * 「条件筛选」页：左栏是**我的筛选表**列表（ScreeningNav），右边内容区直接是选中的那张筛选表
 * （ScreeningView 的 /s/:id）。这个壳只负责：有表 → 自动落在最新那张；没表 → 留一句提示。
 * 以前这页把每张筛选表整张摊开 + 下面条件组一摞摞列出来 —— 用户：「左侧栏就直接是筛选表吧，
 * 内容区就直接放筛选表」→ 改成左右两栏。
 */
const router = useRouter();

async function jumpFirst() {
  try {
    const list = await api.screenings(store.project);
    const first = (Array.isArray(list) ? list : list?.items || [])[0];
    if (first) router.replace(`/s/${first.id}`);
  } catch {
    /* 读不到就留空壳，左栏自己会显示空 */
  }
}

onMounted(jumpFirst);
watch(() => store.project, jumpFirst);
</script>

<template>
  <div class="panes sct-panes">
    <ScreeningNav :active-id="0" />
    <div class="single">
      <div class="inner">
        <p class="empty-note" style="padding: 80px 0">左边选一张筛选表，或者点「＋ 新建筛选表」从记录里挑几条。</p>
      </div>
    </div>
  </div>
</template>
