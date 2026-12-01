#!/usr/bin/env node
/**
 * 数据体检（只读）：把「派生字段跟真数据对不上」这类安静的问题翻出来。
 *
 * 起因：记录页冒出一条「浓度 11.732 M → —」。浓度不是手填的，是按投料表溶剂行折算后写回的派生值；
 * 早期算法把溶剂按当量折成 17 µL，算出了 11.732 M，后来算法改了、值却留在库里，
 * 于是平行组对比里一直显示这条假改动。派生物一旦写回库，就会这样烂在那儿——所以得有东西定期查。
 *
 * 用法：`npm run check:data`（只读，不改任何数据）。
 * 发现问题怎么修：`node scripts/audit-data.mjs --fix`（只修「派生字段」这一类，投料表 / 记录内容绝不动）。
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = process.argv.includes('--fix');
const DATA = path.join(ROOT, 'data');
const db = new DatabaseSync(path.join(DATA, 'eln.db'));

const problems = [];
const add = (kind, detail, fix) => problems.push({ kind, detail, fix });

/** 注意 `Number(null) === 0`：空值必须先挡掉，否则「溶剂行有 mmol=null」这种假警报会刷屏 */
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const r3 = (n) => Math.round(n * 1000) / 1000;

const exps = db.prepare('SELECT * FROM experiments ORDER BY code').all();
const cmps = db.prepare('SELECT * FROM compounds ORDER BY code').all();
const cats = new Map(db.prepare('SELECT * FROM categories').all().map((c) => [c.id, c]));
const rowsByExp = new Map();
// 排序跟 server/index.js 里那条 reagent_sig 子查询一致（position, id）
for (const r of db.prepare('SELECT * FROM reagents ORDER BY exp_id, position, id').all()) {
  if (!rowsByExp.has(r.exp_id)) rowsByExp.set(r.exp_id, []);
  rowsByExp.get(r.exp_id).push(r);
}
const rowsOf = (id) => rowsByExp.get(id) || [];
const solventRows = (id) => rowsOf(id).filter((r) => r.role === '溶剂' && String(r.name || '').trim());

/* 1. 浓度：派生值（溶剂行 mmol ÷ 体积），算不出来就不该有值 */
for (const e of exps) {
  const sol = solventRows(e.id);
  let want = '';
  if (sol.length) {
    const s = sol[0];
    const mmol = num(s.mmol);
    const ml = (num(s.volume_ul) ?? 0) / 1000;
    if (num(s.conc)) want = `${r3(num(s.conc))} M`;
    else if (mmol && ml) want = `${r3(mmol / ml)} M`;
  }
  const have = String(e.concentration || '').trim();
  if (have !== want) {
    add('浓度字段', `${e.code}：存着「${have || '空'}」，按溶剂行应为「${want || '空'}」`, () => {
      db.prepare('UPDATE experiments SET concentration = ? WHERE id = ?').run(want, e.id);
    });
  }
}

/* 2. 溶剂字段：必须跟投料表里 role=溶剂 的那几行一致 */
for (const e of exps) {
  const want = [...new Set(solventRows(e.id).map((r) => String(r.name).trim()))].join(' / ');
  const have = String(e.solvent || '').trim();
  if (have !== want && (have || want)) add('溶剂字段', `${e.code}：字段「${have}」 vs 投料表「${want}」`);
}

/* 3. 反应规模：要对得上某一步「1.0 eq 的底物」的 mmol（多步 / 多底物都不能拿合计来比） */
for (const e of exps) {
  const subs = rowsOf(e.id).filter((r) => r.role === '底物' && num(r.mmol) !== null);
  const bm = num(e.base_mmol);
  if (!subs.length) {
    if (bm !== null) add('规模字段', `${e.code}：base_mmol=${bm}，但投料表里没有带 mmol 的底物行`);
    continue;
  }
  const refs = subs.filter((r) => Math.abs((num(r.eq) ?? 1) - 1) <= 0.02).map((r) => num(r.mmol));
  const pool = refs.length ? refs : subs.map((r) => num(r.mmol));
  const hit = bm !== null && pool.some((v) => Math.abs(bm - v) <= Math.max(0.005, 0.02 * v));
  if (!hit) add('规模字段', `${e.code}：base_mmol=${bm} vs 底物 ${pool.map(r3).join(' / ')}`);
}

/* 4. 溶剂行只该填体积：有 mmol / 当量说明是「按当量折算」时代的残留 */
for (const e of exps) {
  for (const r of solventRows(e.id)) {
    if (num(r.mmol) !== null) add('溶剂行', `${e.code} / ${r.name}：溶剂行有 mmol=${r.mmol}`);
    if (num(r.eq) !== null) add('溶剂行', `${e.code} / ${r.name}：溶剂行有当量=${r.eq}`);
  }
}

