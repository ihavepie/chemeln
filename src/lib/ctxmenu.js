import { reactive } from 'vue';

/**
 * 全站共用一个右键菜单：谁想右键，就把「菜单项 + 回调」交给 openCtxMenu()，
 * App.vue 里那个 <ContextMenu /> 负责画出来（位置贴着鼠标，自己避让屏幕边缘）。
 * 只接管我们挂了的卡片，输入框 / 选中文字上的系统菜单不动——那里还要复制粘贴。
 */
export const ctxMenu = reactive({ open: false, x: 0, y: 0, items: [], pick: null, seq: 0 });

/** 菜单项：{ key, label, icon, hint, danger, disabled }；分隔线用 CTX_SEP
 *  `disabled` = 现在做不了（比如记录锁定了），画淡、点了不动作——比让人点完吃一个报错清楚。 */
export const CTX_SEP = { sep: true };

export function openCtxMenu(ev, items, pick) {
  ev.preventDefault();
  ev.stopPropagation();
  ctxMenu.seq += 1;   // 每次打开一个新序号：异步补菜单项时凭它判断还是不是同一次
  ctxMenu.items = items.filter(Boolean);
  ctxMenu.pick = pick || null;
  // 键盘（右键菜单键 / Shift+F10）触发的 contextmenu 没有鼠标坐标：贴着被点的元素弹出
  if (ev.clientX || ev.clientY) {
    ctxMenu.x = ev.clientX;
    ctxMenu.y = ev.clientY;
  } else {
    const r = ev.target?.getBoundingClientRect?.();
    ctxMenu.x = r ? Math.round(r.left) : 0;
    ctxMenu.y = r ? Math.round(r.bottom) : 0;
  }
  ctxMenu.open = true;
}

export function closeCtxMenu() {
  ctxMenu.open = false;
}
