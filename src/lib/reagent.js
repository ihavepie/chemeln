import { ref } from 'vue';

/** 投料表用到的纯计算 —— 不碰 DOM，方便以后写测试。 */

export const ROLES = ['底物', '试剂', '催化剂', '配体', '碱', '酸', '添加剂', '氧化剂', '还原剂', '溶剂', '其他'];

/** 组分在投料表里直接显示英文缩写（数据仍存中文，颜色 / 统计都按中文走） */
export const ROLE_EN = {
  底物: 'Sub',
  试剂: 'Rgt',
  催化剂: 'Cat',
  配体: 'Lig',   // 别用 'L'：变量占位符就是 [L]，组分列也叫 L 会看混
  碱: 'Base',
  酸: 'Acid',
  添加剂: 'Add',
  氧化剂: 'Ox',
  还原剂: 'Red',
  溶剂: 'Sol',
  其他: 'Oth',
};

/** 手输时的旧写法 / 常见缩写，仍认成对应组分（配体现在显示成 L） */
export const ROLE_ALIAS = { lig: '配体', ligand: '配体', rg: '试剂', sub: '底物' };

export const ROLE_TONE = {
  底物: 'sub',
  碱: 'base',
  酸: 'acid',
  催化剂: 'cat',
  配体: 'lig',
  溶剂: 'sol',
  添加剂: 'add',
  氧化剂: 'ox',
  还原剂: 'red',
};

export const roleTone = (role) => {
  if (ROLE_TONE[role]) return ROLE_TONE[role];
  const zh = Object.entries(ROLE_EN).find(([, en]) => en.toLowerCase() === String(role || '').toLowerCase());
  return zh ? ROLE_TONE[zh[0]] : 'plain';
};


export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

/** 当量里的数字：允许写成 `10%`（催化剂常用摩尔百分数）→ 0.1；`2` → 2；空 / 非法 → null */
export const eqNum = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (s.endsWith('%')) {
    const x = num(s.slice(0, -1));
    return x === null ? null : x / 100;
  }
  return num(s);
};

/** 当量写成人看的那种：不到 1 的按投料表口径折百分数并带单位（0.2 → 20 mol%），
 *  其余一位小数（1 → 1.0 eq、2 → 2.0 eq）。箭头、列表、筛选表的改动项都用这一份，别再各写一套。 */
export function eqLabel(v) {
  const x = eqNum(v);
  if (x == null) return '';
  if (x > 0 && x < 1) return `${round(x * 100, 2)} mol%`;
  return `${x.toFixed(1)} eq`;
}

/**
 * 催化剂 / 配体的当量习惯按 mol% 写（5%、20%）：这两类组分里直接打 `20`（>1 的纯数字）
 * 就按 `20%` 理解并存成 `20%`；别的组分照旧（`20` = 20 eq）。≤1 的（`0.2`）本来就是
 * 「0.2 当量 = 20%」，不动。`%` 结尾的原样。输入框失焦 / 读记录时调用。
 */
const MOL_PERCENT_ROLES = new Set(['催化剂', '配体']);
export function normalizeEqInput(v, role) {
  const s = String(v ?? '').trim();
  if (!s || s.endsWith('%')) return s;
  const r = String(role ?? '').trim();
  if (!MOL_PERCENT_ROLES.has(ROLE_ALIAS[r] || r)) return s;
  const x = num(s);
  if (x === null || !(x > 1)) return s;
  return `${round(x, 3)}%`;
}

export const round = (v, d = 2) => {
  const x = num(v);
  if (x === null) return '';
  const p = 10 ** d;
  return String(Math.round(x * p) / p);
};

/** ≤15 当浓度（2 → 2M），>15 当分子量（174.2 → MW） */
const CONC_CEILING = 15;

export function parseMwCell(text) {
  const t = String(text ?? '').trim();
  if (!t) return { mw: null, conc: null };
  const v = Number(t.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(v) || v <= 0) return { mw: null, conc: null };
  if (/(g\s*\/\s*mol|mw)\s*$/i.test(t)) return { mw: v, conc: null };
  if (/m\s*$/i.test(t)) return { mw: null, conc: v };
  if (v <= CONC_CEILING) return { mw: null, conc: v };
  return { mw: v, conc: null };
}

export function mwText(r) {
  if (num(r.conc)) return `${round(r.conc, 2)}M`;
  // 分子量**固定两位小数**（280.4 → 280.40、168 → 168.00），同一列对得齐、也不像被截断
  if (num(r.mw) !== null) return Number(r.mw).toFixed(2);
  return '';
}

/** 密度只认 0.3–3.5 g/mL（液体试剂的正常范围）。PubChem / 词库里偶尔会混进
 *  「相对密度」「蒸气压」之类的数字（实测 HFIP 被填成 0.069），那样会把 67 mg 算成
 *  0.97 mL 这种离谱结果，所以超范围的一律当没填。 */
export const saneDensity = (v) => {
  const x = num(v);
  return x !== null && x >= 0.3 && x <= 3.5 ? x : null;
};

