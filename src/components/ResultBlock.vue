<script setup>
import { computed, reactive, ref } from 'vue';
import Icon from './Icon.vue';
import AppModal from './AppModal.vue';
import { compoundDict } from '../store.js';
import { api } from '../api.js';
import { num, round, yieldInfo } from '../lib/reagent.js';
import { applyNumeric } from '../lib/numinput.js';
import FilePreview from './FilePreview.vue';
import { CTX_SEP, openCtxMenu } from '../lib/ctxmenu.js';

const props = defineProps({
  model: { type: Object, required: true },
  base: { type: [Number, String], default: null },
  notify: { type: Function, required: true },
  locked: Boolean,
  /** 记录类型（现在只用来显示 / 兼容；「算不算产率」改由 `yieldDefault` 决定） */
  kind: { type: String, default: '' },
  /** 这一类的默认：计产率吗（设置页 06 里按记录类型各记一套） */
  yieldDefault: { type: Boolean, default: true },
  /**
   * 多步记录：每一步自己的结果（产物 / MW / 质量 / 产率 / 选择性）。
   * **最后一步就是这条记录本身**——列表、筛选表、导出读的都是记录那几格，
   * 所以最后一行直接读写 `model`，前面几步写 `steps[i]`。
   */
  steps: { type: Array, default: () => [] },
  /** 这条记录的 TLC 板图（`category === 'tlc'` 的附件）：小反应只看板子时，结果这块就靠它们 */
  tlc: { type: Array, default: () => [] },
  /** 哪条实验：大图里要批注的话，合成的新图得挂回这条记录 */
  expId: { type: [Number, String], default: null },
  /** 结果表里那几列要不要出现（设置页 06 → 块里的功能，按记录类型各记一套） */
  showAppear: { type: Boolean, default: true },
  showDrEe: { type: Boolean, default: true },
  /** 最右那格挂几张板（**0 = 不挂这一列**，1–3 张） */
  tlcMax: { type: Number, default: 1 },
  /**
   * 一次筛好几个候选时的那几行（`EditorView` 的 `conds`）。**≥2 个才接管这张表**：
   * 产物是共同的 → 提到表格上面一行；表里一行一个候选，质量填了自动算产率，
   * 记录级的 `yield_pct` 取候选里**最高**那个（筛配体就是看最好的，筛选表 / 卡片墙读它）。
   */
  cands: { type: Array, default: () => [] },
  /** 把候选那行左边写什么交出去（`condWhat`：`[L] RuPhos · 20%`） */
  candLabel: { type: Function, default: null },
});
const emit = defineEmits(['open-compound', 'refresh']);

const picking = ref(false);
const shot = ref(null); // 点开的大图（TLC 板子）
const pickShot = ref(false); // 「换一张板」的小弹层

/** 结果表最右那格摆的板：明确引用过的那张排第一，其余按新的在前，最多 `tlcMax` 张 */
const refShots = computed(() => {
  const id = Number(props.model.tlc_shot_id);
  const hit = id ? props.tlc.find((a) => Number(a.id) === id) : null;
  const rest = props.tlc.filter((a) => a !== hit).sort((a, b) => Number(b.id) - Number(a.id));
  return [...(hit ? [hit] : []), ...rest].slice(0, Math.max(0, Number(props.tlcMax) || 0));
});
/** 那一列多宽跟着张数走（一张 38px 左右，别让 26px 的缩略图挤成一团） */
const tlcColW = computed(() => `${refShots.value.length * 28 + 10}px`);
const hasTlcCol = computed(() => Number(props.tlcMax) > 0 && props.tlc.length > 0);
function openShot(a) {
  shot.value = { src: `/api/files/${a.id}`, name: a.original_name || 'TLC' };
}

function chooseShot(a) {
  if (props.locked) return;
  props.model.tlc_shot_id = Number(a.id);
  pickShot.value = false;
  props.notify();
}

/** 结果区 TLC 缩略图的右键：看大图 / 设为结果区板图 / 换哪几张挂在结果里 */
function tlcThumbMenu(ev, a) {
  openCtxMenu(
    ev,
    [
      { key: 'open', label: '看大图', icon: 'file' },
      {
        key: 'pin',
        label: '设为结果区板图',
        icon: 'check',
        disabled: props.locked || Number(props.model.tlc_shot_id) === Number(a.id),
        hint: props.locked ? '已锁定' : Number(props.model.tlc_shot_id) === Number(a.id) ? '已挂' : '',
      },
      ...(props.tlc.length > 1 && !props.locked
        ? [CTX_SEP, { key: 'pick', label: '换哪几张挂在结果里…', icon: 'edit' }]
        : []),
    ],
    (key) => {
      if (key === 'open') openShot(a);
      else if (key === 'pin') chooseShot(a);
      else if (key === 'pick') pickShot.value = true;
    }
  );
}
const list = ref([]);
const picked = ref(null);
/** 正在挑「产物是库里的哪个化合物」的那一行（多步时每行各挑各的） */
const pickTarget = ref(null);

