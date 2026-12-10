import { api } from '../api.js';
import { createCompound, createExperiment, loadBoot, loadCompounds, loadList, store } from '../store.js';
import { confirm, prompt, toast } from './feedback.js';
import { CTX_SEP, openCtxMenu } from './ctxmenu.js';
import { printCompoundLabel } from './label.js';

/**
 * 列表卡片 / 卡片墙上的右键菜单：不先进记录页也能干活——
 * 新建平行、复制、锁定、删。危险项（回收站）排在最后、用红字。
 * 卡片堆（平行组）另有一套：整组一起处理 + 「单独处理」子菜单（每个子实验一个小菜单）。
 */

/** 复制短文本（编号之类），粘到搜索框里找东西用 */
async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(String(text || ''));
    toast(`${label} 已复制`);
  } catch {
    toast('剪贴板没写进去，手动选中复制吧', 'err');
  }
}

/**
 * 改编号：自动编号是「课题前缀-序号」，想对上纸本上自己写的号就手改一次
 * （只改显示 / 导出，不动记录内容；撞号服务端 409）。
 * 附件名里的编号是上传当时定的，不会跟着改。
 */
async function editCode(it) {
  const cur = it.code || '';
  const v = await prompt({
    title: `编号 ${cur} 改成：`,
    placeholder: '照纸本上写的填，比如 SJ-2-24',
    value: cur,
    confirmText: '改编号',
  });
  if (!v || v === cur) return;
  try {
    const e = await api.saveExperiment(it.id, { code: v });
    await loadList();
    toast(`编号已改成 ${(e && e.code) || v}`);
  } catch (err) {
    toast(err.message || '改不了编号', 'err');
  }
}

/**
 * 正开着这条记录时先离开再删：编辑器卸载时会补一次保存，
 * 得等它发完，不然那个 PUT 会打在已删的记录上报错。
 */
async function leaveIfOpen(router, routeName, id) {
  const cur = router.currentRoute.value;
  if (cur.name !== routeName || Number(cur.params.id) !== Number(id)) return false;
  await router.push(routeName === 'editor' ? '/list' : '/compounds');
  await new Promise((r) => setTimeout(r, 320));
  return true;
}

async function removeExperiment(it, router) {
  const ok = await confirm({
    title: `将 ${it.code} 移入回收站？`,
    body: '记录移到回收站后可以恢复；彻底删除时才动磁盘上的附件。',
    confirmText: '移入回收站',
    danger: true,
  });
  if (!ok) return;
  try {
    await leaveIfOpen(router, 'editor', it.id);
    await api.deleteExperiment(it.id);
    await Promise.all([loadBoot(), loadList()]);
    toast(`已把 ${it.code} 移入回收站`);
  } catch (e) {
    toast(e.message || '删不掉这条记录', 'err');
  }
}

/** 在某个分类里新建一条实验并跳进去（课题跟着分类走，见 store.createExperiment） */
async function newInCategory(cat, router) {
  try {
    const e = await createExperiment(cat.id);
    router.push(`/e/${e.id}`);
  } catch (err) {
    toast(err.message || '建不了新记录', 'err');
  }
}

/** 在某个分类里新建一个化合物档案并跳进去 */
async function newCompoundInCategory(cat, router) {
  try {
    const c = await createCompound(cat.id);
    router.push(`/c/${c.id}`);
  } catch (err) {
    toast(err.message || '建不了新档案', 'err');
  }
}

async function newParallel(it, router) {
  try {
    const e = await api.parallel(it.id);
    await Promise.all([loadBoot(), loadList()]);
    router.push(`/e/${e.id}`);
    toast('已按这条新建平行实验；结果留空，改掉要变的那个变量就行');
  } catch (e) {
    toast(e.message || '建不了平行实验', 'err');
  }
}

async function duplicateExperiment(it, router) {
  try {
    const e = await api.duplicate(it.id);
    await Promise.all([loadBoot(), loadList()]);
    router.push(`/e/${e.id}`);
    toast('已复制为新记录；产率与表征未带入');
  } catch (e) {
    toast(e.message || '复制不了这条记录', 'err');
  }
}

async function toggleLock(it) {
  try {
    const e = await api.lock(it.id, !it.locked);
    await loadList();
    toast(e.locked ? `${it.code} 已锁定，之后只能查看` : `${it.code} 已解锁，可以继续改`);
  } catch (e) {
    toast(e.message || '改不了锁定状态', 'err');
  }
}

/**
 * 实验卡片右键。opts.groupSize —— 这条属于一个平行组（>1 时删除项写成「只删这条」）。
 * 卡片堆的展开 / 收起只在卡片头上那个小按钮上做，不放进菜单（菜单里太多项反而重）。
 */
