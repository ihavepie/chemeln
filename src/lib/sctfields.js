import { eqLabel, eqNum, round } from './reagent.js';

/**
 * 筛选表的「字段」：一列要么**自动**（从记录里取某个值，改了记录这边就跟着变），
 * 要么**手动**（单元格自己填）。
 *
 * 以前温度 / 投料 / 产率这些是写死在模板里的，现在统一成一个 fields 数组，
 * 所以哪一列都能删、能改名、也能自己加一列自动的（比如只想要产物和 ee，或者想要日期）。
 */
export const SOURCES = [
  { key: 'variation', label: '相对标准条件改了什么' },
  { key: 'temperature', label: '温度' },
  { key: 'solvent', label: '溶剂' },
  { key: 'duration', label: '时间' },
  { key: 'light', label: '光照' },
  { key: 'atmosphere', label: '气氛' },
  { key: 'apparatus', label: '装置' },
  { key: 'addition', label: '加料' },
  { key: 'reagent', label: '投料（试剂 + 当量）' },
  { key: 'yield', label: '产率' },
  { key: 'sel', label: '选择性（dr / ee）' },
  { key: 'product', label: '产物' },
  { key: 'substrates', label: '底物' },
  { key: 'appearance', label: '性状' },
  { key: 'tlc_note', label: 'TLC 备注' },
  { key: 'conclusion', label: '结论' },
  { key: 'notes', label: '备注（记录里的）' },
  { key: 'date', label: '日期' },
];

/**
 * 新建表默认几列，照文献里那种优化表来：
 * Entry | 相对标准条件改了什么 | 产率 | 选择性（想要温度 / 投料再自己加）
 */
export const DEFAULT_FIELDS = [
  { key: 'f-var', label: '相对标准条件', source: 'variation' },
  { key: 'f-yield', label: '产率', source: 'yield', num: true },
  { key: 'f-sel', label: '选择性', source: 'sel', num: true },
];

/**
 * Yield 输入框除数字外还认 ND / NR / Trace（大小写、带点、带 % 都收；中文同义词也收）。
 * `kind`: number → value 数字；text → text 要显示的串；empty → 清空；invalid → 不接受。
 */
export function parseYieldInput(raw) {
  const t = String(raw ?? '').trim().replace(/\s*%\s*$/, '');
  if (!t) return { kind: 'empty', value: null, text: '' };
  const k = t.toLowerCase().replace(/[\s.]/g, '');
  if (k === 'nd' || k === 'notdetected' || k === '未检出' || k === '未检测') return { kind: 'text', value: null, text: 'ND' };
  if (k === 'nr' || k === 'noreaction' || k === '未反应') return { kind: 'text', value: null, text: 'NR' };
  if (k === 'trace' || k === 'tr' || k === '痕量') return { kind: 'text', value: null, text: 'Trace' };
  const v = Number(t);
  if (Number.isFinite(v)) return { kind: 'number', value: v, text: '' };
  return { kind: 'invalid', value: null, text: '' };
}

const isEmpty = (v) => v === null || v === undefined || v === '';

/** 投料那一格：把试剂名和当量拼一行 */
export const reagentText = (exp) =>
  (exp?.reagents || [])
    .filter((r) => r.name && !r.variable)   // 变量行不是固定条件，别混进「Reagents」格
    .map((r) => `${r.name}${isEmpty(r.eq) || r.eq === '' ? '' : ` ${eqLabel(r.eq)}`}`)
    .join(' · ');

/** 条件组的一行（cond）→ 一条「有效记录」：变量槽换成这个条件的名字 / 当量；
 *  字段变量（温度 / 时间 / 气氛…）按 cond.vars 的标签换掉。
 *  给「相对基准」的差值和表格上方的标准条件式用（不然只能看到槽名 [Cat]）。 */