/**
 * 哪些「组分」可以按密度折体积：溶剂 / 添加剂 / 普通试剂 / **碱**。
 *
 * 碱也放进来是因为液体碱很常见（Pyridine、Et3N、DIPEA），以前它们在投料表上显示成 g，
 * 用户问过「试剂库那边都是液体表示，为什么还是 g」。固体碱靠试剂库的 `solid` 标记挡掉
 * （CsOPiv / Cs2CO3 这类，`fixReagentRows()` 会把 `solid = 1` 抄到行上，`densityUsable()` 里直接返回 null）。
 *
 * 配体 / 催化剂 / 底物仍然不折体积：PubChem 给的密度常是预测值，拿来折 µL 会得出
 * 「RuPhos 1 mmol = 363 µL」这种没意义的数（用户报过）。
 */
const VOLUME_ROLES = new Set(['溶剂', '添加剂', '试剂', '碱']);
export const densityUsable = (r) =>
  // 标成「固体」的（TsCl 这类）：密度是结晶密度，不能拿来折体积
  r && r.solid
    ? null
    : VOLUME_ROLES.has(String((r && r.role) || '').trim())
      ? saneDensity(r && r.density)
      : null;

/**
 * 用量的显示精度：`0` = 自适应（按量级 2 / 3 / 4 位，老行为）；`2` / `3` / `4` = 最多这么多位小数。
 * 用户要过「这边需要小数点后四位」——称量时 4.9625 g 和 4.96 g 是两回事。
 * 存在页面设置里（`uiprefs` 的 `reagentPrec`），投料表按钮上能现改。
 */
// 用 ref 而不是普通变量：投料表那个「小数位」按钮要跟着它重新渲染
const amountDecRef = ref(0);
const AMOUNT_DEC = () => amountDecRef.value;
export const amountDecimals = () => amountDecRef.value;
export const setAmountDecimals = (n) => {
  const v = Number(n);
  amountDecRef.value = [0, 2, 3, 4].includes(v) ? v : 0;
  return amountDecRef.value;
};
/**
 * 体积（液体按 mL / µL 量的那几行）单独一套小数位：称量和量体积的精度本来就不是一回事，
 * 一个设置管两边总有一头不合适。`0` = 还是按量级自适应。
 */
const volDecRef = ref(0);
const VOL_DEC = () => volDecRef.value;
export const volumeDecimals = () => volDecRef.value;
export const setVolumeDecimals = (n) => {
  const v = Number(n);
  volDecRef.value = [0, 2, 3, 4].includes(v) ? v : 0;
  return volDecRef.value;
};
/** 小数位固定时：`toFixed` 后去掉多余的 0（12.3400 → 12.34，4.9625 还是 4.9625） */
const trimZeros = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
const dec = (v, autoDec) => trimZeros(Number(v).toFixed(AMOUNT_DEC() || autoDec));
/**
 * 体积：固定位数时**尾零去掉**——体积不像称量，`30 mL` 写成 `30.000 mL` 只是噪音；
 * 精度只在真有小数时体现（5.7089 mL 设三位 → 5.709 mL）。
 */
const vdec = (v, autoDec) => trimZeros(Number(v).toFixed(VOL_DEC() || autoDec));

export function amountText(r) {
  const mmol = num(r.mmol);
  const conc = num(r.conc);
  if (conc && mmol) return `${vdec(mmol / conc, 2)} mL`;
  // 记着体积的（溶剂行、或者你自己按 µL / mL 量的那几行）就按体积显示：
  // **够 1 mL 写 mL，不够的写 µL**（HFIP 41 µL 这种，写 0.041 mL 没法量）
  const ulStored = num(r.volume_ul);
  if (ulStored !== null && ulStored > 0 && num(r.mass_mg) === null) {
    return ulStored >= 1000 ? `${vdec(ulStored / 1000, 2)} mL` : `${vdec(ulStored, ulStored >= 20 ? 0 : 1)} µL`;
  }
  const mg = num(r.mass_mg);
  // 0 就是「没填」：老代码遇到空 mmol 会算成 0 mg，再按密度折成 0 µL 显示出来（演示站踩到）
  if (mg !== null && mg !== 0) {
    // 只有「密度可信 + 这个组分本来就按体积量」才折成体积；固体（配体 / 碱 / 催化剂）
    // 和垃圾密度值（0.069 / 硬填的 1.74）都老老实实写 g
    const d = densityUsable(r);
    if (d) {
      const ml = mg / d / 1000;
      if (ml >= 1) return `${vdec(ml, 2)} mL`;
      const ul = ml * 1000;
      return ul >= 20 ? `${vdec(ul, 0)} µL` : `${vdec(ul, 1)} µL`;
    }
    // 用量一律按**克**写（跟合计那行的 `固体 0.0977 g` 对得上）；只有不到 1 mg 才退回 mg
    const g = mg / 1000;
    if (AMOUNT_DEC()) {
      // 固定位数：**尾零留着**（2.671 → 2.6710）—— 设了四位就是四位，称量精度本身是信息，
      // 补零后整列的数位也对得齐；只有小到 0 了才退回 mg
      const t = g.toFixed(AMOUNT_DEC());
      return Number(t) > 0 ? `${t} g` : `${dec(mg, 2)} mg`;
    }
    if (g >= 1) return `${round(g, 2)} g`;
    if (g >= 0.1) return `${round(g, 3)} g`;
    if (g >= 0.001) return `${round(g, 4)} g`;
    return `${round(mg, 2)} mg`;
  }
  const ul = num(r.volume_ul);
  if (ul !== null) return `${vdec(ul / 1000, 2)} mL`;
  return '';
}

