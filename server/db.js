'use strict';

/**
 * 数据层。整本记录本 = 一个目录：
 *   data/eln.db        —— SQLite（结构化记录）
 *   data/attachments/  —— 原始文件（谱图、PDF、Bruker 文件夹…）
 * 备份时整个 data/ 目录拷走即可。
 */

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = process.env.ELN_DATA_DIR
  ? path.resolve(process.env.ELN_DATA_DIR)
  : path.join(__dirname, '..', 'data');
const ATTACH_DIR = path.join(DATA_DIR, 'attachments');
const COMPOUND_DIR = path.join(DATA_DIR, 'compounds');

fs.mkdirSync(ATTACH_DIR, { recursive: true });
fs.mkdirSync(COMPOUND_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'eln.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS experiments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT    NOT NULL UNIQUE,
  title          TEXT    NOT NULL DEFAULT '',
  date           TEXT    NOT NULL DEFAULT '',
  status         TEXT    NOT NULL DEFAULT '进行中',
  project        TEXT    NOT NULL DEFAULT '',
  rxn_type       TEXT    NOT NULL DEFAULT '',
  literature     TEXT    NOT NULL DEFAULT '',
  objective      TEXT    NOT NULL DEFAULT '',

  solvent        TEXT    NOT NULL DEFAULT '',
  concentration  TEXT    NOT NULL DEFAULT '',
  temperature    TEXT    NOT NULL DEFAULT '',
  duration       TEXT    NOT NULL DEFAULT '',
  atmosphere     TEXT    NOT NULL DEFAULT '',
  workup         TEXT    NOT NULL DEFAULT '',
  procedure      TEXT    NOT NULL DEFAULT '',

  product_name   TEXT    NOT NULL DEFAULT '',
  appearance     TEXT    NOT NULL DEFAULT '',
  yield_pct      REAL,
  dr_ee          TEXT    NOT NULL DEFAULT '',
  characterization TEXT  NOT NULL DEFAULT '',
  notes          TEXT    NOT NULL DEFAULT '',
  conclusion     TEXT    NOT NULL DEFAULT '',

  base_mmol      REAL,
  operator       TEXT    NOT NULL DEFAULT '',
  ambient_temp   TEXT    NOT NULL DEFAULT '',
  ambient_humid  TEXT    NOT NULL DEFAULT '',
  product_mass   REAL,
  product_mw     REAL,
  tlc_note       TEXT    NOT NULL DEFAULT '',
  steps_json     TEXT    NOT NULL DEFAULT '[]',
  locked         INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS reagents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id     INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL DEFAULT 0,
  step       INTEGER NOT NULL DEFAULT 1,
  role       TEXT    NOT NULL DEFAULT '',
  name       TEXT    NOT NULL DEFAULT '',
  mw         REAL,
  conc       REAL,
  density    REAL,
  eq         REAL,
  mmol       REAL,
  mass_mg    REAL,
  volume_ul  REAL,
  note       TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_reagents_exp ON reagents(exp_id);

CREATE TABLE IF NOT EXISTS attachments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id        INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  category      TEXT    NOT NULL DEFAULT 'other',
  filename      TEXT    NOT NULL,
  original_name TEXT    NOT NULL DEFAULT '',
  size          INTEGER NOT NULL DEFAULT 0,
  mime          TEXT    NOT NULL DEFAULT '',
  is_dir        INTEGER NOT NULL DEFAULT 0,
  note          TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attach_exp ON attachments(exp_id);

-- 记录页那张「按投料表生成的」内联 SVG 缓存：画过一次就存这里，下次打开直接拿，
-- 省掉等 openchemlib / Indigo 起来的那一下空白（用户报过「还会闪」）
CREATE TABLE IF NOT EXISTS scheme_cache (
  exp_id INTEGER PRIMARY KEY,
  sig    TEXT NOT NULL DEFAULT '',
  svg    TEXT NOT NULL DEFAULT '',
  at     TEXT
);

-- 记录快照：每次保存后留一版（整条记录 + 投料表 + 条件组），用来「回滚到某个时间点」。
-- 只留最近 30 版（服务端每次保存后 prune）；除了 exp_id 之外都存 JSON，方便整份塞回编辑器。
-- 用户手动从试剂库删掉的词条：记下 key，之后保存记录时**不要再 upsert 回去**
-- （用户：「试剂库会出现 Me3 这种的，我之前删掉了，不要出现这种情况」）
CREATE TABLE IF NOT EXISTS reagent_tombstones (
  key TEXT PRIMARY KEY,
  at  TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS exp_snapshots (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id INTEGER NOT NULL,
  at     TEXT NOT NULL,
  data   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exp_snaps ON exp_snapshots(exp_id, id DESC);

CREATE TABLE IF NOT EXISTS screenings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id     INTEGER REFERENCES experiments(id) ON DELETE SET NULL,
  title      TEXT    NOT NULL DEFAULT '',
  note       TEXT    NOT NULL DEFAULT '',
  vars_json  TEXT    NOT NULL DEFAULT '[]',
  entries_json TEXT  NOT NULL DEFAULT '[]',
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

/* 实验的「容器」：一个组装若干条实验。
   kind = repeat（同一条件重复/平行）| screen（筛条件）| scope（扩底物）
   以前只有一个 group_id 字符串，语义全靠 variant 文字，无法区分「重复」和「筛选」。 */
/* 排版板（自由画布）：一张板 = 一堆绝对定位的 items（TLC 图 / 反应式 / 文字）。
   坐标用 0.1mm 的整数（A4 = 2100 × 2970），屏幕按百分比显示、导 PDF 时 ÷10 得 mm。 */
CREATE TABLE IF NOT EXISTS boards (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL DEFAULT '',
  project    TEXT    NOT NULL DEFAULT '',
  page       TEXT    NOT NULL DEFAULT 'a4p',
  items_json TEXT    NOT NULL DEFAULT '[]',
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_boards_project ON boards(project);

CREATE TABLE IF NOT EXISTS exp_groups (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL DEFAULT 'repeat',
  title      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  exp_id    INTEGER,
  kind      TEXT NOT NULL DEFAULT '',
  detail    TEXT NOT NULL DEFAULT '',
  at        TEXT NOT NULL
);

/* 化合物库：自己做的底物 / 中间体 / 产物。
   一个化合物 = 编号 + 结构 + 表征 + TLC + 怎么做出来的；实验里可以直接引用。 */
CREATE TABLE IF NOT EXISTS compounds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT    NOT NULL DEFAULT '',
  name        TEXT    NOT NULL DEFAULT '',
  kind        TEXT    NOT NULL DEFAULT '底物',
  formula     TEXT    NOT NULL DEFAULT '',
  mw          REAL,
  appearance  TEXT    NOT NULL DEFAULT '',
  mp          TEXT    NOT NULL DEFAULT '',
  smiles      TEXT    NOT NULL DEFAULT '',
  nmr_h1      TEXT    NOT NULL DEFAULT '',
  nmr_c13     TEXT    NOT NULL DEFAULT '',
  nmr_other   TEXT    NOT NULL DEFAULT '',
  tlc_solvent TEXT    NOT NULL DEFAULT '',
  tlc_rf      TEXT    NOT NULL DEFAULT '',
  procedure   TEXT    NOT NULL DEFAULT '',
  notes       TEXT    NOT NULL DEFAULT '',
  standard_exp_id INTEGER,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_compounds_code ON compounds(code);

CREATE TABLE IF NOT EXISTS compound_files (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  compound_id   INTEGER NOT NULL REFERENCES compounds(id) ON DELETE CASCADE,
  category      TEXT    NOT NULL DEFAULT 'other',
  filename      TEXT    NOT NULL,
  original_name TEXT    NOT NULL DEFAULT '',
  size          INTEGER NOT NULL DEFAULT 0,
  mime          TEXT    NOT NULL DEFAULT '',
  is_dir        INTEGER NOT NULL DEFAULT 0,
  note          TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_compound_files ON compound_files(compound_id);

-- 分类：自己随手建的「文件夹」，实验和化合物都能挂一个
CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL DEFAULT '',
  -- 实验和化合物各用各的分类：experiment / compound
  scope      TEXT    NOT NULL DEFAULT 'experiment',
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL
);
`);

// 老库补列
/* 试剂库（登记表）：**输入过的**试剂都留一条，哪怕现在没有记录在用（引用数 0）。
   以前只是从投料行临时汇总，删掉记录就没了，用户要的是「输入过就一直留着」。 */
db.exec(`
CREATE TABLE IF NOT EXISTS reagent_lib (
  key        TEXT PRIMARY KEY,          -- lower(trim(name))
  name       TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT '',
  mw         REAL,
  conc       REAL,
  density    REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reagent_uses (
  key    TEXT NOT NULL,
  exp_id INTEGER NOT NULL,
  at     TEXT NOT NULL,
  PRIMARY KEY (key, exp_id)
);
/* 同一个试剂的「用法」标签：当量 / 组分（溶剂就是用量）。
   跟 reagent_uses 一样**只增不减**——记录后来改成别的当量、甚至删了，
   标签也留在库里，用户要的是「每次填得不一样就在原有的基础上加一个」。 */
CREATE TABLE IF NOT EXISTS reagent_variant_uses (
  key       TEXT NOT NULL,
  vkey      TEXT NOT NULL,   -- 溶剂 vol:2000；其余 1.2|试剂
  exp_id    INTEGER NOT NULL DEFAULT 0,
  eq        TEXT NOT NULL DEFAULT '',
  role      TEXT NOT NULL DEFAULT '',
  volume_ul REAL,
  at        TEXT NOT NULL,
  PRIMARY KEY (key, vkey, exp_id)
);
`);

/** 用法标签的唯一键：溶剂按用量（`vol:2000`），其余按「当量|组分」（`1.2|试剂`）。
 *  「1」和「1.0」算同一种用法，「10%」这种百分数原样留着。 */
function variantKey(role, eq, volumeUl) {
  const rl = String(role == null ? '' : role).trim();
  if (rl === '溶剂') {
    const n = Number(volumeUl);
    const ul = Number.isFinite(n) && n > 0 ? n : null;
    return { vkey: `vol:${ul == null ? '' : ul}`, eq: '', role: rl, ul };
  }
  const t = String(eq == null ? '' : eq).trim();
  const x = t ? Number(t) : NaN;
  const e = t ? (Number.isFinite(x) ? String(x) : t) : '';
  return { vkey: `${e}|${rl}`, eq: e, role: rl, ul: null };
}

function ensureColumn(table, name, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
/* 条件组：一次筛选批次里的 N 个条件（一条记录 = 一次筛选，共享投料表 / 一张 TLC 板）。
   `[{label, yield_pct, sel, note}]` —— 筛选表从这里拆行，不用为每个条件再建一条记录。 */
/* 投料表里的「变量」行：这一组分不是固定条件，而是本次筛选在变的东西（配体 / 碱 / 添加剂…）。
   值就是反应式上的占位符（`L` / `B` / `A`），箭头上写成 `[L]`。 */
ensureColumn('reagents', 'variable', "variable TEXT NOT NULL DEFAULT ''");
/* 排版板的「新版画布」（Excalidraw）场景：跟老的 items_json 并存，互不影响，随时能切回 */
ensureColumn('boards', 'scene_json', "scene_json TEXT NOT NULL DEFAULT ''");
/* 本次筛选还把哪些**字段**当变量（温度 / 时间…）：`[{key:'temperature', label:'T'}]`。
   投料行的变量存在 `reagents.variable`，两边合起来就是这张记录的「变量集合」。 */
ensureColumn('experiments', 'field_vars_json', "field_vars_json TEXT NOT NULL DEFAULT '[]'");
ensureColumn('experiments', 'conds_json', "conds_json TEXT NOT NULL DEFAULT '[]'");
ensureColumn('experiments', 'operator', "operator TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'ambient_temp', "ambient_temp TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'ambient_humid', "ambient_humid TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'product_mass', 'product_mass REAL');
ensureColumn('experiments', 'product_mw', 'product_mw REAL');
ensureColumn('experiments', 'tlc_note', "tlc_note TEXT NOT NULL DEFAULT ''");
// TLC 判断：小反应筛条件时常常「只看板子」，产率过几天才称；这一格是排在产率前面的一层结果
ensureColumn('experiments', 'tlc_verdict', "tlc_verdict TEXT NOT NULL DEFAULT ''");
// 结果区引用的那张板（attachments.id）：记录里不用铺一排在纸上，点开看大图就行
ensureColumn('experiments', 'tlc_shot_id', 'tlc_shot_id INTEGER');
ensureColumn('experiments', 'steps_json', "steps_json TEXT NOT NULL DEFAULT '[]'");
// 加料（补加试剂的时间点）和搅拌转速：以前是在库里手改的，没写迁移 →
// 新装一份数据库会因为「no such column: addition」直接起不来（造演示数据时踩到）
ensureColumn('experiments', 'addition', "addition TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'stir_rate', "stir_rate TEXT NOT NULL DEFAULT ''");
// 粗产物 / 中间体这类「不计产率」：只记质量，不显示也不统计产率
ensureColumn('experiments', 'no_yield', 'no_yield INTEGER NOT NULL DEFAULT 0');
// 记录类型：原料 / 试反应 / 条件筛选 / 底物扩展（并行，不是阶段）；空 = 通用版式
ensureColumn('experiments', 'kind', "kind TEXT NOT NULL DEFAULT ''");
// 条件行补两栏：用什么装置、有没有光照（自由文本，导出/打印一起走）
ensureColumn('experiments', 'apparatus', "apparatus TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'light', "light TEXT NOT NULL DEFAULT ''");
// TLC 点表：每张 TLC 图一张（行 = 化合物点，ys = 各 Entry 的产率 %；main = 主化合物）
ensureColumn('attachments', 'spots_json', "spots_json TEXT NOT NULL DEFAULT ''");
// 筛选表也归属课题（跟实验同一套规矩）：空串 = 共用课题。
// 老表没有这列，按表里第一条实验的课题补一次（幂等，每次启动扫一遍没有 project 的）
ensureColumn('screenings', 'project', "project TEXT NOT NULL DEFAULT ''");
// 筛选表的「基准条件」：'{"exp_id":..,"cond":..}' 选哪一行 / '{"none":true}' 不设 / NULL = 第一行（老口径）
ensureColumn('screenings', 'base_json', 'base_json TEXT');
// 大表套小表：一张筛选表分多节（每节各自一个基准）——groups_json = [{id,title,base}]，
// entries_json 的每行带 group 指向某节。空数组 / 没这列 = 老的一张表一个基准。
ensureColumn('screenings', 'groups_json', "groups_json TEXT NOT NULL DEFAULT ''");
// 筛选表脚注：{std:{mark:'[a]',text:'…'}, yield:{mark:'[b]',text:'…'}}；空 = 用内置文字，mark 空串 = 隐藏该角标
ensureColumn('screenings', 'footnotes_json', "footnotes_json TEXT NOT NULL DEFAULT ''");
{
  const rows = db.prepare("SELECT id, entries_json FROM screenings WHERE project = ''").all();
  const upd = db.prepare('UPDATE screenings SET project = ? WHERE id = ?');
  const projOf = db.prepare('SELECT project FROM experiments WHERE id = ?');
  for (const r of rows) {
    let list = [];
    try { list = JSON.parse(r.entries_json || '[]'); } catch { list = []; }
    const first = Number((list[0] || {}).exp_id);
    if (!Number.isFinite(first) || first <= 0) continue;
    const e = projOf.get(first);
    if (e && e.project) upd.run(e.project, r.id);
  }
}
// 第一次跑试剂库表时，把已有的投料行灌进去（老数据也要有底子）；之后由保存时增量登记
{
  const rows = db
    .prepare("SELECT exp_id, name, role, mw, conc, density FROM reagents WHERE trim(name) <> '' ORDER BY id")
    .all();
  if (rows.length && !db.prepare('SELECT 1 AS x FROM reagent_lib LIMIT 1').get()) {
    const ts = new Date().toISOString();
    const upLib = db.prepare(
      `INSERT INTO reagent_lib(key, name, role, mw, conc, density, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT(key) DO UPDATE SET
         role = CASE WHEN reagent_lib.role = '' THEN excluded.role ELSE reagent_lib.role END,
         mw = COALESCE(excluded.mw, reagent_lib.mw),
         conc = COALESCE(excluded.conc, reagent_lib.conc),
         density = COALESCE(excluded.density, reagent_lib.density),
         updated_at = excluded.updated_at`
    );
    const upUse = db.prepare('INSERT OR IGNORE INTO reagent_uses(key, exp_id, at) VALUES (?,?,?)');
    for (const r of rows) {
      const name = String(r.name).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      upLib.run(key, name, String(r.role || ''), r.mw ?? null, r.conc ?? null, r.density ?? null, ts, ts);
      if (r.exp_id) upUse.run(key, r.exp_id, ts);
    }
  }
}
// 一次性把现有投料行的「用法」灌进标签表；之后只靠保存时追加（有 `migr:` 标记，删掉的标签不会被重新灌回来）
/* 反应式排版改过就 +1：老缓存里的 SVG 是按旧排版画的，不清掉会一直显示旧图
   （用户报「反应式上的条件超出了」，改了排版却看不到变化，就是缓存没失效）。
   注意：不只是「看着不对」，缓存里那张是真的把字画出了箭头区域。 */
const SCHEME_LAYOUT_VER = 5;
if (Number(getSetting('migr:scheme_layout_ver') || 0) < SCHEME_LAYOUT_VER) {
  try {
    db.exec('DELETE FROM scheme_cache');
  } catch {
    /* 还没有这张表就算了 */
  }
  setSetting('migr:scheme_layout_ver', String(SCHEME_LAYOUT_VER));
}

if (!getSetting('migr:variant_uses')) {
  const rows = db
    .prepare("SELECT exp_id, name, role, eq, volume_ul FROM reagents WHERE trim(name) <> '' ORDER BY id")
    .all();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO reagent_variant_uses(key, vkey, exp_id, eq, role, volume_ul, at)
     VALUES (?,?,?,?,?,?,?)`
  );
  const ts = new Date().toISOString();
  for (const r of rows) {
    const name = String(r.name).trim();
    if (!name) continue;
    const v = variantKey(r.role, r.eq, r.volume_ul);
    ins.run(name.toLowerCase(), v.vkey, Number(r.exp_id) || 0, v.eq, v.role, v.ul, ts);
  }
  setSetting('migr:variant_uses', '1');
}

/* 变量格（条件组）里的试剂也算「用过」（2026-12-14）：它们不进投料表，以前
   `reagent_uses` / `reagent_variant_uses` 里根本没有它们 —— 试剂库上显示「用 0 次、最近使用 —」，
   用户报过「这边没有显示用量」。这条迁移把老记录补一遍（幂等，OR IGNORE）。 */
if (!getSetting('migr:condvar_uses')) {
  const exps = db
    .prepare("SELECT id, conds_json FROM experiments WHERE json_valid(conds_json) AND trim(conds_json) NOT IN ('', '[]')")
    .all();
  const insLib = db.prepare(
    `INSERT INTO reagent_lib(key, name, role, mw, conc, density, created_at, updated_at)
     VALUES (?,?,?,NULL,NULL,NULL,?,?)
     ON CONFLICT(key) DO UPDATE SET
       role = CASE WHEN reagent_lib.role = '' THEN excluded.role ELSE reagent_lib.role END`
  );
  const insUse = db.prepare('INSERT OR IGNORE INTO reagent_uses(key, exp_id, at) VALUES (?,?,?)');
  const insVar = db.prepare(
    `INSERT OR IGNORE INTO reagent_variant_uses(key, vkey, exp_id, eq, role, volume_ul, at)
     VALUES (?,?,?,?,?,?,?)`
  );
  const ts = new Date().toISOString();
  for (const e of exps) {
    let conds = [];
    try {
      conds = JSON.parse(e.conds_json) || [];
    } catch {
      continue;
    }
    const roleOf = new Map(
      db
        .prepare("SELECT DISTINCT variable, role FROM reagents WHERE exp_id = ? AND trim(IFNULL(variable, '')) <> ''")
        .all(e.id)
        .map((v) => [String(v.variable), String(v.role)])
    );
    for (const c of conds || []) {
      for (const [ph, raw] of Object.entries((c && c.vars) || {})) {
        const name = String(raw || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const role = roleOf.get(String(ph)) || '';
        insLib.run(key, name, role, ts, ts);
        insUse.run(key, e.id, ts);
        const v = variantKey(role, (c.varEq || {})[ph], null);
        insVar.run(key, v.vkey, e.id, v.eq, v.role, v.ul, ts);
      }
    }
  }
  setSetting('migr:condvar_uses', '1');
}
ensureColumn('reagents', 'conc', 'conc REAL');
ensureColumn('reagents', 'step', 'step INTEGER NOT NULL DEFAULT 1');
// 试剂库的「核对」留痕：checked_at = 最近一次联网核对的时刻，check_state = ok / miss。
// 空着 = 还没核过（新试剂第一次进库会自动核一次，查不到的也记下，免得每次保存都去敲网）
// 手填过的字段（`mw` / `density`，逗号分隔）：手动改过的值不再被联网核对覆盖
ensureColumn('reagent_lib', 'manual', "manual TEXT NOT NULL DEFAULT ''");
// 固体：**不按密度折体积**。PubChem 给的「Density」对固体是结晶密度（TsCl 1.3325），
// 拿它把 4.29 g 折成「3.22 mL」是错的（用户报过），所以单记一个标记。
ensureColumn('reagent_lib', 'solid', 'solid INTEGER NOT NULL DEFAULT 0');
ensureColumn('reagent_lib', 'checked_at', 'checked_at TEXT');
ensureColumn('reagent_lib', 'check_state', "check_state TEXT NOT NULL DEFAULT ''");
// 试剂库的「实际名字 / CAS」：name 仍是记录里显示、保存用的简写（键也按它）；
// 全名只用来认人 / 搜索，显示还是用 name。
ensureColumn('reagent_lib', 'full_name', "full_name TEXT NOT NULL DEFAULT ''");
ensureColumn('reagent_lib', 'cas', "cas TEXT NOT NULL DEFAULT ''");
// 投料行可以指向化合物库里的化合物；实验产物也可以
ensureColumn('reagents', 'compound_id', 'compound_id INTEGER');
ensureColumn('experiments', 'product_compound_id', 'product_compound_id INTEGER');
// 平行组：重复 / 控制变量实验共用同一个 group_id，纸面左侧的书签就是它；
// 空串 = 没有平行实验（单条记录）
ensureColumn('experiments', 'group_id', "group_id TEXT NOT NULL DEFAULT ''");
// 画板里画出来的反应式本体（RXN），存着下次能接着改；图本身是 scheme 附件
ensureColumn('experiments', 'scheme_rxn', "scheme_rxn TEXT NOT NULL DEFAULT ''");
// 同一条反应式的 SMILES（`A.B>>C`）：RXN 用来还原画板版式，SMILES 用来认反应物 / 产物
ensureColumn('experiments', 'scheme_smiles', "scheme_smiles TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'lit_note', "lit_note TEXT NOT NULL DEFAULT ''");
// 化合物的「标准实验」：当初在哪条实验里做出来的
ensureColumn('compounds', 'standard_exp_id', 'standard_exp_id INTEGER');
// 记录可以归到一个分类里（没归就是未分类）
ensureColumn('experiments', 'category_id', 'category_id INTEGER');
ensureColumn('compounds', 'category_id', 'category_id INTEGER');
// 手动排序：卡片墙里拖动后的位置（越小越靠前）
ensureColumn('experiments', 'sort_index', 'sort_index REAL');
ensureColumn('compounds', 'sort_index', 'sort_index REAL');
// 化合物挂在哪个课题下：只有关掉「跨课题共用」才写值，空串 = 本子里的公共库
ensureColumn('compounds', 'project', "project TEXT NOT NULL DEFAULT ''");
// CAS 号：从 PubChem 查出来顺手存着（`/api/lookup`），方便以后对试剂 / 查 ChemicalBook
ensureColumn('compounds', 'cas', "cas TEXT NOT NULL DEFAULT ''");

/* 改动留痕：events 原来只给实验用（exp_id），现在实验和化合物共用一张表。
   entity/entity_id 记录「改的是哪一条」，fields 是这次改到的字段名（JSON 数组，去重后给界面读）。 */
ensureColumn('events', 'entity', "entity TEXT NOT NULL DEFAULT 'experiment'");
ensureColumn('events', 'entity_id', 'entity_id INTEGER');
ensureColumn('events', 'fields', "fields TEXT NOT NULL DEFAULT ''");
// 改前 / 改后：[{f:'yield_pct', o:'71', n:'78'}]（长文本截断存，别把库撑大）
ensureColumn('events', 'changes', "changes TEXT NOT NULL DEFAULT ''");
db.exec("UPDATE events SET entity_id = exp_id WHERE entity_id IS NULL AND exp_id IS NOT NULL");
db.exec("CREATE INDEX IF NOT EXISTS idx_events_entity ON events(entity, entity_id, id)");

/* 回收站：删掉的东西不进黑洞。
   整条记录（含投料表 / 附件清单 / 相关链接）存成 JSON 快照，原表里的行真删；
   附件和化合物目录的文件留在盘上，等「彻底删除」时才真删。
   这样正常查询不用到处加 deleted 过滤，也不会漏掉某处让删掉的记录重新冒出来。 */
db.exec(`
CREATE TABLE IF NOT EXISTS trash (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  entity    TEXT    NOT NULL DEFAULT 'experiment',
  entity_id INTEGER NOT NULL,
  label     TEXT    NOT NULL DEFAULT '',
  data      TEXT    NOT NULL DEFAULT '{}',
  at        TEXT    NOT NULL
);
`);

// 选择性是怎么测出来的（SI 里必写）；ee 另存一个数值，方便排序 / 统计 / 做表
ensureColumn('experiments', 'ee_pct', 'ee_pct REAL');
ensureColumn('experiments', 'sel_method', "sel_method TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'sel_condition', "sel_condition TEXT NOT NULL DEFAULT ''");
ensureColumn('experiments', 'sel_rt', "sel_rt TEXT NOT NULL DEFAULT ''");
// 化合物表征：HRMS / IR / 旋光（mp 原来就有）
ensureColumn('compounds', 'hrms', "hrms TEXT NOT NULL DEFAULT ''");
ensureColumn('compounds', 'ir', "ir TEXT NOT NULL DEFAULT ''");
ensureColumn('compounds', 'rotation', "rotation TEXT NOT NULL DEFAULT ''");
// 画板那版的 molfile（带真实坐标）：重新打开画板时喂给它，才不会又被重排一遍。
// 只存 SMILES 的话 Ketcher / Indigo 会按自己的算法重新摆一次，用户画的样子就没了。
ensureColumn('compounds', 'mol', "mol TEXT NOT NULL DEFAULT ''");
// 化合物「来源」的手选值（空 = 跟随来源记录自动算，见 lib/ui.js 的 compoundSourceLabel）
ensureColumn('compounds', 'source_label', "source_label TEXT NOT NULL DEFAULT ''");

// 反应式缓存要跟着「结构改过没有」失效：sig 只由投料表字段拼出来，用户回画板改了产物结构
// （尤其是加了 / 去了缩写标签）以后 sig 不变，缓存里那张图还会被贴出来，看着就是「莫名其妙变了」。
// 存一份结构指纹（化合物 id + updated_at），读缓存时比一下，对不上就丢掉重画。
ensureColumn('scheme_cache', 'fp', "fp TEXT NOT NULL DEFAULT ''");

// 两步反应：一条记录指向它的「上一步」（另一条记录），串成链。
// 不在投料表里硬塞两个 step —— 用户说那样不好看，两步本来就是两次投料 / 两次后处理。
ensureColumn('experiments', 'prev_exp_id', 'prev_exp_id INTEGER');
// 反应式要不要连上一步一起画（0 = 只画这一段，1 = A→B→C 一张图）
ensureColumn('experiments', 'chain_draw', 'chain_draw INTEGER NOT NULL DEFAULT 0');

// 记录页第 3 页「文献」：文献里的标准条件（催化剂/配体/碱/溶剂/温度/时间/产率），
// 存成一个小 JSON —— 全是手填的短字符串，不值得开七列。
ensureColumn('experiments', 'lit_cond_json', "lit_cond_json TEXT NOT NULL DEFAULT '{}'");

// **实验编号不再唯一**：编号只是「我在纸本上写的那个号」，允许两条写同一个号；
// 真正区分记录的是 id。老表的 UNIQUE 写在列上，SQLite 改不了列约束，只能
// 建新表 → 拷数据 → 换名 来一次（只在这个约束还在的时候跑）。
(function dropCodeUnique() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='experiments'").get();
  if (!row || !/code\s+TEXT\s+NOT NULL\s+UNIQUE/i.test(String(row.sql))) return;
  const cols = db.prepare('PRAGMA table_info(experiments)').all().map((c) => c.name).join(', ');
  const indexes = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='experiments' AND sql IS NOT NULL")
    .all()
    .map((r) => r.sql);
  const ddl = String(row.sql)
    .replace(/^CREATE TABLE (?:IF NOT EXISTS )?["`]?experiments["`]?/i, 'CREATE TABLE experiments_new')
    .replace(/code\s+TEXT\s+NOT NULL\s+UNIQUE/i, 'code TEXT NOT NULL');
  // **必须先关外键**：`reagents` / `attachments` 指着 experiments 且是 ON DELETE CASCADE，
  // 开着外键 DROP TABLE 会把它们的行一起级联删掉。这个 PRAGMA 不能在事务里改。
  // AUTOINCREMENT 的「已经用到几号」比现存最大的 id 高（删过记录就是这种情况），
  // 拷数据只会把它压回 max(id)，所以先记下来、建完再写回去。id 绝不能被删掉的号重新用上：
  // 回收站 / 留痕表里都还按 id 记着那些记录。
  const oldSeq = Number(
    (db.prepare("SELECT seq FROM sqlite_sequence WHERE name='experiments'").get() || {}).seq || 0
  );
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(ddl);
    db.exec(`INSERT INTO experiments_new (${cols}) SELECT ${cols} FROM experiments`);
    db.exec('DROP TABLE experiments');
    db.exec('ALTER TABLE experiments_new RENAME TO experiments');
    for (const sql of indexes) db.exec(sql);
    db.exec('COMMIT');
    const maxId = Number((db.prepare('SELECT MAX(id) AS m FROM experiments').get() || {}).m || 0);
    const seq = Math.max(oldSeq, maxId);
    db.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = 'experiments'").run(seq);
    db.prepare("INSERT INTO sqlite_sequence(name, seq) SELECT 'experiments', ? WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'experiments')").run(seq);
  } catch (e) {
    db.exec('ROLLBACK');
    db.exec('PRAGMA foreign_keys = ON');
    throw e;
  }
  db.exec('PRAGMA foreign_keys = ON');
})();

// 平行组里组员行的先后：`order_json` 是一个 id 数组（`[311,183,318]`），空 = 按创建先后。
// 组员行可以拖着换位置（用户要的），跟日期无关——日期只是卡片角上的一个数。
ensureColumn('exp_groups', 'order_json', "order_json TEXT NOT NULL DEFAULT ''");

// 分类挂在课题下：'' = 共用（每个课题都看得到），否则只在该课题里出现。
// 老数据全是 ''，等于先都当共用，新建的分类才跟当前课题走。
ensureColumn('categories', 'project', "project TEXT NOT NULL DEFAULT ''");
db.exec('CREATE INDEX IF NOT EXISTS idx_categories_scope ON categories(scope, project, position)');

// 化合物编号唯一（空编号不算，老库允许留白）。
// 老库里如果已经撞号，唯一索引建不上——只提示，不能让服务起不来；写入时另有一道查重。
try {
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_compounds_code_uq ON compounds(code) WHERE code <> ''");
} catch (e) {
  console.warn('[eln] 化合物编号有重复，唯一索引没建上（保存时仍会查重）：', e.message);
}

// 分类原来实验和化合物共用一套，拆成两套：按当前实际用途归位
{
  const hadScope = db.prepare('PRAGMA table_info(categories)').all().some((c) => c.name === 'scope');
  ensureColumn('categories', 'scope', "scope TEXT NOT NULL DEFAULT 'experiment'");
  if (!hadScope) {
    const now = new Date().toISOString();
    for (const g of db.prepare('SELECT id, name FROM categories').all()) {
      const usedByExp = db.prepare('SELECT COUNT(*) AS n FROM experiments WHERE category_id = ?').get(g.id).n;
      const usedByCmp = db.prepare('SELECT COUNT(*) AS n FROM compounds WHERE category_id = ?').get(g.id).n;
      if (usedByCmp && !usedByExp) {
        db.prepare("UPDATE categories SET scope = 'compound' WHERE id = ?").run(g.id);
      } else if (usedByCmp && usedByExp) {
        // 两边都在用：化合物这边复制一份，再把化合物挪过去
        const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM categories').get().p;
        const created = db
          .prepare("INSERT INTO categories(name, scope, position, created_at) VALUES (?, 'compound', ?, ?)")
          .run(g.name, pos, now);
        db.prepare('UPDATE compounds SET category_id = ? WHERE category_id = ?').run(created.lastInsertRowid, g.id);
      }
    }
  }
}

// 老库：按原来看到的样子给每行铺一次顺序，之后拖动才有意义
for (const [table, orderSql] of [
  ['experiments', 'date DESC, id DESC'],
  ['compounds', 'code COLLATE NOCASE, id'],
]) {
  const missing = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE sort_index IS NULL`).get().n;
  if (!missing) continue;
  const rows = db.prepare(`SELECT id FROM ${table} ORDER BY ${orderSql}`).all();
  const upd = db.prepare(`UPDATE ${table} SET sort_index = ? WHERE id = ?`);
  rows.forEach((r, i) => upd.run(i, r.id));
}

// 状态用词改成 进行中 / 已完成 / 部分完成 / 失败 / 重复
db.exec("UPDATE experiments SET status = '已完成' WHERE status = '成功'");
db.exec("UPDATE experiments SET status = '部分完成' WHERE status = '部分成功'");

const DEFAULT_SETTINGS = {
  code_prefix: 'EXP',
  lab_heading: '方法学实验记录',
  owner_name: '',
  group_name: '',
  // 瓶子标签上二维码指向哪里；留空就自动用本机局域网地址
  label_base_url: '',
  // 允许手机/局域网访问（0/1）：改了要重启服务才生效
  lan_access: '0',
};

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : undefined;
}

function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}

function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const row of db.prepare('SELECT key, value FROM settings').all()) {
    // seq:/prefix:/proj: 是计数器与课题级覆盖，projects_json 是课题清单，都不算「设置」
    if (row.key.startsWith('seq:') || row.key.startsWith('prefix:') || row.key.startsWith('proj:') || row.key.startsWith('migr:') || row.key === 'projects_json') continue;
    out[row.key] = row.value;
  }
  return out;
}

function initSettings() {
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    if (getSetting(k) === undefined) setSetting(k, v);
  }
}

/** 这个课题里已经用到的最大编号（`<前缀>-<数字>` 里那个数字） */
function maxCodeNumber(prefix, project) {
  const re = new RegExp(`^${String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`);
  let max = 0;
  for (const r of db.prepare('SELECT code FROM experiments WHERE project = ?').all(project)) {
    const m = re.exec(String(r.code ?? ''));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/**
 * 取一个这个课题下还没用过的实验编号——**编号按课题分开数**：
 * 每次都从「这个课题里同前缀的最大号 + 1」开始，所以每个课题都从 xxxx-0001 起，
 * 互不干扰，删掉最新那条时号也会收回来（不再一路往上涨）。
 */
function nextCode(prefix, project = '') {
  let n = maxCodeNumber(prefix, project);
  // 跳过已被占用的号（手工改过编号、或两个课题恰好用了同一个前缀）。
  // 不再补零：新编号就是 `前缀-1`、`前缀-2` 这样，老记录里的 `EXP-0021` 保持原样。
  for (;;) {
    n += 1;
    const code = `${prefix}-${n}`;
    if (!db.prepare('SELECT 1 AS x FROM experiments WHERE code = ?').get(code)) break;
  }
  return `${prefix}-${n}`;
}

/**
 * 记一条改动留痕。
 * @param entity 'experiment' | 'compound'
 * @param kind   create / edit / attach / lock / unlock / duplicate / trash / restore / purge
 * @param detail 给人看的一句话（增删附件、锁定之类）
 * @param fields 改到的字段名数组（只有 kind='edit' 才有）
 */
function logEvent(entity, entityId, kind, { detail = '', fields = [], changes = [] } = {}) {
  db.prepare(
    'INSERT INTO events(exp_id, entity, entity_id, kind, detail, fields, changes, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    entity === 'experiment' ? entityId ?? null : null,
    entity,
    entityId ?? null,
    kind,
    detail || '',
    fields.length ? JSON.stringify(fields) : '',
    changes.length ? JSON.stringify(changes) : '',
    new Date().toISOString()
  );
}

/** 连续编辑合并成一条：同一个 5 分钟窗口里改的东西算一次，不然历史会被自动保存刷成几百行 */
const EDIT_MERGE_MS = 5 * 60 * 1000;

/**
 * 记一次「改了记录」。changes = [{ f: 字段名, o: 改前, n: 改后 }]
 * 同一个 5 分钟窗口里对同一个字段的连续改动，保留最初的改前值、刷新改后值
 * ——「71 → 78 → 80」最终显示成「71 → 80」，这才是这次编辑真正变动了多少。
 */
function logEdit(entity, entityId, changes) {
  if (!changes.length) return;
  const fields = [...new Set(changes.map((c) => c.f))];
  const last = db
    .prepare(
      "SELECT id, fields, changes, at FROM events WHERE entity = ? AND entity_id = ? AND kind = 'edit' ORDER BY id DESC LIMIT 1"
    )
    .get(entity, entityId);
  const now = Date.now();
  if (last && now - new Date(last.at).getTime() < EDIT_MERGE_MS) {
    let prevFields = [];
    let prevChanges = [];
    try {
      prevFields = JSON.parse(last.fields || '[]');
      prevChanges = JSON.parse(last.changes || '[]');
    } catch {
      prevFields = [];
      prevChanges = [];
    }
    const merged = [...prevChanges];
    for (const c of changes) {
      const hit = merged.find((x) => x.f === c.f);
      if (hit) {
        // 合并时「改后」要连完整值一起换掉——只换显示文字的话，
        // `nf` 会停在第一次的值上，「改回去」就拿错数据（踩过）
        hit.n = c.n;
        hit.nf = c.nf;
      } else merged.push(c);
    }
    db.prepare('UPDATE events SET fields = ?, changes = ?, at = ? WHERE id = ?').run(
      JSON.stringify([...new Set([...prevFields, ...fields])]),
      JSON.stringify(merged),
      new Date(now).toISOString(),
      last.id
    );
    return;
  }
  logEvent(entity, entityId, 'edit', { fields, changes });
}

/** 一条记录的改动历史（新到旧） */
function historyFor(entity, entityId, limit = 200) {
  return db
    .prepare('SELECT id, kind, detail, fields, changes, at FROM events WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT ?')
    .all(entity, entityId, Number(limit) || 200);
}

// 「分类与化合物跨课题共用」这个开关已去掉：分类与化合物都严格按课题走，
// project = '' 就是「共用课题」本身（在「全部课题」里新建的记录落进去）。
// 顺手清掉老的两个键，免得设置里还留着没人读的值。
db.prepare("DELETE FROM settings WHERE key IN ('shared_mode', 'compound_shared')").run();

initSettings();

module.exports = {
  db,
  DATA_DIR,
  ATTACH_DIR,
  COMPOUND_DIR,
  getSetting,
  setSetting,
  allSettings,
  nextCode,
  logEvent,
  logEdit,
  historyFor,
  variantKey,
  DEFAULT_SETTINGS,
};
