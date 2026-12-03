/**
 * 「移动」这类操作的撤销（⌘Z / Ctrl+Z）。
 *
 * 为什么自己做一个：拖动排序、拖进/拖出平行组、换分类这些动作**改的是服务端数据**，
 * 浏览器自带的撤销管不到；误拖一下就得手动拖回去，很烦（用户：「移动操作可以撤销，就是用 ctrl+z」）。
 *
 * 做法：每个移动动作成功后往这里压一条「反向操作」（一个 async 函数），
 * 全局只认最后一个（单层栈，最多 20 条）；快捷键在 `App.vue` 里统一装：
 * **输入框里 / 画布上不接管**（那边各有自己的撤销：原生 undo、Excalidraw 的 ⌘Z）。
 *
 * 厂函数（`moveRecordsBack` / `regroup`）把「反向动作 + 重新拉列表」拼好，
 * 组件只要记住动作**之前**的位置/分组就行。
 */
import { api } from '../api.js';

const stack = [];
const MAX = 20;

/** 压一条可撤销动作：`run` 是「撤销它」要做的事（自己负责拉列表、自己负责抛错） */
export function pushUndo(label, run) {
  if (typeof run !== 'function') return;
  stack.push({ label: String(label || '移动'), run, at: Date.now() });
  if (stack.length > MAX) stack.shift();
}

export const canUndo = () => stack.length > 0;

/** 撤销最后一条：成功返回它的名称（给提示用），失败返回 `{ error }` */
export async function undoLast() {
  const item = stack.pop();
  if (!item) return null;
  try {
    await item.run();
    return item.label;
  } catch (e) {
    return { error: e.message || '撤销失败' };
  }
}

/**
 * 记录排回原处（拖动排序 / 换分类的撤销）。
 * @param {object} o
 * @param {number[]} o.ids      被动过的那几条（一摞就整组）
 * @param {number|null} o.categoryId 原来的分类（null = 未分类）
 * @param {number|null} o.beforeId   原来插在谁前面（null = 最后）
 * @param {Function} o.reload   重新拉列表（组件自己的 loadList + loadBoot 之类）
 * @param {string} [o.label]    提示里显示的名字（`pushUndo` 用）
 */
export function moveRecordsBack({ ids, categoryId, beforeId, reload, label }) {
  return async () => {
    for (const id of ids) await api.moveExperiment(id, { category_id: categoryId, before_id: beforeId ?? null });
    if (reload) await reload();
  };
}

/** 化合物排回原处 */
export function moveCompoundsBack({ id, categoryId, beforeId, reload }) {
  return async () => {
    await api.moveCompound(id, { category_id: categoryId, before_id: beforeId ?? null });
    if (reload) await reload();
  };
}

/**
 * 重新变成一组（「拖进一摞」的撤销）：把这几条塞回原来的组。
 * `into` 为空表示原来没组，那就把它们拆出来。
 */
export function regroup({ ids, into, title, reload }) {
  return async () => {
    if (into) await api.adoptGroup(ids, title || '', into);
    else for (const id of ids) await api.ungroupExperiment(id);
    if (reload) await reload();
  };
}

/** 按「每条原来在哪一组」还原（并组/拆组的通用撤销） */
export function restoreGroups({ prev, reload }) {
  return async () => {
    // 先放回有组的（adopt 要求目标组还在），再拆掉原来没组的
    const grouped = Object.entries(prev).filter(([, gid]) => gid);
    const loose = Object.entries(prev).filter(([, gid]) => !gid).map(([id]) => Number(id));
    for (const [id, gid] of grouped) await api.adoptGroup([Number(id)], '', gid);
    for (const id of loose) await api.ungroupExperiment(id);
    if (reload) await reload();
  };
}
