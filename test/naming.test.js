/**
 * 附件自动命名（`server/lib/naming.js`）。
 * 用户自己有一套记录命名法（`SJ-2-6` + `PhC3C-Pd-[+eqB]`），谱图 / TLC / 照片跟着这套走，
 * 这里钉住三件事：标题原样保留（方括号和加号都不许被吃掉）、空标题要降级、撞名往后排。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import naming from '../server/lib/naming.js';

const { autoAttachName, dedupeName } = naming;

test('核磁：编号_标题_类型，扩展名保留', () => {
  assert.equal(
    autoAttachName({ code: 'SJ-2-6', title: 'PhC3C-Pd-[+eqB]', category: 'h1', filename: '1H.dx' }),
    'SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx'
  );
  assert.equal(
    autoAttachName({ code: 'SJ-2-6', title: 'PhC3C-Pd-[+eqB]', category: 'c13', filename: 'fid.esp' }),
    'SJ-2-6_PhC3C-Pd-[+eqB]_13C.esp'
  );
});

test('方括号、加号、等号都要留着（跟记录标题一模一样）', () => {
  const n = autoAttachName({ code: 'SJ-2-17', title: 'PhC3C-Pd-[rROH]', category: 'tlc', filename: 'a.png' });
  assert.equal(n, 'SJ-2-17_PhC3C-Pd-[rROH]_TLC.png');
  const m = autoAttachName({ code: 'SJ-2-15', title: 'Bn-Pd-[rCat&L]', category: 'photo', filename: 'b.jpg' });
  assert.equal(m, 'SJ-2-15_Bn-Pd-[rCat&L]_Photo.jpg');
});

test('标题里有空格 → 连字符；路径字符 → 连字符', () => {
  assert.equal(
    autoAttachName({ code: 'SJ-2-1', title: 'A to C', category: 'nmr_raw', filename: 'raw' }),
    'SJ-2-1_A-to-C_FID'
  );
  assert.equal(
    autoAttachName({ code: 'SJ-2-3', title: 'a/b:c', category: 'ir', filename: 'x.txt' }),
    'SJ-2-3_a-b-c_IR.txt'
  );
});

test('标题空着就省略中间那段（不能留两个下划线）', () => {
  assert.equal(autoAttachName({ code: 'SJ-2-16', category: 'h1', filename: 'a.dx' }), 'SJ-2-16_1H.dx');
  assert.equal(autoAttachName({ code: 'SJ-2-16', title: '   ', category: 'h1', filename: 'a.dx' }), 'SJ-2-16_1H.dx');
});

test('化合物走同一套（用化合物名当中间那段）', () => {
  assert.equal(
    autoAttachName({ code: 'C', title: '苄基环丁烷醇', category: 'h1', filename: 'sp.dx' }),
    'C_苄基环丁烷醇_1H.dx'
  );
});

test('结构式 / 不认识的类别不改名', () => {
  assert.equal(autoAttachName({ code: 'C', title: '苄基环丁烷醇', category: 'structure', filename: '结构式.svg' }), null);
  assert.equal(autoAttachName({ code: 'C', category: 'whatever', filename: 'a.bin' }), null);
});

test('撞名往后排：-2、-3', () => {
  const used = new Set(['SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx']);
  assert.equal(dedupeName('SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx', used), 'SJ-2-6_PhC3C-Pd-[+eqB]_1H-2.dx');
  used.add('SJ-2-6_PhC3C-Pd-[+eqB]_1H-2.dx');
  assert.equal(dedupeName('SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx', used), 'SJ-2-6_PhC3C-Pd-[+eqB]_1H-3.dx');
  assert.equal(dedupeName('新名字.dx', used), '新名字.dx');
});

test('太长要截断，但扩展名不能丢', () => {
  const n = autoAttachName({ code: 'SJ-2-6', title: '标'.repeat(200), category: 'h1', filename: 'a.dx' });
  assert.ok(n.length <= 120);
  assert.ok(n.endsWith('.dx'));
});