export function experimentMenu(ev, it, router, opts = {}) {
  const items = [];
  const size = Number(opts.groupSize || 0);
  // 在某个分类里右键（`opts.category`）：多一项「就在这个分类里新建」，不用先切筛选
  const cat = opts.category || null;
  items.push(
    { key: 'open', label: '打开记录', icon: 'file' },
    { key: 'parallel', label: '新建平行实验', icon: 'plus' },
    { key: 'duplicate', label: '复制这条实验', icon: 'copy' },
    { key: 'lock', label: it.locked ? '解锁（恢复可编辑）' : '锁定（此后只读）', icon: it.locked ? 'unlock' : 'lock' },
    { key: 'copycode', label: '复制编号', icon: 'hash', hint: it.code },
    { key: 'newcode', label: '改编号…', icon: 'edit', hint: '对上纸本上的号' },
    CTX_SEP,
    { key: 'delete', label: size > 1 ? '只删这条' : '移入回收站', icon: 'trash', danger: true }
  );
  // 一摞里：给这一组起个名字（存 exp_groups.title）；起了名字的卡片只显示名字、不再显示子实验标题
  if (size > 1 && typeof opts.onRenameGroup === 'function') {
    items.push({ key: 'groupname', label: '给这一组起名 / 改名', icon: 'edit', hint: it.group_title || '' });
  }
  // 一摞里的某一条：不想再算平行就把这条拿出来（剩下不足两条会自动解散整组）
  if (size > 1 || it.group_id) {
    items.push({ key: 'ungroup', label: '移出平行组（这条变回普通卡片）', icon: 'arrow-left' });
  }
  if (cat && cat.id != null) {
    items.push(
      CTX_SEP,
      { key: 'here', label: `在「${cat.name}」里新建实验`, icon: 'plus' },
      { key: 'onlyhere', label: `只看「${cat.name}」`, icon: 'search' }
    );
  }
  openCtxMenu(ev, items, (key) => {
    if (key === 'open') return void router.push(`/e/${it.id}`);
    if (key === 'here') return void newInCategory(cat, router);
    if (key === 'onlyhere') {
      store.filters.category = String(cat.id);
      return void loadList();
    }
    if (key === 'parallel') return void newParallel(it, router);
    if (key === 'duplicate') return void duplicateExperiment(it, router);
    if (key === 'lock') return void toggleLock(it);
    if (key === 'copycode') return void copyText(it.code, '编号');
    if (key === 'newcode') return void editCode(it);
    if (key === 'groupname') return void opts.onRenameGroup(it);
    if (key === 'ungroup') return void ungroupOne(it);
    if (key === 'delete') return void removeExperiment(it, router);
  });
}

/** 移出平行组：这条回到普通卡片；组里只剩一条时服务端会顺手把组解散 */
async function ungroupOne(it) {
  try {
    const r = await api.ungroupExperiment(it.id);
    toast(r && r.dissolved ? '已移出平行组（这组剩不到两条，一起解散了）' : '已移出平行组');
    await loadList();
    await loadBoot();
  } catch (e) {
    toast(e.message || '移不出来', 'err');
  }
}

/** 解散整组：成员都变回普通卡片，记录本身一条不动 */
async function dissolveGroup(row) {
  const n = (row.members || []).length;
  const yes = await confirm({
    title: `解散这一组（${n} 条）？`,
    body: '记录本身都保留，只是不再算平行组，会变成普通卡片。',
    confirmText: '解散',
  });
  if (!yes) return;
  try {
    await api.dissolveGroup(row.gid);
    toast(`已解散这一组（${n} 条变回普通卡片）`);
    await loadList();
    await loadBoot();
  } catch (e) {
    toast(e.message || '解散不了', 'err');
  }
}

async function removeCompound(c, router) {
  const ok = await confirm({
    title: `将 ${c.code || c.name || '这个化合物'} 移入回收站？`,
    body: '档案移到回收站后可以恢复；彻底删除时才动磁盘上的文件。',
    confirmText: '移入回收站',
    danger: true,
  });
  if (!ok) return;
  try {
    await leaveIfOpen(router, 'compound', c.id);
    await api.deleteCompound(c.id);
    await Promise.all([loadBoot(), loadCompounds()]);
    toast(`已把 ${c.code || c.name || '这个化合物'} 移入回收站`);
  } catch (e) {
    toast(e.message || '删不掉这个化合物', 'err');
  }
}

