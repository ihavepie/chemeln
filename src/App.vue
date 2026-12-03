<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import AppRail from './components/AppRail.vue';
import ContextMenu from './components/ContextMenu.vue';
import TourLayer from './components/TourLayer.vue';
import { loadBoot, store } from './store.js';
import { TOURS, liveSteps, markTourSeen, tourKeyOf, tourSeen } from './lib/tours.js';
import { canUndo, undoLast } from './lib/undo.js';
import { toast } from './lib/feedback.js';

const route = useRoute();

/** 手机端只提供「扫瓶签看化合物档案」这一页，别的路由没有入口也不渲染 */
const isPhone = ref(typeof window !== 'undefined' && window.innerWidth <= 820);
const onResize = () => { isPhone.value = window.innerWidth <= 820; };
const allowOnPhone = computed(() =>
  ['compound', 'editor', 'mobile'].includes(route.name)
);

/* ---------------- 教程：每页一套，第一次进自动放一遍，右下角 ? 随时能再看 ---------------- */

const tourKey = computed(() => tourKeyOf(route.name));
const hasTour = computed(() => !isPhone.value && !!TOURS[tourKey.value]);
const tourSteps = ref([]);
const tourOpen = ref(false);
let autoTimer = 0;

/** 这一次会话里已经自动放过的（内存里再挡一道：万一标记没写进去，也不会一开就再弹） */
const playedThisSession = new Set();

/** 只放 target 真的在页面上的那几步（栏目收起 / 画布还没渲染好都会缺） */
function openTour() {
  const key = tourKey.value;
  const steps = liveSteps(TOURS[key] || []);
  if (!steps.length) return;
  tourSteps.value = steps;
  tourOpen.value = true;
  // 打开就记「看过了」：关掉页面 / 直接跳走也不会再来一次
  playedThisSession.add(key);
  markTourSeen(key);
}

function onTourClose() {
  markTourSeen(tourKey.value);
}

function scheduleAutoTour() {
  clearTimeout(autoTimer);
  tourOpen.value = false;
  const key = tourKey.value;
  if (!key || isPhone.value || tourSeen(key) || playedThisSession.has(key)) return;
  // 画布那页要等 Excalidraw 动态 import 完才有工具条，放晚一点；其它页 0.9s 够
  autoTimer = setTimeout(openTour, key === 'board' ? 1600 : 900);
}

watch(() => route.name, scheduleAutoTour, { immediate: true });

/**
 * ⌘Z / Ctrl+Z 撤销「移动」类操作（拖动排序、拖进/拖出平行组、换分类）。
 * 这三处不接管：输入框 / 文本域（让系统自己撤销文字）、画布（Excalidraw 有自己的 ⌘Z）、弹层里的输入。
 */
function onUndoKey(ev) {
  const key = String(ev.key || '').toLowerCase();
  if (key !== 'z' || ev.shiftKey || ev.altKey) return;
  if (!(ev.metaKey || ev.ctrlKey)) return;
  const t = ev.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (t && t.closest && t.closest('.excalidraw, .bv2-canvas')) return;
  if (!canUndo()) return;
  ev.preventDefault();
  void undoLast().then((r) => {
    if (r && typeof r === 'object' && r.error) toast(r.error, 'err');
    else if (r) toast(`已撤销：${r}`);
  });
}

onMounted(() => {
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onUndoKey, true);
  if (!store.boot) void loadBoot();
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  window.removeEventListener('keydown', onUndoKey, true);
  clearTimeout(autoTimer);
});
</script>

<template>
  <div class="app">
    <AppRail v-if="!isPhone" />
    <div class="workspace">
      <div v-if="isPhone && !allowOnPhone" class="phone-note phone-note-page">
        手机端只支持扫瓶签看化合物档案，记录本请在电脑上打开。
      </div>
      <router-view v-else />
    </div>
    <!-- 教程：右下角一个小 ?（每页第一次进来会自动放一遍，看完记下来，设置里能重置） -->
    <button v-if="hasTour && !tourOpen" class="tour-ask noprint" title="看这一页的教程" @click="openTour">?</button>
    <TourLayer v-model="tourOpen" :steps="tourSteps" @close="onTourClose" />
    <!-- 右键菜单全站只挂这一个（卡片上右键时由 lib/rowmenu.js 填内容） -->
    <ContextMenu />
  </div>
</template>

<style scoped>
.tour-ask {
  position: fixed; right: 14px; bottom: 12px; z-index: 45;
  width: 24px; height: 24px; padding: 0; border-radius: 50%;
  border: 1px solid var(--line-2); background: #fff;
  color: var(--ink-4); font-size: 12px; line-height: 1; cursor: pointer;
  box-shadow: 0 1px 3px rgba(20, 18, 14, 0.08);
}
.tour-ask:hover { color: var(--ink-2); border-color: var(--ink-4); }
</style>