const multi = computed(() => Array.isArray(props.steps) && props.steps.length > 1);
/**
 * 候选行模式（一次筛好几个条件）：这张表 2026-12-14 **关掉了**（用户：「或者说就是直接去掉这个表格」）。
 * 理由：条件在上面的「变量」块里已经一行一条写着了，这张表又把同一批 Entry 复述一遍、四列空着，
 * 看着像表格没加载完。关掉之后结果块回到**一行产物**（产物 / 性状 / MW / 质量 / 产率 / 选择性 / 备注）。
 * **要回来**只改这一行：`computed(() => !multi.value && props.cands.length >= 2)`。
 * 候选的逐条质量 / 产率**还在 `conds_json` 里**（数据没动，只是没有界面了）。
 */
const CAND_TABLE = false;
const candMode = computed(() => CAND_TABLE && !multi.value && props.cands.length >= 2);
/** 每个候选「产率是不是手填过」：手填过就不再自动覆盖（和单行那套的约定一致） */
const candTyped = reactive({});
function candInfo(c) {
  return yieldInfo({
    base_mmol: baseMmol.value,
    product_mw: props.model.product_mw,
    product_mass: c.mass,
    yield_pct: c.yield_pct,
  });
}
function candIsTyped(c, i) {
  const k = `c${i}`;
  if (!(k in candTyped)) candTyped[k] = num(c.yield_pct) !== null;
  return candTyped[k];
}
/** 记录级产率 = 候选里最高的（筛选表 / 卡片墙只看这一个数） */
function rollup() {
  const vals = props.cands.map((c) => num(c.yield_pct)).filter((v) => v !== null && v >= 0);
  props.model.yield_pct = vals.length ? round(Math.max(...vals), 1) : '';
}
function syncCand(c, i) {
  if (candIsTyped(c, i)) return;
  const inf = candInfo(c);
  if (inf.calc === null || inf.over) return;
  c.yield_pct = round(inf.calc, 1);
}
function onCandMass(ev, c, i) {
  applyNumeric(ev.target, '');
  c.mass = ev.target.value;
  syncCand(c, i);
  rollup();
  props.notify();
}
function onCandYield(ev, c, i) {
  applyNumeric(ev.target, '');
  c.yield_pct = ev.target.value;
  candTyped[`c${i}`] = num(c.yield_pct) !== null;
  rollup();
  props.notify();
}
function clearCand(c, i) {
  if (props.locked) return;
  c.mass = '';
  c.yield_pct = null;
  c.sel = '';
  c.note = '';
  candTyped[`c${i}`] = false;
  rollup();
  props.notify();
}

/** 一行结果：`{i, label, rm, last}`；单步记录就一行、直接绑记录本身 */
const rows = computed(() => {
  const list = props.steps || [];
  if (!multi.value) return [{ i: 0, label: '', rm: props.model, last: true }];
  return list.map((s, i) => {
    const last = i === list.length - 1;
    return { i, label: `第 ${i + 1} 步`, rm: last ? props.model : s, last };
  });
});
/** 「产率手填过」按行记：手填过就不再自动覆盖（和「手填过就不动」的约定一致） */
const typed = reactive({});
const rowKey = (r) => (r.last ? 'final' : `s${r.i}`);
const isTyped = (r) => {
  const k = rowKey(r);
  if (!(k in typed)) typed[k] = num(r.rm.yield_pct) !== null;
  return typed[k];
};

/**
 * 计不计产率：**按记录类型在设置页里配**（`sheetFx.yield`，见 `lib/sheetprefs.js`），
 * 以前的写死规则（kind === '原料' 就不计）已经搬进默认值。
 * 类型默认不计、但这条记录已经手填过产率的，照旧显示——不把已有数据藏起来。
 */
const kindNoYield = computed(() => !props.yieldDefault);
const noYield = computed(
  () => Number(props.model.no_yield) === 1 || (kindNoYield.value && num(props.model.yield_pct) === null)
);
/** 多步记录不给那种「整条不计产率」的开关：哪一步没算产率就把那格空着 */
const showNoYieldBtn = computed(() => !multi.value && !kindNoYield.value);

