<script setup>
import { computed, reactive } from 'vue';
import Icon from './Icon.vue';
import { openFileMenu } from '../lib/filemenu.js';
import { keepNativeMenu } from '../lib/pagemenu.js';

const props = defineProps({
  /** 只看这个类别的图片：tlc / photo 都用这套 */
  category: { type: String, default: 'tlc' },
  attachments: { type: Array, default: () => [] },
  locked: Boolean,
  hovered: String,
  onHover: Function,
  onPick: Function,
  onOpen: Function,
  onDelete: Function,
  /** 图片下面给不给写一行说明（实验照片 / 文献图用；TLC 不写） */
  captions: Boolean,
  capPlaceholder: { type: String, default: '图注，如：滴加 10 min 后' },
  /** 这一类允不允许混进 PDF（只有文献那块要：文献原文常常就是一份 PDF，跟图一起排在那儿） */
  pdf: Boolean,
  /** TLC 缩略图叠出点板里存的框选（只给 TLC 那块用） */
  marks: Boolean,
  onCaption: Function,
});

/* 图注先在本地存一份：直接绑 `s.note` 的话，父组件任何一次重渲染（悬停、自动保存、反应式重画）
   都会把输入框的 value 拉回「保存过的那份」，正在写的字就没了（用户报过「写着写着图注突然消失」）。
   这里跟「受控输入」反过来做：DOM 是老大，敲一下记进 drafts，失焦 / 回车再交给父组件去存。 */
const drafts = reactive({});
const captionOf = (s) => (s.id in drafts ? drafts[s.id] : (s.note || ''));
function onCaptionInput(s, ev) {
  drafts[s.id] = ev.target.value;
}
function onCaptionCommit(s, ev) {
  const v = ev.target.value;
  drafts[s.id] = v;
  if (String(s.note || '') === v) return;      // 没改就别白跑一趟接口
  if (props.onCaption) props.onCaption(s.id, v);
}

const nameOf = (s) => String(s.original_name || s.filename || '');
const IMG_RE = /\.(png|jpe?g|gif|webp)$/i;
const isPdf = (s) => /\.pdf$/i.test(nameOf(s));

const shots = computed(() =>
  props.attachments.filter(
    (a) => a.category === props.category && (IMG_RE.test(nameOf(a)) || (props.pdf && isPdf(a)))
  )
);
const marksOf = (s) => (Array.isArray(s.spots) ? s.spots : []);
const markStyle = (m) => {
  const pct = (v) => `${Math.max(0, Math.min(1, Number(v) || 0)) * 100}%`;
  return { left: pct(m.x), top: pct(m.y), width: pct(m.w), height: pct(m.h) };
};

/** 图的右键：看大图 / 删（跟附件文件同一套；输入框与选中文字留给系统菜单） */
function shotMenu(ev, s) {
  if (keepNativeMenu(ev, { images: false })) return;
  openFileMenu(ev, {
    locked: props.locked,
    openLabel: isPdf(s) ? '打开' : '看大图',
    onOpen: props.onOpen ? () => props.onOpen(s.id) : null,
    onDelete: !props.locked && props.onDelete ? () => props.onDelete(s.id) : null,
  });
}
</script>

<template>
  <div class="tlc-strip" :data-state="shots.length ? 'has' : 'empty'" @mouseenter="onHover && onHover(category)" @mouseleave="onHover && onHover('')">
    <figure v-for="s in shots" :key="s.id" class="tlc-shot" :class="{ 'has-cap': captions, 'is-pdf': isPdf(s) }" @contextmenu="shotMenu($event, s)">
      <div v-if="!isPdf(s) && marks && marksOf(s).length" class="tlc-thumb">
        <img :src="`/api/files/${s.id}`" alt="" @click="onOpen(s.id)" />
        <span
          v-for="(m, i) in marksOf(s)"
          :key="i"
          class="tlc-thumb-mark"
          :class="{ 'is-main': m.main }"
          :style="markStyle(m)"
          aria-hidden="true"
        ></span>
      </div>
      <img v-else-if="!isPdf(s)" :src="`/api/files/${s.id}`" alt="" @click="onOpen(s.id)" />
      <!-- PDF 没法当图画，也给不了缩略图（不想为一张缩略图引 pdf.js）：给一张纸片卡，
           点开走附件预览（Safari 自带的阅读器，能翻页 / 搜字），打印时只留文件名 -->
      <button v-else type="button" class="pdf-card" :title="nameOf(s)" @click="onOpen(s.id)">
        <Icon name="file" :size="17" />
        <span class="pdf-name">{{ nameOf(s) }}</span>
        <span class="pdf-open">打开</span>
      </button>
      <button v-if="!locked" class="tlc-x" title="删除" @click.stop="onDelete(s.id)"><Icon name="x" :size="11" /></button>
      <input
        v-if="captions"
        class="tlc-cap"
        :value="captionOf(s)"
        :placeholder="capPlaceholder"
        :disabled="locked"
        @click.stop
        @input="onCaptionInput(s, $event)"
        @change="onCaptionCommit(s, $event)"
      />
    </figure>
    <template v-if="!locked">
      <div v-for="n in (shots.length ? 1 : 2)" :key="`add-${n}`" class="tlc-empty" @click="onPick(category)">
        <span class="plus">+</span>
        <span class="cap">粘贴 / 选择</span>
      </div>
    </template>
  </div>
</template>