/** 化合物卡片右键：列表行里就带结构 id，瓶签直接能打 */
export function compoundMenu(ev, c, router, opts = {}) {
  const cat = opts.category || null;
  const items = [
    { key: 'open', label: '打开档案', icon: 'file' },
    { key: 'label', label: '打印瓶签', icon: 'print' },
    { key: 'copycode', label: '复制编号', icon: 'hash', hint: c.code || '—' },
    CTX_SEP,
    { key: 'delete', label: '移入回收站', icon: 'trash', danger: true },
  ];
  if (cat && cat.id != null) {
    items.push(
      CTX_SEP,
      { key: 'here', label: `在「${cat.name}」里新建化合物`, icon: 'plus' },
      { key: 'onlyhere', label: `只看「${cat.name}」`, icon: 'search' }
    );
  }
  openCtxMenu(ev, items, (key) => {
    if (key === 'here') return void newCompoundInCategory(cat, router);
    if (key === 'onlyhere') {
      store.compoundFilters.category = String(cat.id);
      return void loadCompounds();
    }
    if (key === 'open') return void router.push(`/c/${c.id}`);
    if (key === 'label') return void printCompoundLabel(c, { owner: store.boot?.settings?.owner_name });
    if (key === 'copycode') return void copyText(c.code, '编号');
    if (key === 'delete') return void removeCompound(c, router);
  });
}

/* ───────── 卡片堆（平行组）：整组一起处理 / 单独处理 ───────── */

/** 整组锁定 / 解锁：锁着的那几条不再改；要删的话得先解锁（服务端 423） */
async function toggleGroupLock(row, router) {
  const allLocked = row.members.every((m) => m.locked);
  try {
    await Promise.all(row.members.map((m) => api.lock(m.id, !allLocked)));
    await loadList();
    toast(allLocked ? `这一组 ${row.members.length} 条都解锁了` : `这一组 ${row.members.length} 条都锁了，之后只能查看`);
    // 正在看的那条也在这组里：它页面上的 autosave 还不知道自己被锁了，提醒一句
    const cur = Number(router.currentRoute.value.params.id);
    if (router.currentRoute.value.name === 'editor' && row.members.some((m) => m.id === cur)) {
      toast('这条正在页面里开着，重开页面才会变只读', 'info', 3200);
    }
  } catch (e) {
    toast(e.message || '改不了锁定状态', 'err');
  }
}

/** 整组移入回收站：锁着的先解锁（不然 DELETE 会被 423 拦掉） */
async function removeGroup(row, router) {
  const locked = row.members.filter((m) => m.locked);
  const ok = await confirm({
    title: `这一组 ${row.members.length} 条都移入回收站？`,
    body: `${locked.length ? `其中 ${locked.length} 条是锁定的，会先解锁再删。` : ''}移入回收站后可以逐条恢复；彻底删除时才动磁盘上的附件。`,
    confirmText: `移入回收站（${row.members.length} 条）`,
    danger: true,
  });
  if (!ok) return;
  try {
    for (const m of row.members) await leaveIfOpen(router, 'editor', m.id);
    for (const m of locked) await api.lock(m.id, false);
    for (const m of row.members) await api.deleteExperiment(m.id);
    await Promise.all([loadBoot(), loadList()]);
    toast(`这一组 ${row.members.length} 条已移入回收站`);
  } catch (e) {
    toast(e.message || '删不掉这一组', 'err');
  }
}

/**
 * 卡片堆（那一摞的面子卡）上右键：只给**整组**的动作，不再列子实验——
 * 子实验的单独操作走它自己：右键组员小签 / 展开后的组员行（都走 experimentMenu）。
 * 破坏性动作排最后（用户点名要的）。
 */
export function groupMenu(ev, row, router, opts = {}) {
  const n = row.members.length;
  const allLocked = row.members.every((m) => m.locked);
  const items = [
    { key: 'groupname', label: '给这一组起名 / 改名', icon: 'edit', hint: row.face?.group_title || '' },
    { key: 'parallel', label: '新建平行实验', icon: 'plus', hint: '加进这一组' },
    { key: 'lockgroup', label: allLocked ? '解锁整组' : '锁定整组', icon: allLocked ? 'unlock' : 'lock', hint: `${n} 条` },
    { key: 'copycodes', label: '复制整组编号', icon: 'hash' },
    { key: 'dissolve', label: '解散这一组（都变回普通卡片）', icon: 'arrow-left', hint: `${n} 条` },
    CTX_SEP,
    { key: 'delgroup', label: '移入回收站（整组）', icon: 'trash', danger: true, hint: `${n} 条` },
  ];
  openCtxMenu(ev, items, (key) => {
    if (key === 'groupname') return void opts.onRenameGroup?.();
    if (key === 'parallel') return void newParallel(row.face, router);
    if (key === 'lockgroup') return void toggleGroupLock(row, router);
    if (key === 'copycodes') return void copyText(row.members.map((m) => m.code).join(' '), '整组编号');
    if (key === 'dissolve') return void dissolveGroup(row);
    if (key === 'delgroup') return void removeGroup(row, router);
  });
}
