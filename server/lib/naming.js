'use strict';

/**
 * 附件自动命名（纯函数，能单测）。
 *
 * 为什么要有这个文件：用户的记录标题本身就是一套命名规律（`<底物>-<金属>-[<变体>]`，原料线是 `<A> to <B>`），
 * 谱图 / TLC / 照片这些文件如果还叫 `粘贴-1794654086943-1.png`，翻文件夹的时候根本认不出是哪条反应。
 * 所以新上传的附件统一按「**记录编号_记录标题_类型**」起名，跟记录列表里看到的写法完全一致：
 *
 *   SJ-2-6_PhC3C-Pd-[+eqB]_1H.dx
 *   SJ-2-6_PhC3C-Pd-[+eqB]_FID        （原始数据是个文件夹，没有扩展名）
 *   SJ-2-17_PhC3C-Pd-[rROH]_TLC-2.png （同一类型第二个往后排 -2）
 *   SJ-2-14_苯基丙炔醇_13C.dx          （标题空着就省略中间那段）
 *
 * 只影响「显示 / 下载用的名字」（`original_name`），磁盘上的真实文件名仍然是 `<id>__<名字>`，
 * 换名字不会动已存在的文件；结构式图（`structure`）不参与，它有自己的固定用法。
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

const MAX_LEN = 120;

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
 * 算一个附件该叫什么。
 * @param {object} o
 * @param {string} o.code      记录编号（SJ-2-6）或化合物编号（A / sub/G）
 * @param {string} o.title     记录标题 / 化合物名（可以空）
 * @param {string} o.category  附件类别
 * @param {string} o.filename  原始文件名（用来取扩展名）
 * @param {boolean} [o.isDir]  目录（FID / mnova 这类），不带扩展名
 * @returns {string|null}      不该改名时返回 null
 */
function autoAttachName({ code, title, category, filename, isDir } = {}) {
  if (SKIP_CATS.has(String(category || ''))) return null;
  const suffix = CAT_SUFFIX[String(category || '')];
  if (!suffix) return null;
  const { ext } = splitExt(filename, Boolean(isDir));
  const head = cleanSeg(code);
  const mid = cleanSeg(title);
  let name = [head, mid, suffix].filter(Boolean).join('_') + ext;
  if (name.length > MAX_LEN) {
    // 超长只截中间那段（编号和类型后缀是认文件的凭据，扩展名也不能丢）
    const room = MAX_LEN - ext.length - head.length - suffix.length - 2;
    const shortMid = mid.slice(0, Math.max(0, room)).replace(/-+$/, '');
    name = [head, shortMid, suffix].filter(Boolean).join('_') + ext;
    if (name.length > MAX_LEN) name = name.slice(-MAX_LEN); // 编号本身就很长的极端情况，至少留住扩展名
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

module.exports = { CAT_SUFFIX, autoAttachName, dedupeName, cleanSeg };
