<script setup>
import { computed, reactive } from 'vue';
import Icon from './Icon.vue';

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

const shots = computed(() =>
  props.attachments.filter(
    (a) => a.category === props.category && /\.(png|jpe?g|gif|webp)$/i.test(a.original_name || a.filename)
  )
);
</script>

<template>
  <div class="tlc-strip" :data-state="shots.length ? 'has' : 'empty'" @mouseenter="onHover && onHover(category)" @mouseleave="onHover && onHover('')">
    <figure v-for="s in shots" :key="s.id" class="tlc-shot" :class="{ 'has-cap': captions }">
      <img :src="`/api/files/${s.id}`" alt="" @click="onOpen(s.id)" />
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
