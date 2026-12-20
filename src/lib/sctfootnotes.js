/**
 * 筛选表的脚注：`std` = 标准条件 / 基准行的标，`yield` = 产率 · 选择性列的标。
 * 存在 screenings.footnotes 里：{ std:{mark,text}, yield:{mark,text} }；
 * 没存过的部分用内置默认；mark 存空串 = 隐藏那个角标，text 存空串 = 不显示说明。
 */
export const SCT_FN_DEFAULTS = {
  std: { mark: '[a]' },
  yield: { mark: '[b]', text: 'Yields and selectivities are taken from the record entries.' },
};

export function sctFootnotes(saved, grouped = false) {
  const src = saved && typeof saved === 'object' ? saved : {};
  const pick = (k, defaultText) => {
    const raw = src[k] && typeof src[k] === 'object' ? src[k] : {};
    return {
      mark: raw.mark === undefined ? SCT_FN_DEFAULTS[k].mark : String(raw.mark),
      text: raw.text === undefined ? defaultText : String(raw.text),
    };
  };
  const extra = Array.isArray(src.extra)
    ? src.extra
        .filter((e) => e && typeof e === 'object')
        .map((e, i) => ({
          id: e.id ? String(e.id) : `x${i}`,
          mark: e.mark === undefined || e.mark === null ? '' : String(e.mark),
          text: e.text === undefined || e.text === null ? '' : String(e.text),
          row: e.row ? String(e.row) : '',
        }))
    : [];
  return {
    std: pick(
      'std',
      grouped
        ? 'Standard conditions are shown with each group; the variations column lists only what differs from them.'
        : 'Standard conditions are shown above; the variations column lists only what differs from them.'
    ),
    yield: pick('yield', SCT_FN_DEFAULTS.yield.text),
    extra,
  };
}