function toggleNoYield() {
  if (props.locked) return;
  const next = noYield.value ? 0 : 1;
  props.model.no_yield = next;
  if (next) {
    props.model.yield_pct = '';
    typed.final = false;
  }
  props.notify();
}

/** 清空这一行结果（连化合物关联一起解掉），方便换产物或重填 */
function clearResult(r) {
  if (props.locked) return;
  const m = r.rm;
  m.product_name = '';
  m.appearance = '';
  m.product_mw = '';
  m.product_mass = '';
  m.yield_pct = '';
  m.dr_ee = '';
  m.product_compound_id = null;
  typed[rowKey(r)] = false;
  // 最后一行就是整条记录的结果：选择性那几格也一起清
  if (r.last) {
    props.model.ee_pct = '';
    props.model.sel_method = '';
    props.model.sel_condition = '';
    props.model.sel_rt = '';
    props.model.no_yield = 0;
  }
  props.notify();
}

const baseMmol = computed(() => props.base ?? props.model.base);
const infoOf = (rm) =>
  yieldInfo({
    base_mmol: baseMmol.value,
    product_mw: rm.product_mw,
    product_mass: rm.product_mass,
    yield_pct: rm.yield_pct,
  });
/** 底部那行「理论产量 / 实测产率」：多步时只看最后一步（中间产物的数在各自的格子里） */
const info = computed(() => infoOf(props.model));

function syncYield(r) {
  if (isTyped(r)) return;
  if (r.last && noYield.value) return;
  const i = infoOf(r.rm);
  if (i.calc === null || i.over) return;
  r.rm.yield_pct = round(i.calc, 1);
}

const linkedOf = (rm) => compoundDict().find((c) => Number(c.id) === Number(rm.product_compound_id));

/** 外面（比如「按投料表生成」发现产物没挂库）可以直接把这个选择器弹出来 */
defineExpose({ openPicker: () => openPicker(rows.value[rows.value.length - 1]) });

async function openPicker(r) {
  pickTarget.value = r ? r.rm : props.model;
  list.value = await api.compounds();
  picked.value = pickTarget.value.product_compound_id || list.value[0]?.id || null;
  picking.value = true;
}

async function applyPick() {
  const hit = list.value.find((c) => c.id === picked.value);
  picking.value = false;
  if (!hit || !pickTarget.value) return;
  const full = await api.compound(hit.id);
  const m = pickTarget.value;
  m.product_name = full.name || full.code || '';
  if (full.mw) m.product_mw = round(full.mw, 2);
  m.product_compound_id = full.id;
  props.notify();
}

function unlink(r) {
  r.rm.product_compound_id = null;
  props.notify();
}

/** 边打字边算：数字格先清洗，再写回模型（不用等失焦） */
function onNumInput(ev, rm, field) {
  applyNumeric(ev.target, '');
  rm[field] = ev.target.value;
  props.notify();
}

function onMassInput(ev, r) {
  applyNumeric(ev.target, '');
  r.rm.product_mass = ev.target.value;
  syncYield(r);
  props.notify();
}

/** 自动补产率（手填过就不动） */
function afterMass(r) {
  syncYield(r);
  props.notify();
}

/** 手填产率：从此停止自动算；把它清空就退回自动 */
function onYieldInput(ev, r) {
  applyNumeric(ev.target, '');
  r.rm.yield_pct = ev.target.value;
  typed[rowKey(r)] = num(r.rm.yield_pct) !== null;
  props.notify();
}
</script>

