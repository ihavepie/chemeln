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

test('放大时溶剂多倒一点（每 mmol 漂 1/3 以内）也不算改条件', () => {
  // 2 mL/0.2 mmol → 400 mL/30 mmol：每 mmol 10 mL → 13.3 mL，漂 25%
  assert.deepEqual(listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 30, ul: 400000 })), []);
});

test('放大时**有意稀释一倍**（溶剂翻倍 → 浓度减半）要算改条件，写成「浓度 旧 → 新」', () => {
  const out = listDiff(mk({ mmol: 0.2, ul: 2000 }), mk({ mmol: 30, ul: 600000 }));
  assert.equal(out.length, 1);
  assert.match(out[0], /dioxane/);
  assert.match(out[0], /0\.1 M → 0\.05 M/);
});

test('实际案例：15.5 mmol/25 mL → 30 mmol/30 mL（放大时少加了溶剂，浓度变了）要报', () => {
  const out = listDiff(mk({ mmol: 15.5, ul: 25000, solventName: 'DCM' }), mk({ mmol: 30, ul: 30000, solventName: 'DCM' }));
  assert.deepEqual(out, ['DCM 0.62 M → 1.0 M']);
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

test('放大 / 缩小自动识别：1.9 倍以上才算，系数取整到 0.5', () => {
  assert.equal(scaleOf(15.5, 30).text, '放大 ×2');      // 1.94×，本来就是奔两倍去的
  assert.equal(scaleOf(0.2, 30).text, '放大 ×150');
  assert.equal(scaleOf(30, 15.5).text, '缩小 ×2');
  assert.equal(scaleOf(0.2, 0.4).text, '放大 ×2');
  // 太小的变动不算放大缩小，只给 mmol
  assert.equal(scaleOf(0.2, 0.25).text, '0.2 → 0.25 mmol');
  assert.equal(scaleOf(0.2, 0.25).dir, '');
  // 规模没变 / 缺一边 → null
  assert.equal(scaleOf(0.2, 0.2), null);
  assert.equal(scaleOf(null, 30), null);
});
