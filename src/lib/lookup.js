import { api } from '../api.js';

/**
 * 结构信息查询（PubChem，服务端代查 + 本地缓存）。
 * 断网 / 查不到都只是「没有额外信息」，不能让画结构、存记录这些主流程挂掉，
 * 所以这里一律吞异常、返回 null。
 */
const memo = new Map();

/** 看起来是 CAS 号（`2622-14-2`）；真正的校验位仍由服务端查 PubChem 的结果兜底。 */
export const isCasLike = (v) => /^\d{2,7}-\d{2}-\d$/.test(String(v || '').trim());

/** SMILES → { found, name, cas[], formula, mw, cid, url, inchikey } 或 null */
export async function structureInfo(smiles) {
  const key = String(smiles || '').trim();
  if (!key) return null;
  if (memo.has(key)) return memo.get(key);
  let info = null;
  try {
    const res = await api.lookup({ smiles: key });
    info = res && res.found ? res : { found: false };
  } catch {
    info = null;
  }
  memo.set(key, info);
  return info;
}

/** 按名称查（给「这个试剂是什么」用） */
export async function nameInfo(name) {
  const key = String(name || '').trim();
  if (!key) return null;
  try {
    const res = await api.lookup({ q: key });
    return res && res.found ? res : null;
  } catch {
    return null;
  }
}

/**
 * PubChem：有 CID 就直接进化合物页，没有就拿 CAS / 名称 / SMILES 去搜。
 * 这样链接**不用等这次会话查过**也一直有用（刷新、别人接手都一样）。
 */
/**
 * @param {{cid?: string|number|null, cas?: string|string[]|null, name?: string|null, smiles?: string|null}} [info]
 */
export function pubchemUrl(info = {}) {
  const { cid, cas, name, smiles } = info;
  if (cid) return `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`;
  const key = (Array.isArray(cas) ? cas[0] : cas) || name || smiles;
  return key ? `https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(key)}` : '';
}

/** ChemicalBook 没有公开接口，只能带 CAS（没有就用名称）跳过去搜 */
export function chemicalBookUrl(info) {
  const key = (info && info.cas && info.cas[0]) || (info && info.name);
  if (!key) return '';
  // 中文名走中文搜索页（`Search.aspx`），英文名 / CAS 走英文页——两个页面都实测能出结果
  const page = /[\u4e00-\u9fa5]/.test(String(key)) ? 'Search.aspx' : 'Search_EN.aspx';
  return `https://www.chemicalbook.com/${page}?keyword=${encodeURIComponent(key)}`;
}

/** 一个站点该拿哪个标识去查：CAS 优先，其次名称，最后 SMILES */
const firstKey = (info = {}) =>
  (Array.isArray(info.cas) ? info.cas[0] : info.cas) || String(info.name || '').trim() || String(info.smiles || '').trim();

/**
 * 化源网（ChemSrc）：中文的 CAS 库 + MSDS + 密度 / 沸点 + 供应商报价，国内做投料表最常用的一家。
 * **搜索域名 `search.chemsrc.com/api/search` 是 GET 的**（首页那个搜索框是 POST 表单，做不了链接）——
 * 实测 CAS / 中文名 / SMILES 三种都直接落到化合物页（`化源网/cas/75-98-9` → 三甲基乙酸）。
 * @param {{cas?: string|string[]|null, name?: string|null, smiles?: string|null}} [info]
 */
export function chemsrcUrl(info = {}) {
  const key = firstKey(info);
  return key ? `https://search.chemsrc.com/api/search?keyword=${encodeURIComponent(key)}&source=chemsrc&page=1` : '';
}

/**
 * 麦克林（国产试剂）：价格 / 规格 / 货期。它是 SPA，客户端路由就是 `/search/<关键词>`，
 * 直接 GET 就能出「搜索结果」页（实测 CAS 75-98-9 出得来）。
 * @param {{cas?: string|string[]|null, name?: string|null}} [info]
 */
export function macklinUrl(info = {}) {
  const key = firstKey(info);
  return key ? `https://www.macklin.cn/search/${encodeURIComponent(key)}` : '';
}

/**
 * NIST Chemistry WebBook：谱图（IR / MS）和热力学数据最全的免费站。
 * **只认 CAS 的 ID 形式**（`ID=C104870`，即 C + 去掉横线的 CAS）；没有 CAS 就用 Name= 查。
 */
/** @param {{cas?: string|string[]|null, name?: string|null}} [info] */
export function nistUrl(info = {}) {
  const { cas, name } = info;
  const c = (Array.isArray(cas) ? cas[0] : cas) || '';
  if (c) return `https://webbook.nist.gov/cgi/cbook.cgi?ID=C${c.replace(/-/g, '')}&Units=SI`;
  const n = String(name || '').trim();
  return n ? `https://webbook.nist.gov/cgi/cbook.cgi?Name=${encodeURIComponent(n)}&Units=SI` : '';
}

/** CAS Common Chemistry（免费）：给标准名 / 同义词 / CAS，按 CAS 或名称搜 */
/** @param {{cas?: string|string[]|null, name?: string|null}} [info] */
export function casCommonUrl(info = {}) {
  const { cas, name } = info;
  const key = (Array.isArray(cas) ? cas[0] : cas) || String(name || '').trim();
  return key ? `https://commonchemistry.cas.org/results?q=${encodeURIComponent(key)}` : '';
}

