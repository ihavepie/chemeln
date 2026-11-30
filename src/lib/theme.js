/**
 * 外观「配色」：只换几个 CSS 变量（强调色三件套 + 三档「选中 / hover」的浅色），不动任何版式。
 *
 * 为什么这么做：整站的强调色、当前条底色、虚线圈、编号颜色都是同一族。改主题 = 在 `:root` 上覆写
 * 这几个变量，样式表一行都不用动；`data-theme` 属性留着给将来需要单独微调的规则用。
 *
 * 三档浅色是同一支颜色往下兑白，只是浓度不同（用户要「选中和 hover 都跟着主题走」）：
 *   `selCardBg` 最淡  —— 卡片墙 / 面子卡 / 列表卡片的「当前条」（外面还有一圈强调色虚线在标）
 *   `hovBg`     中间  —— 组员行 hover
 *   `selBg`     最浓  —— 组员行的「当前那条」（没有虚线，全靠底色说话）
 * 默认那套（赭红）兑的是 `#f7ece5`，出来的三档就是用户挑过的那版暖色。
 *
 * 存在 uiprefs 的 `theme`（跟着 data/ 备份与别的设备一起走，见 `src/lib/uiprefs.js`）。
 */
export const THEMES = [
  {
    key: 'ochre',
    name: '赭红（默认）',
    accent: '#a8471f',
    accentInk: '#7c3315',
    accentSoft: '#f7ece5',
    selCardBg: '#fdfaf8',
    hovBg: '#f9f1ec',
    selBg: '#f7ece5',
  },
  {
    key: 'moss',
    name: '苔绿',
    accent: '#3f6b4a',
    accentInk: '#2f5138',
    accentSoft: '#eaf1ec',
    selCardBg: '#fafcfa',
    hovBg: '#eff4f1',
    selBg: '#eaf1ec',
  },
  {
    key: 'indigo',
    name: '黛蓝',
    accent: '#2f5170',
    accentInk: '#243f57',
    accentSoft: '#e9eff4',
    selCardBg: '#fafbfc',
    hovBg: '#eef3f7',
    selBg: '#e9eff4',
  },
  {
    key: 'plum',
    name: '藕紫',
    accent: '#6a3f63',
    accentInk: '#52304c',
    accentSoft: '#f2eaf0',
    selCardBg: '#fcfafb',
    hovBg: '#f5eff4',
    selBg: '#f2eaf0',
  },
  {
    key: 'slate',
    name: '墨灰',
    accent: '#4a4a46',
    accentInk: '#383835',
    accentSoft: '#eeedea',
    selCardBg: '#fbfafa',
    hovBg: '#f2f2ef',
    selBg: '#eeedea',
  },
  {
    key: 'clay',
    name: '砂金',
    accent: '#7d5a1e',
    accentInk: '#5f4416',
    accentSoft: '#f5efe0',
    selCardBg: '#fcfbf7',
    hovBg: '#f8f3e8',
    selBg: '#f5efe0',
  },
];

export const DEFAULT_THEME = 'ochre';

export const themeOf = (key) => THEMES.find((t) => t.key === key) || THEMES[0];

/** 把一套配色写到 `:root` 上（只覆盖这几个变量） */
export function applyTheme(key) {
  const t = themeOf(key);
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  if (!root) return t;
  root.setAttribute('data-theme', t.key);
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--accent-ink', t.accentInk);
  root.style.setProperty('--accent-soft', t.accentSoft);
  // 三档浅色：卡片当前条最淡、组员行 hover 中间、组员行当前那条最浓
  root.style.setProperty('--sel-card-bg', t.selCardBg || t.accentSoft);
  root.style.setProperty('--hov-bg', t.hovBg || t.accentSoft);
  root.style.setProperty('--sel-bg', t.selBg || t.accentSoft);
  return t;
}
