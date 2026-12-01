/** 一些 v1 里散落的小工具，集中到这里。 */

import { RXN_TYPES } from './kind.js';

export const STATUSES = ['进行中', '已完成', '部分完成', '失败', '重复'];

/** 小签 / 书签这种窄地方用的状态简称 */
export const STATUS_SHORT = {
  进行中: '进行',
  已完成: '完成',
  部分完成: '部分',
  失败: '失败',
  重复: '重复',
};

export const STATUS_TONE = {
  进行中: 'warn',
  已完成: 'ok',
  部分完成: 'info',
  失败: 'bad',
  重复: 'accent',
};

export const CATEGORY_ORDER = ['scheme', 'tlc', 'literature', 'h1', 'c13', 'nmr_other', 'nmr_raw', 'nmr_pdf', 'hrms', 'ir', 'photo', 'other'];

export const CATEGORY_LABEL = {
  scheme: '反应式',
  tlc: 'TLC 板',
  h1: '¹H NMR',
  c13: '¹³C NMR',
  nmr_other: '其他核磁 · 19F / 31P / 2D',
  nmr_raw: '原始数据 · FID / mnova',
  nmr_pdf: '谱图 PDF',
  hrms: 'HRMS',
  ir: 'IR',
  photo: '实验照片',
  literature: '文献图',
  other: '其他附件',
};

/** 化合物附件分类 */
export const CMP_CAT_ORDER = ['structure', 'tlc', 'h1', 'c13', 'nmr_other', 'nmr_raw', 'nmr_pdf', 'hrms', 'ir', 'photo', 'other'];

export const CMP_CAT_LABEL = {
  structure: '结构式',
  tlc: 'TLC 板',
  h1: '¹H NMR',
  c13: '¹³C NMR',
  nmr_other: '其他核磁 · 19F / 31P / 2D',
  nmr_raw: '原始数据 · FID / mnova',
  nmr_pdf: '谱图 PDF',
  hrms: 'HRMS',
  ir: 'IR',
  photo: '照片',
  other: '其他',
};

/**
 * 化合物的「来源」：不再手选类型（用户说「没必要按类型分类」），改成看它从哪条记录来的：
 * 原料记录 → 原料产物；试反应 → 小反应产物；条件筛选 → 筛选产物；底物扩展 → 扩展产物。
 * 没有来源记录、但类型是「试剂」的，就是试剂库里那些试剂。
 */
export const SOURCE_LABEL = {
  原料: '原料产物',
  试反应: '小反应产物',
  条件筛选: '筛选产物',
  底物扩展: '扩展产物',
};

/**
 * 「来源」那一格的候选（存 `compounds.source_label`；空串 = 跟随来源记录自动算）。
 *
 * 这里是**内置默认**：用户可以自己加 / 删 / 挪，跟「常用选项」同一套
 * （`quickFull:source`，设置页 › 07 常用选项里也有同一行），所以这个数组只是初始的那几条。
 * 顺序按用户的说法：先原料，再产物，底物 / 试剂往后排。
 */
export const SOURCE_PRESETS = ['原料', '产物', '底物', '试剂', '配体', '催化剂', '中间体', '标准品'];
/** 老数据存的是「记录类型」（试反应 / 条件筛选 / 底物扩展），显示时补成「…产物」 */
const LEGACY_SOURCE = { 试反应: '小反应产物', 条件筛选: '筛选产物', 底物扩展: '扩展产物' };
export const compoundSourceLabel = (c) => {
  if (!c) return '';
  // 手选优先：选了就按选的显示（新值是自由文字，老值是记录类型，映射一下）
  const own = String(c.source_label || '').trim();
  if (own) return LEGACY_SOURCE[own] || own;
  const k = String(c.source_kind || (c.standardExp && c.standardExp.kind) || '').trim();
  if (k) return SOURCE_LABEL[k] || `${k}产物`;
  if (String(c.kind || '').trim() === '试剂') return '试剂';
  return '';
};

// （化合物的「类型」已撤：不再手选，改成按来源记录标「原料产物 / 小反应产物…」，
//   见上面的 compoundSourceLabel。`compounds.kind` 这一列还留着，只是界面上不编辑、不分组了。）

export const isImageName = (name) => /\.(png|jpe?g|gif|webp|svg|bmp|heic)$/i.test(String(name || ''));

export const fmtSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
};

