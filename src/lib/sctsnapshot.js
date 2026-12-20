/**
 * 把一张筛选表拼成一块「能当素材放到排版板上」的 HTML（交给 /api/snapshot/png 出图）。
 * 取数与 ScreeningTable 同源：screeningSections / autoValue / sctFootnotes，
 * 所以基准、分组、文字产率（ND/NR/Trace）、脚注都和表里一致。
 */
import { screeningSections, autoValue } from './sctfields.js';
import { sctFootnotes } from './sctfootnotes.js';
import { entryLetter } from './entryname.js';

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const EN_LABEL = {
  variation: 'Variations from the standard conditions',
  temperature: 'Temperature',
  solvent: 'Solvent',
  duration: 'Time',
  atmosphere: 'Atmosphere',
  addition: 'Additive',
  reagent: 'Reagents',
  yield: 'Yield',
  sel: 'Selectivity',
  product: 'Product',
  substrates: 'Substrate',
  appearance: 'Appearance',
  tlc_note: 'TLC',
  conclusion: 'Conclusion',
  notes: 'Notes',
  date: 'Date',
};
const unitOf = (f) => (f.source === 'yield' || f.source === 'sel' ? '%' : '');
const labelOf = (f) => (f.labelCustom ? f.label : EN_LABEL[f.source] || f.label || f.key);
const isManual = (f) => !f.source || f.source === 'manual';

function cellValue(f, r, sec) {
  if (isManual(f)) {
    const v = r.cells?.[f.key] || '';
    return unitOf(f) && typeof v === 'string' ? v.replace(/\s*%\s*$/, '') : v;
  }
  const br = sec.baseRow;
  if (f.source === 'yield' && r.cells?.[f.key]) return String(r.cells[f.key]);
  if (f.source === 'variation' && !br) return '';
  const v = autoValue(f.source, r.exp, br?.exp || null, r.cond_value, br?.cond_value ?? null);
  if (f.source === 'variation') {
    if (!v || v === 'none' || v === 'same') return '—';
    return String(v).split(/\s+·\s+/).filter(Boolean).join(' / ');
  }
  if (unitOf(f) && typeof v === 'string') return v.replace(/\s*%\s*$/, '');
  return v;
}

export function screeningSnapshotHtml(d, schemes = {}) {
  const s = d?.screening || {};
  const rows = Array.isArray(d?.rows) ? d.rows : [];
  const sections = screeningSections(s, rows);
  const grouped = sections.length > 1;
  const hasBase = sections.some((sec) => !!sec.baseRow);
  const allFields = Array.isArray(s.vars) ? s.vars : [];
  const fields = hasBase ? allFields : allFields.filter((f) => f.source !== 'variation');
  const fn = sctFootnotes(s.footnotes, grouped);
  const nCols = 2 + fields.length;
  const hasUnit = allFields.some((f) => unitOf(f));
  const hasStd = Object.values(schemes || {}).some(Boolean);
  const showStd = hasStd && !!fn.std.text;
  const showYield = hasUnit && !!fn.yield.text;

  const extrasByRow = new Map();
  for (const x of fn.extra) {
    if (!x.row) continue;
    if (!extrasByRow.has(x.row)) extrasByRow.set(x.row, []);
    extrasByRow.get(x.row).push(x);
  }
  const rowKey = (r) => `${r.exp_id}:${r.cond ?? ''}`;

  const head = () =>
    '<tr class="subhead"><th class="no">Entry</th><th class="code">Code</th>' +
    fields
      .map(
        (f) =>
          `<th>${esc(labelOf(f))}${unitOf(f) ? ` [${unitOf(f)}]` : ''}${
            showYield && fn.yield.mark ? `<sup class="thfn">${esc(fn.yield.mark)}</sup>` : ''
          }${isManual(f) ? ' <span class="src">manual</span>' : ''}</th>`
      )
      .join('') +
    '</tr>';

  let body = '';
  sections.forEach((sec, si) => {
    if (grouped) {
      body += `<tr class="grp"><td colspan="${nCols}">${esc(String(sec.title || '').trim() || entryLetter(si).toUpperCase())}</td></tr>`;
    }
    if (schemes[sec.key]) {
      body += `<tr class="scheme"><td colspan="${nCols}"><img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(schemes[sec.key])}" alt=""></td></tr>`;
    }
    body += head();
    for (const r of sec.rows) {
      const marks = [];
      if (sec.baseRow === r && showStd && fn.std.mark) marks.push(fn.std.mark);
      for (const x of extrasByRow.get(rowKey(r)) || []) if (x.mark) marks.push(x.mark);
      const no = rows.indexOf(r) + 1;
      const code = r.exp?.code || `#${r.exp_id ?? '?'}`;
      const condLabel = String(r.cond_value?.label || '').trim();
      const title = String(r.exp?.title || '').trim();
      const cells = fields
        .map((f) => {
          const val = cellValue(f, r, sec);
          const txt = val === '' || val === null || val === undefined ? '—' : String(val);
          return `<td class="${f.source === 'variation' ? 'var' : f.source === 'yield' || f.source === 'sel' ? 'num' : ''}">${esc(txt)}</td>`;
        })
        .join('');
      body += `<tr><td class="no">${no}${marks.length ? `<sup>${esc(marks.join(''))}</sup>` : ''}</td><td class="code"><span class="ct">${esc(code)}${condLabel ? ` · ${esc(condLabel)}` : ''}</span>${title ? `<span class="ttl">${esc(title)}</span>` : ''}</td>${cells}</tr>`;
    }
  });

  const notes = [];
  if (showStd) notes.push(`<span><sup>${esc(fn.std.mark)}</sup> ${esc(fn.std.text)}</span>`);
  if (showYield) notes.push(`<span><sup>${esc(fn.yield.mark)}</sup> ${esc(fn.yield.text)}</span>`);
  for (const x of fn.extra) if (x.text || x.mark) notes.push(`<span><sup>${esc(x.mark)}</sup> ${esc(x.text)}</span>`);

  return (
    `<div class="sctsnap"><div class="sctsnap-h">${esc(s.title || '未命名条件筛选')}</div>` +
    `<table><tbody>${body}</tbody></table>` +
    (notes.length ? `<div class="sctsnap-notes">${notes.join('')}</div>` : '') +
    `</div>`
  );
}