<template>
  <section class="sec sec-tight">
    <div class="block-head">
      <span class="lbl">结果</span>
      <span v-if="multi" class="lbl-note">一步一行</span>
      <span v-else-if="candMode" class="lbl-note">一行一个候选</span>
    </div>
    <!-- 候选模式下产物是共同的：名称 / 性状 / MW 提到表格上面一行，表里只放每个候选的数 -->
    <div v-if="candMode" class="res-shared">
      <div class="pick-wrap res-prod">
        <span v-if="linkedOf(model)" class="prod-link">
          <span
            class="cmp-tag"
            :title="linkedOf(model).name"
            @click="emit('open-compound', linkedOf(model).id)"
            >{{ linkedOf(model).code || linkedOf(model).name }}</span
          >
          <button v-if="!locked" class="cmp-unlink noprint" title="解除关联" @click.stop="unlink({ rm: model })"><Icon name="x" :size="9" /></button>
        </span>
        <span v-else class="prod-slot" />
        <input
          :value="model.product_name"
          placeholder="产物名称"
          :disabled="locked"
          @input="model.product_name = $event.target.value; notify()"
          @change="notify()"
        />
        <button v-if="!locked && !linkedOf(model)" type="button" class="pick-btn noprint" title="从化合物库选" @click="openPicker(null)">
          <Icon name="molecule" :size="12" />
        </button>
      </div>
      <label v-if="showAppear" class="sel-f">
        <span>性状</span>
        <input :value="model.appearance" placeholder="白色固体" :disabled="locked" @input="model.appearance = $event.target.value; notify()" @change="notify()" />
      </label>
      <label class="sel-f">
        <span>MW</span>
        <input class="n" inputmode="decimal" :value="model.product_mw ?? ''" placeholder="自动" :disabled="locked" @input="onNumInput($event, model, 'product_mw')" />
      </label>
    </div>
    <table class="rtable res-table" :class="{ 'is-multi': multi, 'is-cand': candMode }">
      <!-- 候选模式：条件 | 质量 | 产率 | dr·ee | 备注 | TLC（产物那几格挪到上面一行了） -->
      <!-- 宽度直接写在 `<col>` 上：单行那套的 `.sheet .res-table:not(.is-multi) .r-mass`（4 个类）
           优先级压过这边，靠 CSS 改不动，内联才稳 -->
      <colgroup v-if="candMode">
        <col style="width: 56px" />
        <col />
        <col style="width: 62px" />
        <col style="width: 62px" />
        <col v-if="showDrEe" style="width: 78px" />
        <col style="width: 92px" />
        <col v-if="hasTlcCol" :style="{ width: tlcColW }" />
        <col class="r-del" />
      </colgroup>
      <colgroup v-else>
        <col v-if="multi" class="r-step" />
        <col class="r-name" /><col v-if="!multi && showAppear" class="r-appear" /><col class="r-mw" /><col class="r-mass" /><col class="r-yield" /><col v-if="!multi && showDrEe" class="r-dr" /><col v-if="hasTlcCol" class="r-tlc" :style="{ width: tlcColW }" /><col class="r-del" />
      </colgroup>
      <thead v-if="candMode">
        <tr>
          <th />
          <th>条件</th>
          <th class="n">质量 / g</th>
          <th class="n" title="填了质量就按「base_mmol × 产物 MW」自动算；也能直接手填">产率 / %</th>
          <th v-if="showDrEe" class="n" title="每行各填各的（> 20:1 / 99:1 / 98% ee 都行），空着就说明这一条没测">dr / ee</th>
          <th>备注</th>
          <th v-if="hasTlcCol" class="res-tlc-th">TLC</th>
          <th />
        </tr>
      </thead>
      <thead v-else>
        <tr>
          <th v-if="multi" />
          <th class="r-name">产物名称</th><th v-if="!multi && showAppear">性状</th><th class="n">产物 MW</th>
          <th class="n">质量 / g</th>
          <th class="n">
            <span class="th-with-btn"
              >产率 / %<!-- 「原料」类记录是算出来的「不计」，不给点（要产率就换类型）；其余照旧一颗 ∅ 小开关 --><span
                v-if="!multi && kindNoYield && noYield"
                class="th-mini is-static"
                title="原料类记录默认不计产率；要产率就把记录类型换成「试反应」"
                >不计</span
              ><button
                v-else-if="showNoYieldBtn"
                type="button"
                class="th-mini noprint"
                :class="{ on: noYield }"
                :disabled="locked"
                :title="noYield ? '恢复自动算产率' : '粗产物/中间体：不计产率'"
                @click.stop="toggleNoYield"
              >
                {{ noYield ? '不计' : '∅' }}
              </button></span
            >
          </th>
          <th v-if="!multi && showDrEe" class="n">dr / ee</th>
          <th v-if="hasTlcCol" class="res-tlc-th">TLC</th>
          <th />
        </tr>
      </thead>
      <tbody>
        <!-- 一行一个候选：序号 + 条件名 / 质量（填了就自动算产率）/ dr·ee / 备注 -->
        <template v-if="candMode">
          <tr v-for="(c, i) in cands" :key="`c${i}`" class="rt-cand">
            <td class="cand-entry">Entry {{ i + 1 }}</td>
            <td class="cand-what-cell" :title="candLabel ? candLabel(c) : ''">{{ candLabel ? candLabel(c) : '' }}</td>
            <td>
              <input class="n" inputmode="decimal" :value="c.mass ?? ''" placeholder="—" :disabled="locked" @input="onCandMass($event, c, i)" @change="notify()" />
            </td>
            <td>
              <input class="n" inputmode="decimal" :value="c.yield_pct ?? ''" placeholder="—" :disabled="locked" @input="onCandYield($event, c, i)" />
            </td>
            <td v-if="showDrEe">
              <input class="n" :value="c.sel" placeholder="—" :disabled="locked" @input="c.sel = $event.target.value; notify()" @change="notify()" />
            </td>
            <td>
              <input :value="c.note" placeholder="—" :disabled="locked" @input="c.note = $event.target.value; notify()" @change="notify()" />
            </td>
            <td v-if="hasTlcCol && i === 0" class="res-tlc-cell" :rowspan="cands.length">
              <div v-if="refShots.length" class="tlc-mini">
                <button
                  v-for="s2 in refShots"
                  :key="s2.id"
                  type="button"
                  class="tlc-mini-btn"
                  :title="(s2.original_name || 'TLC') + ' · 点开看大图'"
                  @click="openShot(s2)"
                  @contextmenu="tlcThumbMenu($event, s2)"
                >
                  <img :src="'/api/files/' + s2.id" alt="TLC" loading="lazy" />
                </button>
                <button v-if="tlc.length > 1 && !locked" type="button" class="tlc-mini-swap noprint" title="换哪几张挂在结果里" @click.stop="pickShot = true">
                  换
                </button>
              </div>
            </td>
            <td class="del-cell">
              <button v-if="!locked" type="button" class="row-del noprint" title="清空这个候选的结果" @click.stop="clearCand(c, i)"><Icon name="x" :size="10" /></button>
            </td>
          </tr>
        </template>
        <template v-else>
        <tr v-for="r in rows" :key="rowKey(r)">
          <td v-if="multi" class="res-step-cell">{{ r.label }}</td>
          <td>
            <div class="pick-wrap">
              <!-- 化合物小签还在名字左边；它占的是一个**定宽**的槽（`--res-tag-w`），
                   名字因此每行都从同一个位置开始，表头也对齐到这个位置上 -->
              <span v-if="linkedOf(r.rm)" class="prod-link">
                <span
                  class="cmp-tag"
                  :title="linkedOf(r.rm).name"
                  @click="emit('open-compound', linkedOf(r.rm).id)"
                  >{{ linkedOf(r.rm).code || linkedOf(r.rm).name }}</span
                >
                <button v-if="!locked" class="cmp-unlink noprint" title="解除关联" @click.stop="unlink(r)"><Icon name="x" :size="9" /></button>
              </span>
              <span v-else class="prod-slot" />
              <input
                :value="r.rm.product_name"
                :placeholder="multi ? (r.last ? '终产物' : '中间体') : 'C'"
                :disabled="locked"
                @input="r.rm.product_name = $event.target.value; notify()"
                @change="notify()"
              />
              <button
                v-if="!locked && !linkedOf(r.rm)"
                type="button"
                class="pick-btn noprint"
                title="从化合物库选"
                @click="openPicker(r)"
              >
                <Icon name="molecule" :size="12" />
              </button>
            </div>
          </td>
          <td v-if="!multi && showAppear"><input :value="r.rm.appearance" placeholder="白色固体" :disabled="locked" @input="r.rm.appearance = $event.target.value; notify()" @change="notify()" /></td>
          <td><input class="n" inputmode="decimal" :value="r.rm.product_mw ?? ''" placeholder="自动" :disabled="locked" @input="onNumInput($event, r.rm, 'product_mw')" /></td>
          <!-- 原来这里写死了一个 '2.3975' 当占位（不知道哪一版留下的），灰字看着像已经填了质量 -->
          <td><input class="n" inputmode="decimal" :value="r.rm.product_mass ?? ''" :placeholder="multi ? '' : '—'" :disabled="locked" @input="onMassInput($event, r)" @change="afterMass(r)" /></td>
          <td>
            <input
              class="n"
              inputmode="decimal"
              :value="r.last && noYield ? '' : (r.rm.yield_pct ?? '')"
              :placeholder="r.last && noYield ? '—' : multi ? '' : '自动'"
              :disabled="locked || (r.last && noYield)"
              @input="onYieldInput($event, r)"
            />
          </td>
          <td v-if="!multi && showDrEe"><input class="n" :value="r.rm.dr_ee" placeholder="> 20:1" :disabled="locked" @input="r.rm.dr_ee = $event.target.value; notify()" @change="notify()" /></td>
          <td v-if="hasTlcCol" class="res-tlc-cell">
            <div v-if="refShots.length && (r.last || !multi)" class="tlc-mini">
              <button
                v-for="s in refShots"
                :key="s.id"
                type="button"
                class="tlc-mini-btn"
                :title="(s.original_name || 'TLC') + ' · 点开看大图'"
                @click="openShot(s)"
                @contextmenu="tlcThumbMenu($event, s)"
              >
                <img :src="'/api/files/' + s.id" alt="TLC" loading="lazy" />
              </button>
              <button
                v-if="tlc.length > 1 && !locked"
                type="button"
                class="tlc-mini-swap noprint"
                title="换哪几张挂在结果里"
                @click.stop="pickShot = true"
              >
                换
              </button>
            </div>
          </td>
          <td class="del-cell">
            <button v-if="!locked" type="button" class="row-del noprint" title="清空这行结果" @click.stop="clearResult(r)"><Icon name="x" :size="10" /></button>
          </td>
        </tr>
        </template>
      </tbody>
    </table>
    <!-- 多步记录：性状 / 选择性是**最终产物**的属性，挪到表下面一行，别跟每一步的数字挤在一张表里 -->
    <div v-if="multi" class="res-sel res-final">
      <span class="sel-cap">最终产物</span>
      <label class="sel-f">
        <span>性状</span>
        <input :value="model.appearance" placeholder="黄色油状液体" :disabled="locked" @input="model.appearance = $event.target.value; notify()" @change="notify()" />
      </label>
      <label class="sel-f">
        <span>dr / ee</span>
        <input class="n" :value="model.dr_ee" placeholder="> 20:1" :disabled="locked" @input="model.dr_ee = $event.target.value; notify()" @change="notify()" />
      </label>
    </div>
    <!-- 平时**不显示**「理论产量 … g（x mmol）」那一行（用户：「下面这个可以删除吗」）——
         数它本来就在表里（质量 / 产率），这行只是复述。只有**称到的比理论还多**这种异常才冒出来：
         那时候不提醒就会算出一个 >100% 的产率还没人发现。 -->
    <div v-if="info.over" class="res-note warn">理论产量只有 <b>{{ round(info.theo, 4) }} g</b>（{{ round(baseMmol, 3) }} mmol × {{ round(model.product_mw, 2) }}），称到的 {{ round(model.product_mass, 4) }} g 对应 <b>{{ round(info.calc, 1) }}%</b> —— 检查规模 / 产物 MW / 残留溶剂。</div>

    <FilePreview
      v-if="shot"
      :src="shot.src"
      :name="shot.name"
      :exp-id="expId"
      category="tlc"
      @close="shot = null"
      @saved="emit('refresh')"
    />

    <AppModal v-if="pickShot" title="结果区先挂哪张板" confirm-text="就这张" @close="pickShot = false" @confirm="pickShot = false">
      <div class="tlc-pick">
        <button
          v-for="a in tlc"
          :key="a.id"
          type="button"
          class="tlc-pick-opt"
          :class="{ 'is-on': Number(model.tlc_shot_id) === Number(a.id) }"
          @click="chooseShot(a)"
        >
          <img :src="`/api/files/${a.id}`" alt="" loading="lazy" />
          <span>{{ a.original_name || 'TLC' }}</span>
        </button>
      </div>
    </AppModal>

    <AppModal v-if="picking" title="产物是库里的哪个化合物" confirm-text="选它" @close="picking = false" @confirm="applyPick">
      <div class="recipe-list">
        <button
          v-for="c in list"
          :key="c.id"
          type="button"
          class="recipe-opt"
          :class="{ 'is-on': picked === c.id }"
          @click="picked = c.id"
        >
          <span class="recipe-thumb">
            <img v-if="c.structure_id" :src="`/api/compound-files/${c.structure_id}`" alt="" loading="lazy" />
            <Icon v-else name="molecule" :size="14" />
          </span>
          <span class="recipe-code mono">{{ c.code || '—' }}</span>
          <span class="recipe-title">{{ c.name || '（未命名）' }}</span>
          <span class="recipe-meta">{{ c.formula || '' }}{{ c.mw ? ` · ${c.mw}` : '' }}</span>
        </button>
      </div>
      <div class="hint" style="margin-top: 10px">选中后将带入名称与分子量，本实验亦与该化合物建立关联。</div>
    </AppModal>

  </section>
</template>
