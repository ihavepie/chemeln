/**
 * 平行组里「这条相对基准改了什么」（`src/lib/expDiff.js` 的 `listDiff`）。
 *
 * 为什么单独测：这一串文字直接显示在组员行 / 筛选清单上，判错了不会报错，
 * 只会安静地把「放大规模」写成「改了条件」，或者把真改动漏掉。
 * 重点是**放大规模**这件事：溶剂按比例跟着加是正常的，不能算改条件。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { listDiff, scaleOf } from '../src/lib/expDiff.js';

/** 造一条「列表接口里那种」数据：规模 + 投料表签名（角色:名字:当量:浓度:用量） */
const mk = ({ mmol = 0.2, solvent = 'dioxane', ul = 2000, eq = '1', solventName = 'dioxane' } = {}) => ({
  base_mmol: mmol,
  reagent_sig: `底物:X:${eq}::|溶剂:${solventName}:::${ul}`,
});

test('等比放大：溶剂跟着加，不算改条件（只留规模注）', () => {
  assert.deepEqual(listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 30, ul: 300000 })), []);
});

test('放大时溶剂多倒一点也不算改条件', () => {
  // 2 mL/0.2 mmol → 400 mL/30 mmol：每 mmol 10 mL → 13.3 mL，漂 25%
  assert.deepEqual(listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 30, ul: 400000 })), []);
});

test('放大时溶剂怎么变都不算改条件（只由「放大 ×N」那颗小注表达）', () => {
  // 溶剂翻倍（浓度减半）
  assert.deepEqual(listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 30, ul: 600000 })), []);
  // 实际案例：15.5 mmol/25 mL → 30 mmol/30 mL（少加了溶剂，浓度 0.62 → 1.0 M）
  assert.deepEqual(
    listDiff(mk({ mmol: 15.5, ul: 25000, solventName: 'DCM' }), mk({ mmol: 30, ul: 30000, solventName: 'DCM' })),
    []
  );
});

test('规模没变时改溶剂，就是实打实的改条件（写绝对体积）', () => {
  assert.deepEqual(listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 0.2, ul: 4000 })), ['dioxane 2 mL → 4 mL']);
});

test('当量变化永远算改条件（跟规模无关）', () => {
  assert.deepEqual(listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 30, ul: 300000, eq: '1.5' })), ['X 1.0 eq → 1.5 eq']);
});

test('没有规模信息时退回比绝对体积（不会把改动吞掉）', () => {
  const base = { base_mmol: null, reagent_sig: '底物:X:1.0::|溶剂:dioxane:::2000' };
  const cur = { base_mmol: null, reagent_sig: '底物:X:1.0::|溶剂:dioxane:::3000' };
  assert.deepEqual(listDiff(base, cur), ['dioxane 2 mL → 3 mL']);
});

test('放大 / 缩小自动识别：1.9 倍以上才算，胶囊上只写「放大 / 缩小」', () => {
  assert.equal(scaleOf(15.5, 30).text, '放大');      // 1.94×，本来就是奔两倍去的
  assert.equal(scaleOf(15.5, 30).factor, '2');       // 倍数只放在悬停提示里
  assert.equal(scaleOf(0.2, 30).text, '放大');
  assert.equal(scaleOf(0.2, 30).factor, '150');
  assert.equal(scaleOf(30, 15.5).text, '缩小');
  assert.equal(scaleOf(0.2, 0.4).text, '放大');
  // 太小的变动不算放大缩小，只给 mmol
  assert.equal(scaleOf(0.2, 0.25).text, '0.2 → 0.25 mmol');
  assert.equal(scaleOf(0.2, 0.25).dir, '');
  // 规模没变 / 缺一边 → null
  assert.equal(scaleOf(0.2, 0.2), null);
  assert.equal(scaleOf(null, 30), null);
});

/* ---- 变量行（`[A]` / `[L]`）：以前只写一个占位符，现在写「换添加剂 3 个」 ---- */

const varSig = (name, eq = '2') => `底物:X:1::|添加剂:${name}:${eq}::41.5|溶剂:dioxane:::2000`;

test('变量行：写成「换添加剂 N 个」，不再光秃秃一个 `[A]`', () => {
  const base = { base_mmol: 0.2, reagent_sig: varSig('HFIP') };
  const cur = { base_mmol: 0.2, cond_count: 3, reagent_sig: varSig('[A]') };
  assert.deepEqual(listDiff(base, cur), ['换添加剂 3 个']);
});

test('变量行：只有一个候选就不写个数', () => {
  const base = { base_mmol: 0.2, reagent_sig: varSig('HFIP') };
  const cur = { base_mmol: 0.2, cond_count: 1, reagent_sig: varSig('[A]') };
  assert.deepEqual(listDiff(base, cur), ['换添加剂']);
});

test('变量行：当量也变了才带上新当量', () => {
  const base = { base_mmol: 0.2, reagent_sig: varSig('HFIP', '2') };
  const cur = { base_mmol: 0.2, cond_count: 3, reagent_sig: varSig('[A]', '3') };
  assert.deepEqual(listDiff(base, cur), ['换添加剂 3 个 3.0 eq']);
});

test('反向：基准那格在筛、这条固定成某个试剂 → 写「固定添加剂 HFIP」', () => {
  const base = { base_mmol: 0.2, reagent_sig: varSig('[A]') };
  const cur = { base_mmol: 0.2, reagent_sig: varSig('HFIP') };
  assert.deepEqual(listDiff(base, cur), ['固定添加剂 HFIP']);
});
