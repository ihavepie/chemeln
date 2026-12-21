<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { keepNativeMenu, openPageMenu } from '../lib/pagemenu.js';
import Icon from './Icon.vue';
import { closeCtxMenu, ctxMenu } from '../lib/ctxmenu.js';
import { insideTriangle } from '../lib/safetriangle.js';

const el = ref(null);
const pos = ref({ left: '0px', top: '0px' });

/* 子菜单（菜单项带 sub 时用）：贴在那一行右边，放不下就往左翻 */
const subEl = ref(null);
const sub = ref(null);
const subPos = ref({ left: '0px', top: '0px' });

let hideTimer = null;
let subAnchor = null;            // {x, y, side}：预测锥的顶点（鼠标离开父项那一刻）和子菜单在哪边
let subOwner = null;             // 打开子菜单的那个按钮（← 键盘退回来）
const lastPointer = { x: 0, y: 0 };

/** 指针是不是在「从父项斜着去子菜单」的安全三角里（不是只看有没有踩进子菜单） */
function pointInSubCone(x, y) {
  const s = subEl.value;
  if (!s || !subAnchor) return false;
  const r = s.getBoundingClientRect();
  const edgeX = subAnchor.side === 'left' ? r.right : r.left;
  return insideTriangle(x, y, subAnchor.x, subAnchor.y, edgeX, r.top, edgeX, r.bottom);
}

async function openSub(it, btn, pointer = null) {
  const r = btn.getBoundingClientRect();
  sub.value = { items: it.sub };
  subOwner = btn;
  subAnchor = { x: pointer?.x ?? r.right - 4, y: pointer?.y ?? r.top + r.height / 2, side: 'right' };
  subPos.value = { left: `${r.right + 2}px`, top: `${r.top - 4}px` };
  clearTimeout(hideTimer);
  hideTimer = null;
  await nextTick();
  const s = subEl.value;
  if (!s) return;
  const pad = 8;
  const w = s.offsetWidth;
  const h = s.offsetHeight;
  let left = r.right + 2;
  let top = r.top - 4;
  if (left + w + pad > window.innerWidth) left = Math.max(pad, r.left - w - 2);
  if (top + h + pad > window.innerHeight) top = Math.max(pad, window.innerHeight - h - pad);
  subPos.value = { left: `${left}px`, top: `${top}px` };
  subAnchor.side = left < r.left ? 'left' : 'right';
}

function showSub(it, ev) {
  if (!it.sub || !it.sub.length) {
    // 从父项斜着移向已经打开的子菜单，可能划过别的行：在预测锥里就不收
    if (sub.value && pointInSubCone(ev.clientX, ev.clientY)) return;
    hideSub();
    return;
  }
  void openSub(it, ev.currentTarget, { x: ev.clientX, y: ev.clientY });
}

function hideSub() {
  clearTimeout(hideTimer);
  hideTimer = null;
  sub.value = null;
  subAnchor = null;
  subOwner = null;
}
/** 鼠标已经滑进子菜单了：把「待会儿收起来」那个定时器撤掉 */
function keepSub() {
  clearTimeout(hideTimer);
  hideTimer = null;
}
/** 鼠标从主菜单滑向子菜单时会先离开主菜单，给一点缓冲；落在安全三角里就不收 */
function laterHideSub() {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    hideTimer = null;
    if (!sub.value) return;
    if (el.value?.matches?.(':hover') || subEl.value?.matches?.(':hover')) return;
    if (pointInSubCone(lastPointer.x, lastPointer.y)) return;
    hideSub();
  }, 130);
}

/** 记鼠标坐标：离开菜单时 `pointerleave` 不一定带坐标，安全三角要用最后一次位置 */
function rememberPointer(ev) {
  lastPointer.x = ev.clientX;
  lastPointer.y = ev.clientY;
}
function onDocPointerMove(ev) {
  rememberPointer(ev);
  if (!sub.value) return;
  if (el.value?.contains(ev.target) || subEl.value?.contains(ev.target)) {
    clearTimeout(hideTimer);
    hideTimer = null;
    return;
  }
  if (pointInSubCone(ev.clientX, ev.clientY)) {
    clearTimeout(hideTimer);
    hideTimer = null;
    return;
  }
  if (!hideTimer) laterHideSub();
}

