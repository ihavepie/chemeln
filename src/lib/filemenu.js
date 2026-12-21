import { CTX_SEP, openCtxMenu } from './ctxmenu.js';

/**
 * 文件 / 附件行的右键菜单：打开、改分类（可选）、删除。
 * 实验附件（AttachmentsBlock）、化合物文件与核磁行（CompoundDetail）、TLC 图（TlcStrip）共用，
 * 保证同一个「文件」在不同页面右键看到的是同一套动作。
 */
export function openFileMenu(ev, opts = {}) {
  const { locked = false, openLabel = '打开', recatLabel = '改分类…', onOpen, onRecat, onDelete } = opts;
  /** @type {any[]} */
  const items = [{ key: 'open', label: openLabel, icon: 'file', disabled: !onOpen }];
  if (onRecat) items.push({ key: 'recat', label: recatLabel, icon: 'folder', disabled: locked, hint: locked ? '已锁定' : '' });
  if (onDelete) {
    items.push(CTX_SEP, { key: 'del', label: '删除', icon: 'trash', danger: true, disabled: locked, hint: locked ? '已锁定' : '' });
  }
  openCtxMenu(ev, items, async (key) => {
    if (key === 'open') await onOpen?.();
    else if (key === 'recat') await onRecat?.();
    else if (key === 'del') await onDelete?.();
  });
}