export function condModel(exp, cond) {
  if (!exp || !cond) return exp;
  const vars = cond.vars || {};
  const eqs = cond.varEq || {};
  const out = { ...exp };
  for (const fv of exp.field_vars || []) {
    const label = String(fv.label || fv.key || '');
    if (label && Object.prototype.hasOwnProperty.call(vars, label)) out[fv.key] = vars[label] ?? '';
  }
  out.reagents = (exp.reagents || []).map((r) => {
    const k = String(r.variable || '').trim();
    if (!k || !Object.prototype.hasOwnProperty.call(vars, k)) return r;
    const nm = String(vars[k] ?? '').trim();
    const eq = eqs[k] !== undefined && String(eqs[k]).trim() !== '' ? eqs[k] : r.eq;
    return nm ? { ...r, name: nm, eq, variable: '' } : { ...r, eq, variable: '' };
  });
  return out;
}

/** 筛选表的「基准行」：`base` 没设 ← 老口径 = 第一行；`{none:true}` = 不设基准；
 *  `{exp_id, cond}` = 自己挑的那一行。找不到就退回第一行。 */
export function screeningBaseRow(rows, base) {
  const list = rows || [];
  if (!list.length) return null;
  if (base && base.none) return null;
  if (base && base.exp_id != null) {
    const hit = list.find((r) => Number(r.exp_id) === Number(base.exp_id) && (r.cond ?? null) === (base.cond ?? null));
    if (hit) return hit;
  }
  return list[0] || null;
}

/**
 * 一张筛选表的「小节」：没有 groups 就是老样子（整张表一个基准，用 screening.base）；
 * 有 groups 就按 groups 的顺序分节，每节取 `entry.group === group.id` 的行，
 * 各自用本节 `base` 算基准行（不设 / 没设 = 本节第一行），互不影响。
 * 回给组件的是 { key, title, base, rows, baseRow }，key 也是渲染/存宽度的稳定键。
 */
export function screeningSections(screening, rows) {
  const list = Array.isArray(rows) ? rows : [];
  const groups = Array.isArray(screening?.groups) ? screening.groups.filter((g) => g && g.id != null) : [];
  if (!groups.length) {
    return [
      {
        key: '',
        title: '',
        base: screening?.base ?? null,
        rows: list,
        baseRow: screeningBaseRow(list, screening?.base),
      },
    ];
  }
  const byId = new Map(
    groups.map((g) => [
      String(g.id),
      { key: String(g.id), title: String(g.title || ''), base: g.base ?? null, rows: [] },
    ])
  );
  const out = [...byId.values()];
  const loose = [];
  for (const r of list) {
    const sec = byId.get(String(r.group ?? ''));
    if (sec) sec.rows.push(r);
    else loose.push(r);
  }
  if (loose.length) out[0].rows.push(...loose);
  for (const sec of out) sec.baseRow = screeningBaseRow(sec.rows, sec.base);
  return out.filter((sec) => sec.rows.length);
}