/* 5. 悬空引用 / 分类错位 */
const cmpIds = new Set(cmps.map((c) => c.id));
for (const e of exps) {
  if (e.product_compound_id && !cmpIds.has(Number(e.product_compound_id))) {
    add('悬空引用', `${e.code}：产物化合物 ${e.product_compound_id} 不存在`);
  }
  if (e.category_id) {
    const c = cats.get(Number(e.category_id));
    if (!c) add('悬空引用', `${e.code}：分类 ${e.category_id} 不存在`);
    else if ((c.project || '') !== (e.project || '')) {
      add('分类错位', `${e.code}（课题 ${e.project || '共用'}）挂在分类「${c.name}」（课题 ${c.project || '共用'}）`);
    }
  }
  for (const r of rowsOf(e.id)) {
    if (r.compound_id && !cmpIds.has(Number(r.compound_id))) {
      add('悬空引用', `${e.code} / ${r.name}：compound_id=${r.compound_id} 不存在`);
    }
  }
}
for (const c of cmps) {
  if (!c.category_id) continue;
  const cat = cats.get(Number(c.category_id));
  if (!cat) add('悬空引用', `化合物 ${c.code}：分类 ${c.category_id} 不存在`);
  else if ((cat.project || '') !== (c.project || '')) {
    add('分类错位', `化合物 ${c.code}（课题 ${c.project || '共用'}）挂在分类「${cat.name}」（课题 ${cat.project || '共用'}）`);
  }
}

/* 6. 附件行在、磁盘上没文件（反过来：磁盘上多出来的文件不算错，那可能是回收站留的） */
for (const a of db.prepare('SELECT id, exp_id, filename FROM attachments').all()) {
  if (!fs.existsSync(path.join(DATA, 'attachments', String(a.exp_id), a.filename))) {
    add('缺文件', `附件 ${a.id}（记录 ${a.exp_id}）：${a.filename}`);
  }
}
for (const f of db.prepare('SELECT id, compound_id, filename FROM compound_files').all()) {
  if (!fs.existsSync(path.join(DATA, 'compounds', String(f.compound_id), f.filename))) {
    add('缺文件', `化合物文件 ${f.id}（化合物 ${f.compound_id}）：${f.filename}`);
  }
}

/* 7. 产率字段：取结果行里最高的那个 */
for (const e of exps) {
  let res = [];
  try {
    res = JSON.parse(e.results_json || '[]');
  } catch {
    add('产率字段', `${e.code}：results_json 不是合法 JSON`);
    continue;
  }
  const ys = res.map((r) => num(r.yield_pct)).filter((v) => v !== null);
  const top = ys.length ? Math.max(...ys) : null;
  const have = num(e.yield_pct);
  if (top !== null && have !== null && Math.abs(top - have) > 0.05) {
    add('产率字段', `${e.code}：yield_pct=${have} vs 结果行最高 ${top}`);
  }
}

/* 8. 缓存残留：指向已删记录 */
for (const r of db.prepare('SELECT exp_id FROM scheme_cache').all()) {
  if (!db.prepare('SELECT 1 x FROM experiments WHERE id = ?').get(r.exp_id)) {
    add('缓存残留', `scheme_cache 里有已删记录 ${r.exp_id}`, () => {
      db.prepare('DELETE FROM scheme_cache WHERE exp_id = ?').run(r.exp_id);
    });
  }
}

/* ---- 报告 ---- */
const counts = {
  记录: exps.length,
  化合物: cmps.length,
  附件: db.prepare('SELECT count(*) c FROM attachments').get().c,
  化合物文件: db.prepare('SELECT count(*) c FROM compound_files').get().c,
  回收站: db.prepare('SELECT count(*) c FROM trash').get().c,
};
console.log(`数据体检：${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
if (!problems.length) {
  console.log('没发现问题。');
  process.exit(0);
}
for (const p of problems) console.log(`- [${p.kind}] ${p.detail}`);

const fixable = problems.filter((p) => p.fix);
if (FIX) {
  for (const p of fixable) p.fix();
  console.log(`\n已修 ${fixable.length} 条派生字段，另外 ${problems.length - fixable.length} 条要人工看。`);
} else if (fixable.length) {
  console.log(`\n其中 ${fixable.length} 条是派生字段、可以直接修：node scripts/audit-data.mjs --fix`);
}
process.exit(FIX ? 0 : 1);
