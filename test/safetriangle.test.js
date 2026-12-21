/** 右键子菜单的安全三角：点在三角形里 → 子菜单不关。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { insideTriangle } from '../src/lib/safetriangle.js';

const tri = (x, y) => insideTriangle(x, y, 10, 10, 100, 0, 100, 80);

test('三角形内部和边上算在走廊里', () => {
  assert.equal(tri(50, 35), true);
  assert.equal(tri(60, 15), true);
  assert.equal(tri(100, 40), true);   // 子菜单那条边
  assert.equal(tri(10, 10), true);   // 顶点
});

test('三角形外不算', () => {
  assert.equal(tri(100, -1), false);
  assert.equal(tri(100, 81), false);
  assert.equal(tri(8, 10), false);
  assert.equal(tri(50, 2), false);
});