/** 自动列在某一行的值。`baseCond` = 基准那一行的 cond_value（基准是条件组的一行时） */
export function autoValue(source, exp, base, cond, baseCond = null) {
  if (!exp) return '';
  // 这一格是照文献表写的（`none` = 基准那条，`same` = 条件没动），表里全是英文口径
  if (source === 'variation') {
    // 还没设基准（老的调用 / 测试）：条件组那行就用它自己的变量取值（原口径）
    if (!base) {
      if (cond) {
        const eqs = cond.varEq || {};
        const keys = Object.keys(cond.vars || {}).filter((k) => String((cond.vars || {})[k] || '').trim());
        const vals = keys.map((k) => {
          const v = String(cond.vars[k]).trim();
          const e = String(eqs[k] || '').trim();
          return e ? `${v} ${e}` : v;
        });
        if (vals.length) return vals.join(' · ');
        const onlyEq = Object.values(eqs).map((v) => String(v || '').trim()).filter(Boolean);
        if (onlyEq.length) return onlyEq.join(' · ');
        return String(cond.label || '').trim() || 'same';
      }
      return 'same';
    }
    // 有基准：条件组那行先展开成「有效记录」（槽值 / 字段变量换进去），再跟基准做差
    const isBaseRow = exp === base && (cond ?? null) === (baseCond ?? null);
    if (isBaseRow) return 'none';
    const v = variations(condModel(base, baseCond), condModel(exp, cond));
    return v.length ? v.join(' · ') : 'same';
  }
  // 条件组里的产率 / 选择性优先用这一行自己填的，没填才回落到整条记录
  if (source === 'yield' && cond && !isEmpty(cond.yield_pct)) return `${round(cond.yield_pct, 1)}%`;
  if (source === 'sel' && cond && String(cond.sel || '').trim()) return String(cond.sel).trim();
  switch (source) {
    case 'reagent':
      return reagentText(exp);
    case 'yield':
      return exp.no_yield ? '不计' : isEmpty(exp.yield_pct) ? '' : `${round(exp.yield_pct, 1)}%`;
    case 'sel':
      return String(exp.dr_ee || '').trim() || (isEmpty(exp.ee_pct) ? '' : `${exp.ee_pct}% ee`);
    case 'product':
      return exp.product_name || '';
    case 'substrates':
      return exp.substrates || '';
    default:
      return isEmpty(exp[source]) ? '' : String(exp[source]);
  }
}

/* ---- 相对标准条件改了什么 ----
   文献里的优化表都有一列「Variations from the standard conditions」，只写**变成了什么**
   （`at 115 °C` / `in THF` / `without HFIP`）——基准值已经写在表格上方的「标准条件」里，
   每条再重复一遍「A 代替 B」会把格子撑成两行（用户嫌长）。所以：
     条件改值 → 新值（`-40 °C`）；去掉 → `无溶剂`
     换试剂 / 换溶剂 / 换底物 → 只写新名字（底物加个「底物」前缀，免得看着像试剂）
     加试剂 → `+ HFIP 2 eq`；去试剂 → `− PPh3`；只改当量 → `LDA 1.2 eq`
   别再回到 `A 代替 B` / `去掉溶剂（原 THF）` 那种写法。 */
const COND_LABEL = {
  temperature: '温度',
  duration: '时间',
  light: '光照',
  atmosphere: '气氛',
  apparatus: '装置',
  addition: '加料',
};

const reagentMapOf = (exp) =>
  new Map((exp?.reagents || []).filter((r) => r.name).map((r) => [`${r.role}:${r.name}`, r.eq]));

/** 变量行（`L` / `A` 这种在筛的槽）：投料表里叫 `role:名字`，但「改了什么」要说「换配体」——
 *  只写试剂名（RuPhos）会被读成「就是这条换成了 RuPhos」，跟「这一格扫了两种配体」不是一回事。
 *  （跟 `expDiff` / 服务端 `diffItems` 三处文案一致。） */
const varMapOf = (exp) =>
  new Map(
    (exp?.reagents || [])
      .filter((r) => r.name && String(r.variable || '').trim())
      .map((r) => [`${r.role}:${r.name}`, String(r.variable).trim()])
  );

const eqText = (v) => (v === null || v === undefined || v === '' ? '' : eqLabel(v));
/** 当量按数值比：`10%` 和 `0.1` 是同一个当量，别当成改过（不然每一行都多冒一条假变化） */
const eqSame = (a, b) => {
  const x = eqNum(a);
  const y = eqNum(b);
  if (x === null || y === null) return x === null && y === null;
  return Math.abs(x - y) < 1e-9;
};

/** 溶剂现在就是投料表里 role=溶剂 的一行，`solvent` 字段只是老记录留下的壳。
 *  有投料行时一律以投料行为准，否则同一件事会在格子里写两遍（踩过）。 */
