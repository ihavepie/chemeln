/** 后端接口：路径和参数跟 v1 完全一致。 */

/**
 * 所有请求都走这里。
 * `@param` 写全是有用的：不写的话 tsc 会把 opts 的类型推成默认值 `{}` 那一套，
 * 于是每一处 `{ body }` 都被报「不允许的属性」（一开 checkJs 就 100+ 条这种噪音）。
 * @param {string} path
 * @param {{ method?: string, body?: any, keepalive?: boolean }} [opts]
 * @returns {Promise<any>}
 */
async function request(path, opts = {}) {
  const { method = 'GET', body, keepalive = false } = opts;
  /** @type {RequestInit} */
  const init = { method, headers: {} };
  if (keepalive) init.keepalive = true;   // 关页面时补推（页面已经没了，请求还得走完）
  if (body !== undefined) {
    if (body instanceof FormData) init.body = body;
    else {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error('无法连接到记录本服务，确认终端窗口还开着');
  }
  const text = await res.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

/** 发一个 JSON 请求拿二进制（PDF / PNG） */
async function binary(url, body, fallbackMsg) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) {
    let msg = fallbackMsg;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* 保持默认提示 */
    }
    throw new Error(msg);
  }
  return res.blob();
}

export const api = {
  bootstrap: (project = '') =>
    request(`/api/bootstrap${project ? `?project=${encodeURIComponent(project)}` : ''}`),
  // 返回整个响应：课题里改标题会顺带改名，前端要拿 renamedTo 切过去
  saveSettings: (body) => request('/api/settings', { method: 'PUT', body }),

  /* 本地 OCR：读图上的手写字（服务端调系统 Vision，不联网） */
  ocrPhoto: (body) => request('/api/ocr', { method: 'POST', body }),

  /* 结构信息查询：服务端去问 PubChem（带本地缓存），smiles / inchikey / q 三选一 */
  lookup: (/** @type {{smiles?: string, inchikey?: string, q?: string}} */ { smiles, inchikey, q } = {}) => {
    const p = new URLSearchParams();
    if (smiles) p.set('smiles', smiles);
    else if (inchikey) p.set('inchikey', inchikey);
    else if (q) p.set('q', q);
    return request(`/api/lookup?${p.toString()}`);
  },

  /* 本机 → 服务器 单向同步（只有主库那台有这个接口） */
  syncServer: () => request('/api/sync/server', { method: 'POST' }),

  /* 排版板（自由画布）：一张板 = 一堆绝对定位的素材 */
  boards: (project = '') => request(`/api/boards${project ? `?project=${encodeURIComponent(project)}` : ''}`),
  // 这个课题的那张板（没有就当场建一张）——一张板的设计：/boards 拿到 id 就跳过去
  currentBoard: (project) => request(`/api/board/current?project=${encodeURIComponent(project || '')}`).then((d) => d.board),
  board: (id) => request(`/api/boards/${id}`),
  createBoard: (body) => request('/api/boards', { method: 'POST', body }),
  saveBoard: (id, body, opts = {}) => request(`/api/boards/${id}`, { method: 'PUT', body, keepalive: !!opts.keepalive }),
  deleteBoard: (id) => request(`/api/boards/${id}`, { method: 'DELETE' }),

  /* 素材抽屉：本课题所有 TLC 板子（带记录编号） */
  tlc: (project = '') => request(`/api/tlc${project ? `?project=${encodeURIComponent(project)}` : ''}`),

  /* 截图 / 截图做成的 PDF：返回二进制，不走 JSON */
  snapshotPng: async (body) => binary('/api/snapshot/png', body, '截图失败'),
  snapshotPdf: async (body) => binary('/api/snapshot/pdf', body, 'PDF 生成失败'),

  /* 自己生成 PDF：返回二进制，不走 JSON */
  printPdf: async (body) => {
    const res = await fetch('/api/print/pdf', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = '生成 PDF 失败';
      try {
        msg = (await res.json()).error || msg;
      } catch {
        /* 保持默认提示 */
      }
      throw new Error(msg);
    }
    return res.blob();
  },

  /* 课题：清单跟着 bootstrap 走，这里只管新建和删空课题 */
  projects: () => request('/api/projects').then((d) => d.items || []),
  createProject: (body) => request('/api/projects', { method: 'POST', body }).then((d) => d.items || []),
  renameProject: (name, newName) =>
    request(`/api/projects/${encodeURIComponent(name)}`, { method: 'PUT', body: { name: newName } }).then((d) => d.items || []),
  /** withRecords = 连这个课题里的记录 / 化合物一起移到回收站（分类一并删掉） */
  deleteProject: (name, opts = {}) =>
    request(`/api/projects/${encodeURIComponent(name)}${opts.withRecords ? '?withRecords=1' : ''}`, {
      method: 'DELETE',
    }).then((d) => d.items || []),

  /** 列表带总数：items 可能被服务端的 LIMIT 截断，total 是「符合筛选的全部条数」 */
  experimentsPage: (query = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v) p.set(k, v);
    return request(`/api/experiments?${p}`).then((d) => ({
      items: d.items || [],
      total: d.total ?? (d.items || []).length,
    }));
  },
  experiments: (query = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v) p.set(k, v);
    return request(`/api/experiments?${p}`).then((d) => d.items || []);
  },
  experiment: (id) => request(`/api/experiments/${id}`).then((d) => d.experiment),
  createExperiment: (body) => request('/api/experiments', { method: 'POST', body }).then((d) => d.experiment),
  saveExperiment: (id, body) => request(`/api/experiments/${id}`, { method: 'PUT', body }).then((d) => d.experiment),
  // 记录快照（每次保存留一版，能回滚到某个时间点）
  snapshots: (id) => request(`/api/experiments/${id}/snapshots`).then((d) => d.items || []),
  snapshot: (id, sid) => request(`/api/experiments/${id}/snapshots/${sid}`).then((d) => d.snapshot),
  deleteSnapshot: (id, sid) => request(`/api/experiments/${id}/snapshots/${sid}`, { method: 'DELETE' }),
  // 回滚前先给「现在这一版」拍一张，保证还能再滚回来
  captureSnapshot: (id) => request(`/api/experiments/${id}/snapshots`, { method: 'POST' }),
  // 整库快照（.backups/ 里那几份）：列表 / 立即备份 / 按份恢复
  dataSnapshots: () => request('/api/data-snapshots'),
  backupNow: () => request('/api/data-snapshots', { method: 'POST' }),
  restoreData: (dir) => request('/api/data-restore', { method: 'POST', body: { dir } }),
  deleteExperiment: (id) => request(`/api/experiments/${id}`, { method: 'DELETE' }),
  lock: (id, locked) => request(`/api/experiments/${id}/lock`, { method: 'POST', body: { locked } }).then((d) => d.experiment),
  duplicate: (id) => request(`/api/experiments/${id}/duplicate`, { method: 'POST' }).then((d) => d.experiment),
  /* 平行实验：同一条实验再做一次 / 只换一个变量，进同一个平行组 */
  parallel: (id) => request(`/api/experiments/${id}/parallel`, { method: 'POST', body: {} }).then((d) => d.experiment),
  moveExperiment: (id, body) => request(`/api/experiments/${id}/move`, { method: 'POST', body }).then((d) => d.experiment),

  // 把历史里某个条目改回「改之前」的值（改不回去的字段服务端会跳过）
  historyRestore: (entity, id, body) => request(`/api/history/${entity}/${id}/restore`, { method: 'POST', body }),
  upload: (id, formData) => request(`/api/experiments/${id}/attachments`, { method: 'POST', body: formData }),
  uploadPath: (id, body) => request(`/api/experiments/${id}/attachments/path`, { method: 'POST', body }),
  /* 谱图库：把所有「谱图类」附件（实验的 + 化合物的）拉成一张表 */
  spectra: (query = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== '' && v != null) p.set(k, String(v));
    const qs = p.toString();
    return request(`/api/spectra${qs ? `?${qs}` : ''}`);
  },
  updateAttachment: (id, body) => request(`/api/attachments/${id}`, { method: 'PUT', body }),
  deleteAttachment: (id) => request(`/api/attachments/${id}`, { method: 'DELETE' }),
  // 反应式那张内联 SVG 的缓存（服务端只存不画，删了也不影响记录）
  saveSchemeCache: (id, body) => request(`/api/experiments/${id}/scheme-cache`, { method: 'PUT', body }),

  categories: (query = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
    return request(`/api/categories?${p}`).then((d) => d.items || []);
  },
  createCategory: (body) => request('/api/categories', { method: 'POST', body }).then((d) => d.items || []),
  saveCategory: (id, body) => request(`/api/categories/${id}`, { method: 'PUT', body }).then((d) => d.items || []),
  deleteCategory: (id) => request(`/api/categories/${id}`, { method: 'DELETE' }).then((d) => d.items || []),

  compoundsPage: (query = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v) p.set(k, v);
    return request(`/api/compounds?${p}`).then((d) => ({
      items: d.items || [],
      total: d.total ?? (d.items || []).length,
    }));
  },
  compounds: (query = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v) p.set(k, v);
    return request(`/api/compounds?${p}`).then((d) => d.items || []);
  },
  compound: (id) => request(`/api/compounds/${id}`).then((d) => d.compound),
  createCompound: (body) => request('/api/compounds', { method: 'POST', body }).then((d) => d.compound),
  saveCompound: (id, body) => request(`/api/compounds/${id}`, { method: 'PUT', body }).then((d) => d.compound),
  deleteCompound: (id) => request(`/api/compounds/${id}`, { method: 'DELETE' }),
  moveCompound: (id, body) => request(`/api/compounds/${id}/move`, { method: 'POST', body }).then((d) => d.compound),
  // 已经是「建 / 补」二合一：`created:false` = 这条记录早有档案，只补了空着的格子。
  // 先带 `dry:true` 问一次会补什么、有什么冲突（不改数据），再决定要不要 `overwrite`。
  compoundFromExperiment: (expId, { overwrite = false, overwriteFields = [], dry = false } = {}) =>
    request('/api/compounds/from-experiment', {
      method: 'POST',
      body: { exp_id: expId, copy_files: true, overwrite, overwrite_fields: overwriteFields, dry },
    }).then((d) => ({
      compound: d.compound,
      created: d.created !== false,
      fills: d.fills || [],
      conflicts: d.conflicts || [],
      filesCopy: d.files_copy || [],
      filesSkip: d.files_skip || [],
      dry: d.dry === true,
    })),
  uploadCompoundFile: (id, formData) => request(`/api/compounds/${id}/files`, { method: 'POST', body: formData }),
  uploadCompoundPath: (id, body) => request(`/api/compounds/${id}/files/path`, { method: 'POST', body }),
  updateCompoundFile: (id, body) => request(`/api/compound-files/${id}`, { method: 'PUT', body }),
  deleteCompoundFile: (id) => request(`/api/compound-files/${id}`, { method: 'DELETE' }),

  /* 改动历史（实验和化合物共用） */
  history: (entity, id) => request(`/api/history/${entity}/${id}`).then((d) => d.items || []),

  /* 回收站 */
  trash: () => request('/api/trash').then((d) => d.items || []),
  restoreTrash: (id) => request(`/api/trash/${id}/restore`, { method: 'POST' }),
  purgeTrash: (id) => request(`/api/trash/${id}`, { method: 'DELETE' }),
  clearTrash: () => request('/api/trash', { method: 'DELETE' }),

  adoptGroup: (ids, title = '', into = '') =>
    request('/api/groups/adopt', { method: 'POST', body: { ids, title, into } }),
  // 移出一条 / 解散整组（子实验不想再算平行的时候用）
  ungroupExperiment: (id) => request(`/api/experiments/${id}/ungroup`, { method: 'POST' }),
  dissolveGroup: (gid) => request(`/api/groups/${encodeURIComponent(gid)}/dissolve`, { method: 'POST' }),
  /** 组员行的先后（id 数组；卡片里第一条 = 基准那条） */
  orderGroup: (gid, ids) => request(`/api/groups/${encodeURIComponent(gid)}/order`, { method: 'POST', body: { ids } }),
  groups: (project = '') =>
    request(`/api/groups${project ? `?project=${encodeURIComponent(project)}` : ''}`).then((d) => d),
  /** 核对一个试剂：服务端拿名字重查 PubChem / OPSIN / Wikidata，把 MW / 密度写回试剂库 */
  /** 条件行「常用选项」里自己加的那几条（存服务端 settings，跟着 data/ 一起备份） */
  /** items = null → 删掉这一份（`full` 时回到「内置那几条」） */
  saveQuick: (field, items, full = false) => request('/api/quick', { method: 'PUT', body: { field, items, full } }),
  /** 页面设置（视图 / 显示哪几块 / 列宽…）：整张推上去，服务端按 key 的时间戳合并 */
  saveUiPrefs: (prefs, { keepalive = false } = {}) =>
    request('/api/uiprefs', { method: 'PUT', body: { prefs }, keepalive }),
  reagentsVerify: (name, force = false, role = '') => request('/api/reagents/verify', { method: 'POST', body: { name, force, role } }),
  // 全部核对：一次喂一批（服务端挑「没核过、MW 空着」的，或者给 names），返回还剩几个没核
  reagentsVerifyAll: (payload = {}) => request('/api/reagents/verify-all', { method: 'POST', body: payload }),
  /** 自定义检索站点（试剂库「查无」时列出来的外部库） */
  setGroupTitle: (id, title) => request(`/api/groups/${encodeURIComponent(id)}`, { method: 'PUT', body: { title } }),
  // 附件命名规则（设置 › 数据与备份）：GET 顺手带回占位符清单和一行示例
  attNaming: () => request('/api/attnaming'),
  saveAttNaming: (items) => request('/api/attnaming', { method: 'PUT', body: { items } }),
  lookupSites: () => request('/api/lookup-sites').then((d) => d.items || []),
  saveLookupSites: (items) => request('/api/lookup-sites', { method: 'PUT', body: { items } }),
  /** 试剂库自定义分类 + 规则（hideUncat = 「未分类」桶被删掉后不再显示） */
  reagentCatsState: () => request('/api/reagent-cats').then((d) => ({ items: d.items || [], hideUncat: !!d.hideUncat })),
  reagentCats: () => request('/api/reagent-cats').then((d) => d.items || []),
  saveReagentCats: (items) => request('/api/reagent-cats', { method: 'PUT', body: { items } }).then((d) => d.items || []),
  saveReagentUncatHidden: (hidden) =>
    request('/api/reagent-cats', { method: 'PUT', body: { hideUncat: !!hidden } }).then((d) => !!d.hideUncat),
  /** 手填试剂库的 MW / 密度（填过就标 manual，以后核对不再覆盖） */
  reagentPatch: (key, patch) => request(`/api/reagents/${encodeURIComponent(key)}`, { method: 'PATCH', body: patch }),
  /** 改试剂库条目的名字：会把所有记录里这个名字一起改掉 */
  reagentRename: (key, name) => request(`/api/reagents/${encodeURIComponent(key)}`, { method: 'PATCH', body: { name } }),
  /** 删掉试剂库条目（连同用法标签 / 用过计数）；还有记录在用的会重新长回来 */
  reagentRemove: (key) => request(`/api/reagents/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  /** 删掉一个试剂的某颗「用法」标签（填错的那种）；记录本身的投料行不动 */
  reagentVariantRemove: (name, vkey) =>
    request('/api/reagents/variant-remove', { method: 'POST', body: { name, vkey } }),
  /** 试剂库（用过的试剂汇总）：按名字聚合，带组分 / MW / 密度 / 1 mmol 折算量 */
  reagents: (project = '', q = '') => {
    const qs = new URLSearchParams();
    if (project) qs.set('project', project);
    if (q) qs.set('q', q);
    const tail = qs.toString();
    return request(`/api/reagents${tail ? `?${tail}` : ''}`).then((d) => d.items || []);
  },
  screenings: (project = '') =>
    request(`/api/screenings${project ? `?project=${encodeURIComponent(project)}` : ''}`).then((d) => d.items || []),
  // 注意返回的是整个响应：{ screening, rows }——rows 里已经把每条实验的内容解析好了
  screening: (id) => request(`/api/screenings/${id}`),
  createScreening: (body) => request('/api/screenings', { method: 'POST', body }).then((d) => d.screening),
  saveScreening: (id, body) => request(`/api/screenings/${id}`, { method: 'PUT', body }).then((d) => d.screening),
  deleteScreening: (id) => request(`/api/screenings/${id}`, { method: 'DELETE' }),
};