export const SCT_SNAP_CSS = `
html, body { margin: 0; padding: 0; background: #fff; }
.sctsnap { padding: 15px 20px 16px; background: #fff; color: #17181a;
  font-family: "Times New Roman", Times, "Songti SC", STSong, serif; }
.sctsnap-h { margin: 0 0 9px; font-family: "Iowan Old Style", Georgia, "Songti SC", serif;
  font-size: 22px; font-weight: 500; letter-spacing: -0.02em; }
.sctsnap table { width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 1.25;
  font-variant-numeric: tabular-nums; }
.sctsnap th { padding: 6px 8px; font-size: 12.5px; font-weight: 700; text-align: center;
  border-top: 1px solid #5c5b57; border-bottom: 2.5px solid #17181a; white-space: nowrap; }
.sctsnap td { padding: 5px 8px; text-align: center; vertical-align: middle; }
.sctsnap td.var { text-align: left; }
.sctsnap td.code { text-align: left; white-space: nowrap; }
.sctsnap td.code .ttl { margin-left: 7px; color: #77736b; font-size: 11.5px; }
.sctsnap .thfn { margin-left: 2px; font-size: 8px; font-weight: 600; }
.sctsnap .src { margin-left: 3px; font-size: 8px; font-weight: 400; color: #8d8b84; letter-spacing: 0.02em; }
.sctsnap tbody > tr.grp:first-child td { border-top: 0; }
.sctsnap tr.subhead th { border-top: 1px solid #5c5b57; border-bottom: 2.5px solid #17181a; }
.sctsnap td.no { white-space: nowrap; }
.sctsnap td sup { font-size: 8px; margin-left: 1px; }
.sctsnap tr.grp td { padding-top: 9px; padding-bottom: 2px; text-align: left;
  font-weight: 700; font-style: italic; border-top: 1px solid #5c5b57; }
.sctsnap tbody tr:last-child td { border-bottom: 2.5px solid #17181a; }
.sctsnap tr.scheme td { padding: 4px 0 2px; border: 0; text-align: center; }
.sctsnap tr.scheme img { display: block; max-width: 82%; max-height: 110px; width: auto; height: auto; margin: 0 auto; }
.sctsnap-notes { margin-top: 8px; color: #5c5b57; font-size: 10.5px; line-height: 1.55; }
.sctsnap-notes span { display: inline; margin-right: 16px; }
.sctsnap-notes sup { font-size: 8px; font-weight: 600; }
`;

/** 悬浮预览用：去掉 html/body reset，别把 app 的 body 样式改了 */
export const SCT_SNAP_PREVIEW_CSS = SCT_SNAP_CSS.slice(SCT_SNAP_CSS.indexOf('.sctsnap {'));
