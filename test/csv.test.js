/** 表格导出的 CSV / Markdown 小工具（ExpTable / CmpTable 共用）。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { csvCell, mdCell, toCsvText } from '../src/lib/csv.js';

test('csvCell：逗号 / 引号 / 换行才包引号，引号双写', () => {
  assert.equal(csvCell('SJ-2-1'), 'SJ-2-1');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('a\nb'), '"a\nb"');
  assert.equal(csvCell(null), '');
});

test('toCsvText：BOM + 表头 + 每行按列转义，CRLF 换行', () => {
  const out = toCsvText(['编号', '备注'], [['SJ-1', 'a,b'], ['SJ-2', 'x"y']]);
  assert.equal(out, '\uFEFF编号,备注\r\nSJ-1,"a,b"\r\nSJ-2,"x""y"\r\n');
});

test('mdCell：竖线转义', () => {
  assert.equal(mdCell('a|b'), 'a\\|b');
  assert.equal(mdCell(null), '');
});