/** TCI（日本老牌试剂）：只认 CAS，能直接落到搜索结果页（实测 104-87-0 → 找到 2 个结果） */
/** @param {{cas?: string|string[]|null}} [info] */
export function tciUrl(info = {}) {
  const { cas } = info;
  const key = (Array.isArray(cas) ? cas[0] : cas) || '';
  return key ? `https://www.tcichemicals.com/CN/zh/search/?text=${encodeURIComponent(key)}` : '';
}

/**
 * 化合物页「外部查询」那一列。每项自己说明**怎么把化合物变成一个地址**，
 * 缺需要的标识就返回 ''（前端据此不显示，不留死链）。
 *
 * **只收实测能用的**（2026-11 从这台机器逐个试过）：
 * - PubChem：CID / CAS / 名称 / SMILES 都能用；
 * - ChemicalBook：CAS → 名称；中文名走中文搜索页、其余走英文页（两页都实测出结果）；
 * - **化源网（2026-12-14 加）**：`search.chemsrc.com/api/search?keyword=` 是 GET，
 *   CAS / 中文名 / SMILES 三种都直接落到化合物页；首页那个搜索框是 POST，做不了链接；
 * - **麦克林（2026-12-14 加）**：SPA，客户端路由 `/search/<关键词>`，CAS 能出搜索页；
 * - NIST：CAS → `ID=C<去横线>`，谱图 / 热力学；CAS Common Chemistry：按 CAS / 名称。
 * - TCI：CAS（curl 会 403，是反爬；**别只看 curl 的状态码**。2026-12-14 复核：WKWebView 也吃
 *   Access Denied，可能已经改成按 UA / IP 拦了，留着只是浏览器里还有机会）。
 * 没加的（2026-12-14 逐个在真浏览器里试过，都打不开或搜不出结果，别凭猜加上）：
 * ChemSpider（403）、Sigma-Aldrich（区域 Access Denied）、化工百科 chembk（连不上）、
 * 摩贝 molbase（POST 搜索 + WAF 挑战页）、960 化工网（搜索参数不是 GET）、盖德 guidechem（404）、
 * 阿拉丁 / 毕得 / Ambeed（搜索要 POST 或 404）、百度百科（安全验证）、维基百科（这台机器连不上）。
 * 想再加一个，先确认上面的 URL **在浏览器里**真能查出东西。
 */
export const LOOKUP_SITES = [
  {
    key: 'pubchem',
    short: 'PC',
    label: 'PubChem',
    hint: '名称 / CAS / 性质 / 谱图',
    url: (ids) => (ids.cid ? `https://pubchem.ncbi.nlm.nih.gov/compound/${ids.cid}` : pubchemUrl(ids)),
  },
  {
    key: 'chemicalbook',
    short: 'CB',
    label: 'ChemicalBook',
    hint: '中文化合物资料 / 供应商',
    url: (ids) => chemicalBookUrl({ cas: ids.cas, name: ids.name }),
  },
  {
    key: 'chemsrc',
    short: '化源',
    label: '化源网',
    hint: '中文名 / MSDS / 密度沸点 / 供应商（CAS、中文名、SMILES 都能查）',
    url: (ids) => chemsrcUrl({ cas: ids.cas, name: ids.name, smiles: ids.smiles }),
  },
  {
    key: 'macklin',
    short: '麦克林',
    label: '麦克林',
    hint: '国产试剂：价格 / 规格 / 货期',
    url: (ids) => macklinUrl({ cas: ids.cas, name: ids.name }),
  },
  {
    key: 'nist',
    short: 'NI',
    label: 'NIST',
    hint: 'IR / MS 谱图、热力学数据',
    url: (ids) => nistUrl({ cas: ids.cas, name: ids.name }),
  },
  {
    key: 'tci',
    short: 'TC',
    label: 'TCI',
    hint: '试剂规格 / MSDS / 价格',
    url: (ids) => tciUrl({ cas: ids.cas }),
  },
  {
    key: 'cas',
    short: 'CAS',
    label: 'CAS',
    hint: '标准名 / 同义词 / CAS 号',
    url: (ids) => casCommonUrl({ cas: ids.cas, name: ids.name }),
  },
];

/** 一行摘要：名称 · CAS 50-78-2 · C9H8O4 · 180.16 */
export function describeInfo(info) {
  if (!info || !info.found) return '';
  const bits = [];
  if (info.name) bits.push(info.name);
  if (info.cas && info.cas.length) bits.push(`CAS ${info.cas[0]}`);
  if (info.formula) bits.push(info.formula);
  if (info.mw) bits.push(info.mw);
  return bits.join(' · ');
}

/** 物性一行：熔点 / 密度 / 沸点（PubChem「实验性质」那一节，有才列） */
export function describeProps(info) {
  const pr = (info && info.props) || {};
  const bits = [];
  if (pr.mp) bits.push(`熔点 ${pr.mp}`);
  if (pr.density) bits.push(`密度 ${pr.density}`);
  if (pr.bp) bits.push(`沸点 ${pr.bp}`);
  return bits.join(' · ');
}
