<script setup>
/**
 * 排版板入口：**一张板**（每个课题一张）。
 *
 * 以前这里是「板列表」（一张板一行 + 新建），用户说「画布就是只有一个画布，进去就直接是」，
 * 所以现在这页只是个跳板：问服务端要「这个课题的那张板」（没有就当场建一张），拿到 id 立刻
 * `replace` 到 `/b/:id`。走 replace 是为了不在历史里留一条 `/boards`（按返回不会来回弹）。
 */
import { onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api.js';
import { loadBoot, store } from '../store.js';
import { toast } from '../lib/feedback.js';

const router = useRouter();
const err = ref('');

async function open() {
  try {
    // 先让课题定下来：刚开机 / 课题被删过时 `store.project` 可能还没校准，
    // 直接拿它去要板会在「共用课题」下建出一张多余的板（踩过）
    if (!store.boot) await loadBoot();
    const b = await api.currentBoard(store.project || '');
    if (!b) throw new Error('没拿到排版板');
    await router.replace(`/b/${b.id}`);
  } catch (e) {
    err.value = e.message || '打不开排版板';
    toast(err.value, 'err');
  }
}

onMounted(() => void open());
// 换课题 = 换一张板（当前页还停在这儿的时候直接跟过去）
watch(() => store.project, () => void open());
</script>

<template>
  <div class="single">
    <div class="inner">
      <p class="hint">{{ err || '正在打开排版板…' }}</p>
    </div>
  </div>
</template>
