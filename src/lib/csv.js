/** 表格导出（CSV / Markdown）的公共小工具：ExpTable / CmpTable 共用。 */

/** 一个 CSV 单元格：带引号 / 逗号 / 换行的值双写引号再包住 */
export function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 导出文件名里的日期：YYYYMMDD */
export function dateStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** 表格导出共用的 BOM + 表头 + 行拼装（CRLF 换行） */
export function toCsvText(head, body) {
  return `\uFEFF${[head.map(csvCell).join(','), ...body.map((row) => row.map(csvCell).join(','))].join('\r\n')}\r\n`;
}

/** Markdown 单元格：竖线转义 */
export function mdCell(v) {
  return String(v ?? '').replace(/\|/g, '\\|');
}