/** 贴着鼠标弹出来，但不许出屏幕：右边放不下就往左收，下面放不下就翻到鼠标上方 */
async function place() {
  pos.value = { left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` };   // 先按鼠标位置画，量到尺寸再修
  await nextTick();
  const n = el.value;
  if (!n) return;
  const pad = 8;
  const w = n.offsetWidth;
  const h = n.offsetHeight;
  let left = ctxMenu.x;
  let top = ctxMenu.y;
  if (left + w + pad > window.innerWidth) left = Math.max(pad, window.innerWidth - w - pad);
  if (top + h + pad > window.innerHeight) top = Math.max(pad, ctxMenu.y - h);
  pos.value = { left: `${left}px`, top: `${top}px` };
}

function choose(it) {
  if (it.sub) return;      // 带子菜单的那一行：点一下不动作，靠悬停展开
  if (it.disabled) return; // 灰掉的那项：连菜单都不收，让人看清为什么不能点
  const run = ctxMenu.pick;
  hideSub();
  closeCtxMenu();
  if (!it.sep && !it.head) run?.(it.key);
}

/* 该收起来的几种情况：点了别处、按 Esc、滚走、窗口变了、右键空白处（那次交给浏览器自己弹） */
function onPointerDown(ev) {
  if (el.value?.contains(ev.target) || subEl.value?.contains(ev.target)) return;
  closeCtxMenu();
}
function focusedOption() {
  const a = document.activeElement;
  if (!a?.classList?.contains('ctx-opt')) return null;
  const menu = a.closest('.ctx-menu');
  if (!menu) return null;
  const buttons = [...menu.querySelectorAll(':scope > .ctx-opt')];
  return { el: a, menu, index: buttons.indexOf(a) };
}
function moveFocus(step) {
  // 在哪个层里移动就只在该层里转，别一按 ↓ 就冲进子菜单
  const menu = focusedOption()?.menu || el.value;
  const list = [...(menu?.querySelectorAll(':scope > .ctx-opt:not(:disabled)') || [])];
  if (!list.length) return;
  const cur = list.indexOf(document.activeElement);
  const i = step === 'first' ? 0 : step === 'last' ? list.length - 1 : (cur < 0 ? (step > 0 ? 0 : list.length - 1) : (cur + step + list.length) % list.length);
  list[i]?.focus({ preventScroll: true });
}
function onKey(ev) {
  if (ev.key === 'Escape') { closeCtxMenu(); return; }
  if (!ctxMenu.open) return;
  if (ev.key === 'ArrowDown') { ev.preventDefault(); moveFocus(1); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); moveFocus(-1); }
  else if (ev.key === 'Home') { ev.preventDefault(); moveFocus('first'); }
  else if (ev.key === 'End') { ev.preventDefault(); moveFocus('last'); }
  else if (ev.key === 'ArrowRight') {
    const cur = focusedOption();
    if (!cur || cur.menu !== el.value || sub.value) return;
    const item = ctxMenu.items.filter((it) => !it.sep && !it.head)[cur.index];
    if (!item?.sub?.length) return;
    ev.preventDefault();
    void openSub(item, cur.el).then(() => {
      subEl.value?.querySelector('.ctx-opt:not(:disabled)')?.focus({ preventScroll: true });
    });
  } else if (ev.key === 'ArrowLeft') {
    const cur = focusedOption();
    if (!cur || cur.menu !== subEl.value) return;
    ev.preventDefault();
    const owner = subOwner;
    hideSub();
    owner?.focus?.({ preventScroll: true });
  }
}
function onContext(ev) {
  // 卡片自己会在 contextmenu 里重新打开菜单（那一次走冒泡），这里只管「别处」
  if (!el.value?.contains(ev.target)) closeCtxMenu();
}

/* 没被任何组件接管的右键（页面空白、纸面、表缝）：换成我们自己的菜单，别弹系统那个。
   放在冒泡阶段——卡片/组头/列表行会先 preventDefault + stopPropagation，轮不到这里 */
function onAnyContext(ev) {
  if (ev.defaultPrevented) return;      // 已经有人接管
  if (keepNativeMenu(ev)) return;       // 输入框 / 选中了字：留给系统（要复制粘贴）
  openPageMenu(ev);
}
const onAway = () => closeCtxMenu();

let returnFocus = null;
watch(
  () => ctxMenu.open,
  async (v) => {
    hideSub();
    if (v) {
      returnFocus = document.activeElement;
      await place();
      await nextTick();
      el.value?.querySelector('.ctx-opt:not(:disabled)')?.focus({ preventScroll: true });
    } else {
      if (returnFocus?.isConnected) returnFocus.focus?.({ preventScroll: true });
      returnFocus = null;
    }
  }
);

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKey);
  document.addEventListener('contextmenu', onContext, true);
  document.addEventListener('contextmenu', onAnyContext);
  document.addEventListener('pointermove', onDocPointerMove, true);
  window.addEventListener('scroll', onAway, true);
  window.addEventListener('resize', onAway);
  window.addEventListener('blur', onAway);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true);
  document.removeEventListener('keydown', onKey);
  document.removeEventListener('contextmenu', onContext, true);
  document.removeEventListener('contextmenu', onAnyContext);
  document.removeEventListener('pointermove', onDocPointerMove, true);
  window.removeEventListener('scroll', onAway, true);
  window.removeEventListener('resize', onAway);
  window.removeEventListener('blur', onAway);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="ctxMenu.open"
      ref="el"
      class="ctx-menu"
      role="menu"
      tabindex="-1"
      :style="pos"
      @contextmenu.prevent
      @pointerleave="laterHideSub"
    >
      <template v-for="(it, i) in ctxMenu.items" :key="`${i}-${it.key || it.head || 'sep'}`">
        <div v-if="it.sep" class="ctx-sep" />
        <div v-else-if="it.head" class="ctx-head">{{ it.head }}</div>
        <button
          v-else
          type="button"
          class="ctx-opt"
          :class="{ 'is-danger': it.danger, 'is-disabled': it.disabled }"
          :disabled="!!it.disabled"
          role="menuitem"
          @click="choose(it)"
          @pointerenter="showSub(it, $event)"
        >
          <Icon :name="it.icon || 'file'" :size="12" class="ctx-icon" />
          <span class="ctx-label">{{ it.label }}</span>
          <span v-if="it.hint" class="ctx-hint">{{ it.hint }}</span>
          <span v-if="it.sub" class="ctx-caret">›</span>
        </button>
      </template>
    </div>

    <!-- 子菜单：单独一层，鼠标从主菜单滑过来不算「点别处」 -->
    <div
      v-if="sub"
      ref="subEl"
      class="ctx-menu is-sub"
      role="menu"
      tabindex="-1"
      :style="subPos"
      @contextmenu.prevent
      @pointerenter="keepSub"
      @pointerleave="laterHideSub"
    >
      <template v-for="(it, i) in sub.items" :key="`s${i}-${it.key || 'sep'}`">
        <div v-if="it.sep" class="ctx-sep" />
        <button
          v-else
          type="button"
          class="ctx-opt"
          :class="{ 'is-danger': it.danger, 'is-disabled': it.disabled }"
          :disabled="!!it.disabled"
          role="menuitem"
          @click="choose(it)"
        >
          <Icon :name="it.icon || 'file'" :size="12" class="ctx-icon" />
          <span class="ctx-label">{{ it.label }}</span>
          <span v-if="it.hint" class="ctx-hint">{{ it.hint }}</span>
        </button>
      </template>
    </div>
  </Teleport>
</template>
