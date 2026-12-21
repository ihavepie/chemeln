/**
 * 条件筛选表的英文列名与字段小工具。
 * 三线表（ScreeningTable）和排到板上的快照（lib/sctsnapshot.js）共用，
 * 别各写一份——以前两边各有一份 EN_LABEL，改一处另一处会漏。
 */
export const EN_LABEL = {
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

export const labelOf = (f) => (f.labelCustom ? f.label : EN_LABEL[f.source] || f.label || f.key);
export const isManual = (f) => !f.source || f.source === 'manual';
/** 文献表的表头带单位（`Yield (%)`）；只有明确是百分比的来源才标，别的列不猜 */
export const unitOf = (f) => (f.source === 'yield' || f.source === 'sel' ? '%' : '');