/** 体积的说话方式：够 1 mL 写 mL，不够写 µL（溶剂那行就靠它） */
export const volText = (ul) => {
  const v = num(ul);
  if (v === null || v <= 0) return '';
  return v >= 1000 ? `${vdec(v / 1000, 2)} mL` : `${vdec(v, v >= 20 ? 0 : 1)} µL`;
};

/** 试剂库里「用法」小签上的字：溶剂写用量，其余写当量 */
export const variantText = (v) => {
  if (!v) return '';
  if (v.role === '溶剂') return volText(v.ul) || '未记量';
  return String(v.eq || '').trim() || '不带当量';
};

/** 固体（按 g 称）/ 液体（按 mL 量） */
export function rowKind(r) {
  const mmol = num(r.mmol);
  if (num(r.conc) && mmol) return 'liquid';
  if (num(r.mass_mg) !== null) return 'solid';
  if (num(r.volume_ul) !== null) return 'liquid';
  return '';
}

/** 由 mmol 推质量 / 体积 */
export function derive(row) {
  const mmol = num(row.mmol);
  if (mmol === null) return row;
  const conc = num(row.conc);
  const mw = num(row.mw);
  const density = densityUsable(row);
  if (conc) return { ...row, volume_ul: Math.round((mmol / conc) * 1000 * 1000) / 1000, mass_mg: null };
  if (mw) {
    const mg = mmol * mw;
    return {
      ...row,
      mass_mg: Math.round(mg * 10000) / 10000,
      volume_ul: density ? Math.round((mg / density) * 1000) / 1000 : null,
    };
  }
  return row;
}

/** 一行用了多少 mmol，合计用 */
export function totals(rows) {
  let solidMg = 0;
  let liquidUl = 0;
  let solventUl = 0;
  let count = 0;
  for (const r of rows) {
    if (!r.name && !r.role) continue;
    count += 1;
    if (r.role === '溶剂') {
      solventUl += num(r.volume_ul) || 0;
      continue;
    }
    const kind = rowKind(r);
    if (kind === 'solid') solidMg += num(r.mass_mg) || 0;
    else if (kind === 'liquid') liquidUl += num(r.volume_ul) || 0;
  }
  return { count, solidMg, liquidUl, solventUl };
}

/**
 * 按体系总体积给一句「用什么瓶、多大磁子、大概多少转」的建议。
 * 经验：瓶容积 ≈ 2.2 倍液体体积（留搅拌和回流空间）；磁子长约瓶内径的 0.6–0.7。
 * 只是提示，不参与计算，也不用改任何数据。
 */
const FLASKS = [10, 25, 50, 100, 250, 500, 1000, 2000, 3000];
const BAR_BY_FLASK = { 10: '10 mm', 25: '10–15 mm', 50: '15 mm', 100: '20 mm', 250: '25 mm', 500: '30 mm', 1000: '40 mm', 2000: '50 mm', 3000: '机械搅拌' };
const RPM_BY_FLASK = { 10: '800–1000', 25: '700–900', 50: '600–800', 100: '500–700', 250: '400–600', 500: '300–450', 1000: '250–350', 2000: '机械搅拌', 3000: '机械搅拌' };

export function vesselHint({ liquidUl = 0, solventUl = 0 } = {}) {
  const ml = (num(liquidUl) || 0) / 1000 + (num(solventUl) || 0) / 1000;
  if (!ml) return null;
  const need = ml * 1.6;     // 装量别超过瓶子的六成，留搅拌和回流空间
  const flask = FLASKS.find((v) => v >= need) || FLASKS[FLASKS.length - 1];
  return {
    ml: Math.round(ml * 10) / 10,
    flask,
    bar: BAR_BY_FLASK[flask] || '30 mm',
    rpm: RPM_BY_FLASK[flask] || '300–450',
    tight: ml > 2500,   // 再大就别用单口瓶了
  };
}

/** 理论产量 / 实测产率 */
export function yieldInfo({ base_mmol, product_mw, product_mass, yield_pct }) {
  const base = num(base_mmol);
  const pmw = num(product_mw);
  const mass = num(product_mass);
  const theo = base && pmw ? (base * pmw) / 1000 : null;
  const calc = theo && mass !== null ? (mass / theo) * 100 : null;
  return { theo, calc, over: calc !== null && calc > 105, saved: num(yield_pct) };
}
