import { CTX_SEP, openCtxMenu } from './ctxmenu.js';

/** 筛选表里一条 entry 的短名（基准子菜单用）：`2 · SJ-2-62 · SJ-2-62b` */
export function screeningRowLabel(r, i) {
  const code = r?.exp?.code || `#${r?.exp_id ?? '?'}`;
  const nm =
    r?.cond == null
      ? ''
      : String(r?.cond_value?.label || '').trim() || `Entry ${Number(r.cond) + 1}`;
  return `${i + 1} · ${code}${nm ? ` · ${nm}` : ''}`;
}

/** 表级右键菜单（表空白处 / 左侧筛选表列表）：设置基准、取消、改表名、删表、取消分组。 */
export function openScreeningMenu(
  ev,
  { rows = [], baseNone = false, rowLabel = null, hasGroups = false, onBase, onNoBase, onRename, onDelete, onUngroup, onFootnotes, onMerge }
) {
  /** @type {any[]} */
  const items = [
    {
      key: 'base',
      label: '设置基准条件',
      icon: 'check',
      disabled: !rows.length,
      sub: rows.map((r, i) => ({
        key: `base:${i}`,
        label: rowLabel ? rowLabel(r, i) : screeningRowLabel(r, i),
        icon: 'check',
      })),
    },
    {
      key: 'nobase',
      label: hasGroups ? '取消全部基准' : '取消基准',
      icon: 'x',
      disabled: !rows.length || baseNone,
    },
    CTX_SEP,
  ];
  if (hasGroups) items.push({ key: 'ungroup', label: '取消全部分组', icon: 'grid' });
  if (onMerge) items.push({ key: 'merge', label: '合并到当前表…', icon: 'compare' });
  if (onFootnotes) items.push({ key: 'footnotes', label: '修改脚注', icon: 'edit' });
  items.push(
    { key: 'rename', label: '修改表名', icon: 'edit' },
    { key: 'delete', label: '删除表', icon: 'trash', danger: true }
  );
  openCtxMenu(ev, items, async (key) => {
    if (key.startsWith('base:')) await onBase?.(rows[Number(key.slice(5))]);
    else if (key === 'nobase') await onNoBase?.();
    else if (key === 'ungroup') await onUngroup?.();
    else if (key === 'merge') await onMerge?.();
    else if (key === 'footnotes') await onFootnotes?.();
    else if (key === 'rename') await onRename?.();
    else if (key === 'delete') await onDelete?.();
  });
}

/** 行右键：设 / 取消本组基准、Entry 名、另起一组、打开记录、从表里移出。 */
export function openScreeningRowMenu(
  ev,
  { isBase = false, grouped = false, canRename = false, canSplit = false, onBase, onClearBase, onRename, onSplit, onOpen, onRemove, onFootnote }
) {
  const items = [];
  if (isBase) {
    items.push({ key: 'nobase', label: grouped ? '取消本组基准' : '取消基准', icon: 'x' });
  } else {
    items.push({ key: 'base', label: '设为基准条件', icon: 'check' });
  }
  if (canRename) items.push({ key: 'rename', label: '修改 Entry 名', icon: 'edit' });
  if (onFootnote) items.push({ key: 'footnote', label: '给这一行加脚注', icon: 'edit' });
  items.push({
    key: 'split',
    label: '从此行起另起一组',
    icon: 'grid',
    disabled: !canSplit,
    hint: canSplit ? '' : '本组首行',
  });
  items.push(
    CTX_SEP,
    { key: 'open', label: '打开记录', icon: 'file' },
    { key: 'remove', label: '从表里移出', icon: 'trash', danger: true }
  );
  openCtxMenu(ev, items, async (key) => {
    if (key === 'base') await onBase?.();
    else if (key === 'nobase') await onClearBase?.();
    else if (key === 'rename') await onRename?.();
    else if (key === 'footnote') await onFootnote?.();
    else if (key === 'split') await onSplit?.();
    else if (key === 'open') await onOpen?.();
    else if (key === 'remove') await onRemove?.();
  });
}

/** 分组头右键：改分组名、本组基准、并入上一组。 */
export function openScreeningGroupMenu(
  ev,
  { rows = [], rowLabel = null, baseNone = false, canMerge = false, onBase, onNoBase, onRename, onMerge }
) {
  openCtxMenu(
    ev,
    [
      { key: 'rename', label: '修改分组名', icon: 'edit' },
      {
        key: 'base',
        label: '设置本组基准',
        icon: 'check',
        disabled: !rows.length,
        sub: rows.map((r, i) => ({
          key: `base:${i}`,
          label: rowLabel ? rowLabel(r, i) : screeningRowLabel(r, i),
          icon: 'check',
        })),
      },
      { key: 'nobase', label: '取消本组基准', icon: 'x', disabled: baseNone },
      { key: 'merge', label: '并入上一组', icon: 'arrow-left', disabled: !canMerge },
    ],
    async (key) => {
      if (key.startsWith('base:')) await onBase?.(rows[Number(key.slice(5))]);
      else if (key === 'nobase') await onNoBase?.();
      else if (key === 'rename') await onRename?.();
      else if (key === 'merge') await onMerge?.();
    }
  );
}

/** 列头右键：改字段名 / 删这一列。 */
export function openScreeningFieldMenu(ev, { onRename, onRemove }) {
  openCtxMenu(
    ev,
    [
      { key: 'rename', label: '修改字段名', icon: 'edit' },
      { key: 'remove', label: '删除这一列', icon: 'trash', danger: true },
    ],
    async (key) => {
      if (key === 'rename') await onRename?.();
      else if (key === 'remove') await onRemove?.();
    }
  );
}
