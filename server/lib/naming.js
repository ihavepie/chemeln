'use strict';

/**
 * 附件自动命名（纯函数，能单测）。
 *
 * 为什么要有这个文件：用户的记录标题本身就是一套命名规律（`<底物>-<金属>-[<变体>]`，原料线是 `<A> to <B>`），
 * 谱图 / TLC / 照片这些文件如果还叫 `粘贴-1794654086943-1.png`，翻文件夹的时候根本认不出是哪条反应。
 * 所以新上传的附件按「命名规则」起名，默认那条就是：
 *
 *   {code}_{title}_{type}  →  SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx
 *                             SJ-2-6_PhC3C-Pd-[+eqB]_FID        （原始数据是个文件夹，没有扩展名）
 *                             SJ-2-17_PhC3C-Pd-[rROH]_TLC-2.png （同一类型第二个往后排 -2）
 *                             SJ-2-14_苯基丙炔醇_13C.dx          （标题空着就省略中间那段）
 *
 * **规则可以在设置里改 / 加**（设置 › 数据与备份 › 附件命名，存 settings 的 `attnamingRules`）：
 * 一份有序的规则表，每条 = 「模板 + 适用范围」；按顺序找第一条适用当前类别的，找不到就用默认模板。
 * 模板里的占位符：
 *   `{code}` 记录编号 / 化合物编号   `{title}` 标题 / 化合物名   `{type}` 类型后缀（1H / 13C / TLC…）
 *   `{cat}`  类别 key（h1 / c13 / tlc…）  `{date}` 当天日期 YYYY-MM-DD
 *   `{n}`    同一类别里的第几张（1、2、3…）  `{name}` 原始文件名（不含扩展名）
 *
 * 只影响「显示 / 下载用的名字」（`original_name`），磁盘上的真实文件名仍然是 `<id>__<名字>`，
 * 换规则不会动已存在的文件；结构式图（`structure`）不参与，它有自己的固定用法。
 */

/** 类别 → 文件名里的类型后缀（跟 `src/lib/ui.js` 的 CATEGORY_LABEL 一一对应，只是写短） */
const CAT_SUFFIX = {
  h1: '1H',
  c13: '13C',
  nmr_other: 'NMR',
  nmr_raw: 'FID',
  nmr_pdf: 'NMR',
  hrms: 'HRMS',
  ir: 'IR',
  tlc: 'TLC',
  scheme: 'Scheme',
  literature: 'Lit',
  photo: 'Photo',
  other: 'File',
};

/** 这些类别不自动改名（结构式图有固定文件名，改名会让「当前结构式」的查找逻辑变脆） */
const SKIP_CATS = new Set(['structure']);

/** 模板里认识的占位符（设置页照着这个列表显示说明） */
const TOKENS = ['code', 'title', 'type', 'cat', 'date', 'n', 'name'];

const DEFAULT_TEMPLATE = '{code}_{title}_{type}';
/** 内置的那一条规则：全部类别都用它（用户改过 `attnamingRules` 之后就以设置里的为准） */
const DEFAULT_RULES = [{ name: '默认', template: DEFAULT_TEMPLATE, categories: [] }];

const MAX_LEN = 120;
const MAX_RULES = 8;