export const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const todayISO = () => {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** 「已保存 12:34」—— v1 在保存状态里带时间 */
export const savedLabel = () =>
  `已保存 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;

/** 按文件名猜附件分类（和 v1 同一套规则） */
export function guessCategory(name) {
  const n = String(name || '');
  const has = (re) => re.test(n);
  if (has(/\.mnova$/i)) return 'nmr_raw';
  if (has(/(^|[/_\s.-])(fid|acqus|pdata|ser)([/_\s.-]|$)/i)) return 'nmr_raw';
  if (has(/(^|[/_\s.-])(13c|13cnmr)([/_\s.-]|$)/i)) return 'c13';
  if (has(/(^|[/_\s.-])(1h|1hnmr|proton)([/_\s.-]|$)/i)) return 'h1';
  if (has(/(^|[/_\s.-])(19f|31p|cosy|hsqc|hmbc|noesy|2d)([/_\s.-]|$)/i)) return 'nmr_other';
  if (has(/\.(dx|jdx|jcamp|jdf)$/i)) return 'nmr_other';
  if (has(/tlc/i)) return 'tlc';
  if (has(/scheme|reaction|rxn/i)) return 'scheme';
  if (has(/\.pdf$/i)) return 'nmr_pdf';
  if (has(/hrms|\bms\b/i)) return 'hrms';
  if (has(/\bir\b|\.spa$/i)) return 'ir';
  if (has(/\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i)) return 'photo';
  return 'other';
}

export function guessCmpCategory(name) {
  const g = guessCategory(name);
  return g === 'scheme' ? 'structure' : g;
}

/** 条件栏的快速选择值（和 v1 一致） */
export const QUICK = {
  'f-solvent': ['THF', 'Et₂O', 'DCM', 'DMF', 'DMSO', 'MeCN', '甲苯', '1,4-dioxane', 'MeOH', 'H₂O', 'AcOH', '丙酮'],
  'f-concentration': ['0.05 M', '0.1 M', '0.2 M', '0.3 M', '0.5 M', '0.8 M', '1.0 M', '2.0 M'],
  'f-temperature': ['−78 ℃', '−40 ℃', '−20 ℃', '−10 ℃', '0 ℃', 'rt', '25 ℃', '40 ℃', '60 ℃', '80 ℃', '100 ℃', '120 ℃', '回流'],
  // 时间要在轮盘上「一档一档」转，顺序必须是从短到长（30 min 别掉在 24 h 后面）
  'f-duration': ['30 min', '1 h', '2 h', '3 h', '4 h', '6 h', '8 h', '12 h', '16 h', '20 h', '24 h', '过夜', '36 h', '48 h'],
  'f-atmosphere': ['N₂', 'Ar', '空气', '手套箱', 'N₂ 封管', 'N₂ 双排管', 'Ar Schlenk'],
  'f-apparatus': ['圆底烧瓶', '封管', 'Schlenk 管', '耐压瓶', '微波反应器', '光反应器', '连续流', '手套箱内'],
  'f-light': ['365 nm', '395 nm', '蓝光 450 nm', '绿光 520 nm', '白光', '日光灯', '太阳光'],
  // 反应类型（记录页右上那个小格）的候选：内置那几条在 lib/kind.js 的 RXN_TYPES 里，
  // 设置页可以自己加 / 删 / 挪，走的是同一套 `quick:rxn_type` / `quickFull:rxn_type`
  'f-rxn_type': RXN_TYPES,
  // TLC 那格「展开剂 / 显色方式」的候选：只放常见的展开剂本身，显色方式自己往后敲
  // （存 `quick:tlc_note` / `quickFull:tlc_note`，设置页常用选项里能自己加 / 删 / 挪）
  'f-source': SOURCE_PRESETS,
  'f-tlc_note': [
    'PE:EA = 10:1',
    'PE:EA = 5:1',
    'PE:EA = 3:1',
    'PE:EA = 2:1',
    'PE:EA = 1:1',
    'PE:Et₂O = 4:1',
    'DCM:MeOH = 20:1',
    'DCM:MeOH = 10:1',
    'EA:MeOH = 10:1',
    '纯 PE',
  ],
};

/** TLC 判断（小反应筛条件时的第一层结果，排在产率前面）：顺序 = 从「反应得好」到「没反应」 */
export const TLC_VERDICTS = ['原料消失', '部分转化', '有新点', '明显副点', '没反应'];
