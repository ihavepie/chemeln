/**
 * 组员行的先后（`src/lib/groupsort.js` 的 `sortMembers`）。
 *
 * 为什么单独测：这个顺序决定「哪条是基准」，中栏卡片堆、卡片墙、记录页书签、
 * 条件筛选的基准行都认它。排错了不报错，只会安静地把基准换成另一条——相对改动整列都跟着错。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { sortMembers } from '../src/lib/groupsort.js';

/** 造一组列表接口那种数据：id + 组里存的顺序 */
const mk = (id, order = '') => ({ id, group_order: order });
const ids = (ms) => ms.map((m) => m.id);

test('没手排过就按创建先后（最早那条当基准）', () => {
  assert.deepEqual(ids(sortMembers([mk(9), mk(3), mk(7)])), [3, 7, 9]);
});

test('手排过就按 order_json 排，跟 id 大小无关', () => {
  assert.deepEqual(ids(sortMembers([mk(3, '[9,7,3]'), mk(7, '[9,7,3]'), mk(9, '[9,7,3]')])), [9, 7, 3]);
});

test('顺序里有一个已经不在组里（换组 / 删了）：剩下的照排，掉队的按创建先后垫后面', () => {
  assert.deepEqual(ids(sortMembers([mk(3, '[7,404]'), mk(5, '[7,404]'), mk(7, '[7,404]')])), [7, 3, 5]);
});

test('顺序里一个都没命中：整组退回创建先后，不用 MAX 顺序乱排', () => {
  assert.deepEqual(ids(sortMembers([mk(8, '[101,102]'), mk(9, '[101,102]')])), [8, 9]);
});

test('坏 JSON 当没存过，不抛', () => {
  assert.deepEqual(ids(sortMembers([mk(2, '[oops'), mk(1, '[oops')])), [1, 2]);
});

test('空数组 / 单条也照常', () => {
  assert.deepEqual(sortMembers([]), []);
  assert.deepEqual(ids(sortMembers([mk(4, '[4]')])), [4]);
});