const hasSolventRow = (e) => (e?.reagents || []).some((r) => r.role === '溶剂' && String(r.name || '').trim());

export function variations(base, cur) {
  if (!base || !cur) return [];
  const out = [];
  const push = (v) => {
    const t = String(v ?? '').trim();
    if (t && !out.includes(t)) out.push(t);
  };

  for (const [key, label] of Object.entries(COND_LABEL)) {
    const a = String(base[key] ?? '').trim();
    const b = String(cur[key] ?? '').trim();
    if (a === b) continue;
    push(b || `无${label}`);
  }
  // 老记录（溶剂还不是投料行的时候）才看字段
  if (!hasSolventRow(base) && !hasSolventRow(cur)) {
    const a = String(base.solvent ?? '').trim();
    const b = String(cur.solvent ?? '').trim();
    if (a !== b) push(b || '无溶剂');
  }

  // 规模变了就说一下用量（放大 / 缩小本身就是一次筛选）。
  // 数字要**收一下**：mmol 是按底物反算出来的，0.2 和 0.1999677… 会直接甩一长串浮点数
  if (cur.base_mmol != null) {
    const fmt = (n) => String(Math.round(Number(n) * 1000) / 1000);
    if (fmt(base.base_mmol ?? '') !== fmt(cur.base_mmol)) push(`${fmt(cur.base_mmol)} mmol`);
  }

  const bm = reagentMapOf(base);
  const cm = reagentMapOf(cur);
  const varMap = varMapOf(cur);
  const nCands = Array.isArray(cur.conds) ? cur.conds.length : 0;
  const nameOf = (k) => k.split(':')[1];
  const roleOf = (k) => k.split(':')[0];
  // 基准那条的投料表要是没填（老记录只剩溶剂行），拿它比会把整张表都标成「+X」——
  // 那不是改动，跳过投料部分。用户要的只是「改动部分」。
  const baseFilled = [...bm.keys()].some((k) => roleOf(k) !== '溶剂' && String(nameOf(k)).trim());
  const added = baseFilled ? [...cm.keys()].filter((k) => !bm.has(k)) : [];
  const removed = baseFilled ? [...bm.keys()].filter((k) => !cm.has(k)) : [];
  const usedAdd = new Set();
  const usedDel = new Set();

  // 一进一出、角色相同（配体换配体、底物换底物）→ 只写换成什么；当量也变了才带 eq
  for (const a of added) {
    const d = removed.find((k) => !usedDel.has(k) && roleOf(k) === roleOf(a));
    if (!d) continue;
    usedAdd.add(a);
    usedDel.add(d);
    const eqA = eqText(cm.get(a));
    const same = eqSame(cm.get(a), bm.get(d));
    const name = same ? nameOf(a) : [nameOf(a), eqA].filter(Boolean).join(' ');
    const v = varMap.get(a);
    if (v) {
      // 这一格在筛：写「换配体 2 个」，几个候选跟着说
      push(`换${roleOf(a)}${nCands > 1 ? ` ${nCands} 个` : ''}`);
    } else {
      push(roleOf(a) === '底物' ? `底物 ${name}` : name);
    }
  }
  for (const a of added) {
    if (usedAdd.has(a)) continue;
    const eq = eqText(cm.get(a));
    push(`+ ${nameOf(a)}${eq ? ` ${eq}` : ''}`);
  }
  for (const d of removed) {
    if (usedDel.has(d)) continue;
    push(`− ${nameOf(d)}`);
  }
  // 同一个试剂只改了当量：只写新当量
  for (const [k, eq] of baseFilled ? cm : []) {
    if (!bm.has(k)) continue;
    if (!eqSame(bm.get(k), eq)) {
      push(varMap.has(k) ? `换${roleOf(k)} ${eqText(eq) || '—'}` : `${nameOf(k)} ${eqText(eq) || '—'}`);
    }
  }
  return out;
}
