/**
 * 外观「配色」：只换几个 CSS 变量（强调色三件套 + 选中底的浅色），不动任何版式。
 *
 * 为什么这么做：整站的强调色、当前条底色、虚线圈、编号颜色都是同一族（`--accent` / `--accent-ink` /
 * `--accent-soft` + 两档很浅的「选中底」）。改主题 = 在 `:root` 上覆写这几个变量，
 * 样式表一行都不用动；`data-theme` 属性留着给将来需要单独微调的规则用。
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
    // 默认选中底保持用户已经认可的那档「极浅冷绿」
    selBg: '#f4f8f4',
    selBgHover: '#eef5ef',
    hovBg: '#f7ece5',
  },
  {
    key: 'moss',
    name: '苔绿',
    accent: '#3f6b4a',
    accentInk: '#2f5138',
    accentSoft: '#eaf1ec',
    selBg: '#eef5ef',
    selBgHover: '#e6f0e8',
    hovBg: '#eaf1ec',
  },
  {
    key: 'indigo',
    name: '黛蓝',
    accent: '#2f5170',
    accentInk: '#243f57',
    accentSoft: '#e9eff4',
    selBg: '#eef2f7',
    selBgHover: '#e5ebf3',
    hovBg: '#e9eff4',
  },
  {
    key: 'plum',
    name: '藕紫',
    accent: '#6a3f63',
    accentInk: '#52304c',
    accentSoft: '#f2eaf0',
    selBg: '#f4eff4',
    selBgHover: '#ede5ee',
    hovBg: '#f2eaf0',
  },
  {
    key: 'slate',
    name: '墨灰',
    accent: '#4a4a46',
    accentInk: '#383835',
    accentSoft: '#eeedea',
    selBg: '#f1f0ed',
    selBgHover: '#eae9e5',
    hovBg: '#eeedea',
  },
  {
    key: 'clay',
    name: '砂金',
    accent: '#7d5a1e',
    accentInk: '#5f4416',
    accentSoft: '#f5efe0',
    selBg: '#f7f2e6',
    selBgHover: '#f1ebdb',
    hovBg: '#f5efe0',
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
  root.style.setProperty('--sel-bg', t.selBg);
  root.style.setProperty('--sel-bg-hover', t.selBgHover);
  // 组员行 hover：用该套的浅强调色（偏暖的那档，用户：hover 只想要偏橙的暖色，不要绿、也不要灰）
  root.style.setProperty('--hov-bg', t.hovBg || t.accentSoft);
  return t;
}
