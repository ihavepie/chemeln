import { api } from '../api.js';
import {
  addCategory,
  createCompound,
  createExperiment,
  loadBoot,
  loadCompounds,
  loadList,
  store,
} from '../store.js';
import { confirm, prompt, toast } from './feedback.js';
import { CTX_SEP, openCtxMenu } from './ctxmenu.js';

/**
 * 分类的右键菜单 + 「新建分类」输入框：实验 / 化合物两套共用。
 * 中栏列表的段头、卡片墙的分类组头、页面空白处右键都走这里，别在各页面手写一遍。
 * cat 只要带 `{ id, name }`：`id == null` = 「未分类」固定桶（只能筛选 / 在这里新建）。
 */

const isCmp = (scope) => scope === 'compound';
const loadFor = (scope) => (isCmp(scope) ? loadCompounds() : loadList());

/** 把当前列表筛到某个分类（'none' = 未分类）；另一维的筛选（状态 / 类型）顺手清掉 */
function filterCategory(scope, id) {
  const v = id == null ? 'none' : String(id);
  if (isCmp(scope)) {
    store.compoundFilters.kind = '';
    store.compoundFilters.category = v;
  } else {
    store.filters.status = '';
    store.filters.category = v;
  }
}
const currentCategory = (scope) => (isCmp(scope) ? store.compoundFilters.category : store.filters.category);

/** 在某个分类里新建一条（`categoryId == null` = 明确放未分类）并跳过去 */
export async function createInCategory(scope, categoryId, router) {
  try {
    const catId = categoryId == null ? null : categoryId;
    const row = isCmp(scope) ? await createCompound(catId) : await createExperiment(catId);
    router.push(isCmp(scope) ? `/c/${row.id}` : `/e/${row.id}`);
    return row;
  } catch (e) {
    toast(e.message || (isCmp(scope) ? '建不了新档案' : '建不了新记录'), 'err');
    return null;
  }
}

/** 让用户输入名字建一个分类（列表页 / 页面菜单共用） */
export async function promptNewCategory(scope, opts = {}) {
  const cmp = isCmp(scope);
  const name = await prompt({
    title: cmp ? '新建化合物分类' : '新建实验分类',
    placeholder: cmp ? '比如：手性配体库' : '比如：方法学 A',
    confirmText: opts.confirmText || '建',
  });
  if (!name) return null;
  try {
    await addCategory(name, scope, opts.project);
    toast(opts.toast || `建好了「${name}」`);
    return name;
  } catch (e) {
    toast(e.message || '建不了这个分类', 'err');
    return null;
  }
}

/** 分类（段头 / 组头）的右键菜单。pass ev = 鼠标事件的 contextmenu。 */
export function openCategoryMenu(ev, cat, scope, router) {
  const cmp = isCmp(scope);
  const noun = cmp ? '化合物' : '实验';
  const named = cat.id != null;
  /** @type {any[]} */
  const items = [
    { key: 'only', label: `筛选「${cat.name}」`, icon: 'search' },
    { key: 'add', label: `在此分类新建${noun}`, icon: 'plus' },
  ];
  if (named) {
    items.push(
      CTX_SEP,
      { key: 'rename', label: '重命名分类', icon: 'edit' },
      { key: 'delete', label: '删除分类', icon: 'trash', danger: true }
    );
  }
  openCtxMenu(ev, items, async (key) => {
    if (key === 'only') {
      filterCategory(scope, cat.id);
      await loadFor(scope);
      return;
    }
    if (key === 'add') {
      await createInCategory(scope, cat.id ?? null, router);
      return;
    }
    if (key === 'rename') {
      const name = await prompt({ title: '重命名分类', value: cat.name, confirmText: '改名' });
      if (!name || name === cat.name) return;
      try {
        await api.saveCategory(cat.id, { name });
        await Promise.all([loadBoot(), loadFor(scope)]);
      } catch (e) {
        toast(e.message || '改不了', 'err');
      }
      return;
    }
    if (key === 'delete') {
      const ok = await confirm({
        title: `删除「${cat.name}」这个分类？`,
        body: `分类里的${noun}会变成「未分类」，${noun}本身不会被删掉。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.deleteCategory(cat.id);
        if (String(currentCategory(scope)) === String(cat.id)) {
          if (isCmp(scope)) store.compoundFilters.category = '';
          else store.filters.category = '';
        }
        await Promise.all([loadBoot(), loadFor(scope)]);
        toast('分类已删除');
      } catch (e) {
        toast(e.message || '删不掉', 'err');
      }
    }
  });
}