/** 一段名字里不能有的字符 → `-`；空白收成一个 `-`（`A to C` → `A-to-C`） */
function cleanSeg(text) {
  return String(text || '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

function splitExt(filename, isDir) {
  if (isDir) return { base: String(filename || ''), ext: '' };
  const name = String(filename || '');
  const m = name.match(/^(.*?)(\.[A-Za-z0-9]{1,8})$/);
  if (!m) return { base: name, ext: '' };
  return { base: m[1], ext: m[2] };
}

/**
 * 渲染一条模板。空占位符留下的重复分隔符会收掉（`SJ-2-16__1H` → `SJ-2-16_1H`）。
 * 模板里的字面分隔符（`_` / `-` / 空格）照用户写的留着。
 */
function renderTemplate(template, ctx) {
  const tpl = String(template || DEFAULT_TEMPLATE);
  let out = tpl.replace(/\{([a-z]+)\}/gi, (m, k) => {
    const key = String(k).toLowerCase();
    if (!TOKENS.includes(key)) return '';
    const v = ctx && ctx[key] != null ? String(ctx[key]) : '';
    return v;
  });
  out = out
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/[/\\:*?"<>|]/g, '-');
  // 占位符是空的时候会留下连着两三个分隔符（`SJ-2-16__1H`、`A -  - TLC`）：
  // 一串分隔符只留第一个（连它两边的空格一起留），看着才像人写的
  out = out.replace(/([ \t]*[-_][ \t]*)(?:[ \t]*[-_][ \t]*)+/g, (m, first) => first);
  out = out.replace(/[ \t]{2,}/g, ' ');
  return out.replace(/^[\s_.-]+|[\s_.-]+$/g, '');
}

/** 这份规则该用哪条给某个类别起名：按顺序第一条「全部」或命中类别的 */
function pickRule(rules, category) {
  const list = Array.isArray(rules) && rules.length ? rules : DEFAULT_RULES;
  const cat = String(category || '');
  for (const r of list) {
    if (!r || !String(r.template || '').trim()) continue;
    const cats = Array.isArray(r.categories) ? r.categories.map(String) : [];
    if (!cats.length || cats.includes(cat)) return r;
  }
  return DEFAULT_RULES[0];
}

/** 把用户存的规则洗干净：最多 8 条、模板限长、类别只认认识的那些 */
function normalizeRules(input) {
  const list = Array.isArray(input) ? input : [];
  const out = [];
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const template = String(it.template || '').trim().slice(0, 120);
    if (!template) continue;
    const categories = (Array.isArray(it.categories) ? it.categories : [])
      .map((c) => String(c || '').trim())
      .filter((c) => Object.prototype.hasOwnProperty.call(CAT_SUFFIX, c))
      .slice(0, 20);
    out.push({
      name: String(it.name || '').trim().slice(0, 20) || `规则 ${out.length + 1}`,
      template,
      categories: [...new Set(categories)],
    });
    if (out.length >= MAX_RULES) break;
  }
  return out;
}

/**
 * 算一个附件该叫什么。
 * @param {object} o
 * @param {string} o.code      记录编号（SJ-2-6）或化合物编号（A / sub/G）
 * @param {string} o.title     记录标题 / 化合物名（可以空）
 * @param {string} o.category  附件类别
 * @param {string} o.filename  原始文件名（用来取扩展名、`{name}`）
 * @param {boolean} [o.isDir]  目录（FID / mnova 这类），不带扩展名
 * @param {object[]} [o.rules] 命名规则（空 = 用内置那条）
 * @param {number} [o.n]       同一类别的第几张（给 `{n}` 用）
 * @param {string} [o.date]    日期（默认取今天，测试时能传死）
 * @returns {string|null}      不该改名时返回 null
 */
function autoAttachName({ code, title, category, filename, isDir, rules, n, date } = {}) {
  const cat = String(category || '');
  if (SKIP_CATS.has(cat)) return null;
  const suffix = CAT_SUFFIX[cat];
  if (!suffix) return null;

  const { base, ext } = splitExt(filename, Boolean(isDir));
  const rule = pickRule(rules, cat);
  const ctx = {
    code: cleanSeg(code),
    title: cleanSeg(title),
    type: suffix,
    cat,
    date: date || new Date().toISOString().slice(0, 10),
    n: n != null && n !== '' ? String(n) : '',
    name: cleanSeg(base),
  };
  let stem = renderTemplate(rule.template, ctx);
  if (!stem) stem = renderTemplate(DEFAULT_TEMPLATE, ctx) || cleanSeg(base) || 'file';

  let name = stem + ext;
  if (name.length > MAX_LEN) {
    // 超长只截主名（扩展名不能丢）
    const room = MAX_LEN - ext.length;
    stem = stem.slice(0, Math.max(0, room)).replace(/[\s_.-]+$/, '');
    name = stem + ext;
    if (name.length > MAX_LEN) name = name.slice(-MAX_LEN);
  }
  return name;
}

/**
 * 撞名就往后排：`X.png` → `X-2.png` → `X-3.png`。
 * @param {string} name
 * @param {Set<string>} used 已用过的名字（不区分大小写比对）
 */
function dedupeName(name, used) {
  const taken = (n) => {
    for (const u of used) if (String(u).toLowerCase() === String(n).toLowerCase()) return true;
    return false;
  };
  if (!taken(name)) return name;
  const { base, ext } = splitExt(name, false);
  for (let i = 2; i < 1000; i += 1) {
    const next = `${base}-${i}${ext}`;
    if (!taken(next)) return next;
  }
  return `${base}-${Date.now()}${ext}`;
}

module.exports = {
  CAT_SUFFIX,
  TOKENS,
  DEFAULT_TEMPLATE,
  DEFAULT_RULES,
  MAX_RULES,
  autoAttachName,
  dedupeName,
  cleanSeg,
  renderTemplate,
  pickRule,
  normalizeRules,
};
