/**
 * 拖动排序（自己实现，不走 HTML5 拖放）。
 *
 * **为什么不用原生拖放**：卡片都是 `<button>`，Safari/WebKit 对 button 上的 `draggable="true"`
 * 经常不起拖（`-webkit-user-drag: element` 也不一定救得回来），用户实测就是「按着拖没反应」；
 * Pointer Events 在 button 里也常被吞。所以这里用最普通的 **mouse 事件** 自己做。
 *
 * 约定（调用方给卡片挂这几个属性）：
 * - 卡片：`data-drag-card="<id>"` + `data-drag-group="<组 key>"` + `data-drag-index="<组内下标>"`
 * - 组容器：`data-drag-group="<组 key>"` + `data-drag-count="<组内条数>"`
 *
 * 用法：
 * ```js
 * const sorter = createPointerSort({
 *   name: 'grid',                                  // 诊断日志里好认是哪个面
 *   onTarget: (id, groupKey, gapAt) => { ... },
 *   onDrop: (id, groupKey, gapAt) => moveTo(id, groupKey, gapAt),
 * });
 * // 卡片上：@mousedown="sorter.down($event, c.id)"，点击处用 sorter.clickIsDrag() 拦一下
 * ```
 */

import { logDrag } from './draglog.js';

/** 移动超过这个距离（px）才算「拖」，否则当成点击 */
const THRESHOLD = 6;

/** 刚放手那一下的点击要吞掉（不然拖完还会跳进那张卡片） */
let lastDropAt = 0;

export function clickAfterDrag() {
  return Date.now() - lastDropAt < 300;
}

/**
 * 回调的真实签名（照引用处的调用写，别猜）：
 *   onStart(id)                       开始拖
 *   onTarget(id, groupKey, gapAt, ontoId)   落点变了（每帧可能触发，调用方自己判重）；
 *                                           `ontoId` 有值 = 落在**另一张卡片的正中间**（想并成一组）
 *   onDrop(id, groupKey, gapAt, ontoId)     松手
 *   onCancel()                        取消
 * @param {{ name?: string,
 *           onStart?: (id: any) => void,
 *           onTarget?: (id: any, groupKey: string, gapAt: number, ontoId?: number) => void,
 *           onDrop?: (id: any, groupKey: string, gapAt: number, ontoId?: number) => void,
 *           onCancel?: () => void }} [opts]
 */
export function createPointerSort(opts = {}) {
  const { name = '?', onStart, onTarget, onDrop, onCancel } = opts;
  let st = null;
  let ghost = null;      // 跟着光标走的那张虚影卡
  let raf = 0;           // 虚影的位置更新、边缘自动滚动都放在这一帧里做
  let holdTimer = 0;     // 落点「稳定一会儿才换」的计时器
  let pendingHit = null; // 手刚滑到、还没落定的那个落点

  function cleanup() {
    clearTimeout(ontoTimer);
    ontoTimer = 0;
    pendingOnto = null;
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('mouseup', onUp, true);
    window.removeEventListener('blur', onCancel_, true);
    document.removeEventListener('dragstart', blockNative, true);
    document.body.classList.remove('is-pointer-dragging');
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    pendingHit = null;
    dropGhost();
    st = null;
  }

  /**
   * 虚影卡：把卡片复制一份、fixed 跟手走。
   * 没有它的时候拖动只有「原卡淡下去 + 一道落点线」，手上完全没有抓着东西的感觉（用户说「很僵硬」）。
   * 复制体去掉 `data-drag-*`，否则它会挡住 `elementFromPoint` 的命中判断。
   */
  function makeGhost(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const g = el.cloneNode(true);
    g.removeAttribute('data-drag-card');
    g.querySelectorAll('[data-drag-card], [id]').forEach((n) => {
      n.removeAttribute('data-drag-card');
      n.removeAttribute('id');
    });
    g.classList.add('drag-ghost');
    g.style.width = `${r.width}px`;
    g.style.height = `${r.height}px`;
    g.style.left = `${r.left}px`;
    g.style.top = `${r.top}px`;
    document.body.appendChild(g);
    return g;
  }

  function dropGhost() {
    if (!ghost) return;
    const g = ghost;
    ghost = null;
    g.style.transition = 'opacity 120ms ease, transform 120ms ease';
    g.style.opacity = '0';
    window.setTimeout(() => g.remove(), 140);
  }

  /** 离上下边这么近就开始自动滚（列表 / 卡片墙比屏幕长的时候，不然得先自己滚好再拖） */
  const EDGE = 64;
  const SPEED = 16;

  /** 拖动时能滚的那个祖先（`.listpane-body` / `.editor`） */
  function scrollParentOf(el) {
    let p = el?.parentElement || null;
    while (p) {
      const ov = getComputedStyle(p).overflowY;
      if ((ov === 'auto' || ov === 'scroll') && p.scrollHeight > p.clientHeight + 4) return p;
      p = p.parentElement;
    }
    return null;
  }

  /** 落点是否一样（同一个组、同一个格子） */
  function sameHit(a, b) {
    if (!a || !b) return a === b;
    return a.groupKey === b.groupKey && a.gapAt === b.gapAt && (a.ontoId || 0) === (b.ontoId || 0);
  }

  /**
   * 落点要「稳定一小会儿」才真的换。
   * 不然手在两张卡片交界处抖一下，占位格就左右跳一次、卡片跟着哗啦哗啦闪——
   * 用户说「让位速度太快了，像是在左右跳动」。第一次落点立刻生效，之后换位置要有耐心。
   */
  const HOLD_MS = 120;
  /**
   * 「并进这一摞」（`ontoId`）比「排序」危险得多：手滑过去顺手一松就把两条并成一组，
   * 得手动拆开（用户：「拖拽排序可能和移入平行组容易误操作」）。
   * 所以 ontoId 要**在那一张上停住 `ONTO_DWELL`** 才算数；之前只按「排序」反馈，
   * 停下来才升级成「并进这一摞」的高亮；没停够就松手 = 普通排序。
   */
  const ONTO_DWELL = 380;
  let ontoTimer = 0;
  let pendingOnto = null;
  function armOnto(hit) {
    if (pendingOnto && pendingOnto.ontoId === hit.ontoId) return;
    clearTimeout(ontoTimer);
    pendingOnto = hit;
    ontoTimer = window.setTimeout(() => {
      ontoTimer = 0;
      if (!st || !pendingOnto) return;
      const h = pendingOnto;
      pendingOnto = null;
      st.last = h;
      logDrag({ surface: name, phase: 'onto', id: st.id, onto: h.ontoId });
      onTarget?.(st.id, h.groupKey, h.gapAt, h.ontoId);
    }, ONTO_DWELL);
  }

  function considerHit(hit) {
    if (!hit || hit.groupKey === undefined) return;
    /**
     * 显式落区（`data-drop-onto`：整摞 + 展开的组员行）：松手就并，不用停在正中熬 380ms。
     * 用手去找「面子卡正中间那一小片」太难瞄准（用户：「放到子卡片这边拖不进去」），
     * 而这块区域本身就声明了「我是一摞，落到我身上就是并进来」，不存在误判。
     */
    if (hit.ontoId && hit.explicit) {
      clearTimeout(ontoTimer);
      ontoTimer = 0;
      pendingOnto = null;
      if (!sameHit(hit, st.last)) {
        st.last = hit;
        onTarget?.(st.id, hit.groupKey, hit.gapAt, hit.ontoId);
      }
      return;
    }
    if (hit.ontoId) {
      // 先把「排序」这一层立刻给出来（占位格照常显示），停够时间再升级成「并进组」
      const plain = { ...hit, ontoId: undefined };
      if (!sameHit(plain, st.last)) {
        st.last = plain;
        onTarget?.(st.id, plain.groupKey, plain.gapAt, undefined);
      }
      armOnto(hit);
      return;
    }
    clearTimeout(ontoTimer);
    ontoTimer = 0;
    pendingOnto = null;
    if (!st.last || sameHit(hit, st.last)) {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      pendingHit = null;
      if (!sameHit(hit, st.last)) {
        st.last = hit;
        if (hit.ontoId) logDrag({ phase: 'onto', id: st.id, onto: hit.ontoId });
        onTarget?.(st.id, hit.groupKey, hit.gapAt, hit.ontoId);
      }
      return;
    }
    pendingHit = hit;
    if (holdTimer) return;      // 已经在等了，等它落定再换
    holdTimer = window.setTimeout(() => {
      holdTimer = 0;
      const h = pendingHit;
      pendingHit = null;
      if (!h || !st || sameHit(h, st.last)) return;
      st.last = h;
      onTarget?.(st.id, h.groupKey, h.gapAt, h.ontoId);
    }, HOLD_MS);
  }

  function follow() {
    if (!st) return;
    const { lastX: x, lastY: y } = st;
    if (ghost) {
      ghost.style.transform = `translate3d(${x - st.x0}px, ${y - st.y0}px, 0) rotate(1.2deg) scale(1.02)`;
    }
    // 边缘自动滚：滚动之后落点要跟着重算，否则手不动、目标却变了
    let scrolled = false;
    if (st.sp) {
      const r = st.sp.getBoundingClientRect();
      const up = y < r.top + EDGE;
      const down = y > r.bottom - EDGE;
      if (up || down) {
        st.sp.scrollTop += up ? -SPEED : SPEED;
        scrolled = true;
      }
    }
    if (scrolled) {
      const hit = hitTest(x, y);
      if (hit && hit.groupKey !== undefined) {
        st.hits += 1;
        considerHit(hit);
      }
    }
    raf = requestAnimationFrame(follow);
  }

  /** 按下期间把 WebKit 的原生拖拽掐掉。
      **这是整套拖动的命门**：元素只要被 WebKit 当成可原生拖拽（`-webkit-user-drag: element`
      或卡片/图片自带的拖拽能力），真鼠标一按一拖就会起一个原生拖拽会话，之后所有 `mousemove`
      都被它吞掉——页面表现为「按着拖完全没反应」，而合成事件（`new MouseEvent`）压根不会启动
      原生拖拽，测试永远绿。所以在按住期间直接拦掉 dragstart。 */
  function blockNative(e) {
    e.preventDefault();
  }

  /**
   * 落点判定用**拖起来那一刻的几何快照**，不再每帧看元素底下是什么。
   * 因为占位格（`.drop-gap` / `.list-drop-slot`）一插进去，卡片就整体让位、
   * 光标底下换成了另一张卡 → 目标在两张卡之间来回翻，看着就是「左右跳动」。
   * 快照按「容器滚动了多少」做纵向补偿，所以自动滚动时仍然准。
   */
  function takeSnapshot() {
    const cards = [];
    document.querySelectorAll('[data-drag-card]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const card = /** @type {HTMLElement} */ (el);
      cards.push({
        id: Number(card.dataset.dragCard),
        groupKey: card.dataset.dragGroup,
        idx: Number(card.dataset.dragIndex),
        l: r.left,
        t: r.top,
        w: r.width,
        h: r.height,
      });
    });
    const groups = [];
    document.querySelectorAll('[data-drag-group][data-drag-count]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const g = /** @type {HTMLElement} */ (el);
      groups.push({ groupKey: g.dataset.dragGroup, count: Number(g.dataset.dragCount), l: r.left, t: r.top, w: r.width, h: r.height });
    });
    // 小的先试：`.exp-stack` 比整个列表容器小，落在组员行上要算「这一摞的后面」
    groups.sort((a, b) => a.w * a.h - b.w * b.h);
    /**
     * 「并进这一摞」的落区（`data-drop-onto`）：整摞 + 展开出来的**组员行**都算。
     * 组员行原来没有 `data-drag-card`，手落在子卡片上只能被判成「排序」，
     * 于是看着像「放到子卡片这边拖不进去」（用户原话）。整块都当并组目标就顺手了。
     */
    const ontos = [];
    document.querySelectorAll('[data-drop-onto]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const o = /** @type {HTMLElement} */ (el);
      if (!(r.width > 0 && r.height > 0)) return;
      ontos.push({
        id: Number(o.dataset.dropOnto),
        groupKey: o.dataset.ontoGroup,
        idx: Number(o.dataset.ontoIndex),
        l: r.left,
        t: r.top,
        w: r.width,
        h: r.height,
      });
    });
    return { cards, groups, ontos };
  }

  /** 落在卡片哪一半：横向网格看左右、竖向列表看上下（取离中心更远的那个轴当主轴） */
  function gapOf(c, x, yy) {
    const dx = c.w > 0 ? (x - (c.l + c.w / 2)) / (c.w / 2) : 0;
    const dy = c.h > 0 ? (yy - (c.t + c.h / 2)) / (c.h / 2) : 0;
    const after = Math.abs(dx) >= Math.abs(dy) ? dx > 0 : dy > 0;
    return c.idx + (after ? 1 : 0);
  }

  /**
   * 落在「组里但没有卡片」的地方（段头、卡片之间的空隙、卡片下面那片空白）：
   * 以前一律 append 到这一组末尾——跨分类拖的时候，明明指在「未分类」最上面，
   * 落点却排到那一组的最底下，看着就是「有点奇怪」。现在按**离得最近的那张卡片**
   * 加同样的前后判定来算插入位：指着段头就是这一组第 0 位，指着下面空白就是末尾。
   */
  function gapInGroup(cards, groupKey, x, yy) {
    const inGroup = cards.filter((c) => c.groupKey === groupKey);
    if (!inGroup.length) return 0;
    let best = inGroup[0];
    let bestD = Infinity;
    for (const c of inGroup) {
      const d = Math.hypot(x - (c.l + c.w / 2), yy - (c.t + c.h / 2));
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return gapOf(best, x, yy);
  }

  function hitTestBySnapshot(x, y) {
    const snap = st && st.snap;
    if (!snap) return null;
    const adj = st.sp ? st.sp.scrollTop - st.snapScroll : 0;
    const yy = y + adj;
    // 整摞 / 组员行这一块优先：卡片也在它里面，先判卡片就又要停在正中间等半天
    for (const o of snap.ontos || []) {
      if (x >= o.l && x <= o.l + o.w && yy >= o.t && yy <= o.t + o.h) {
        // `explicit` = 这块区域**就是**「并进这一摞」的落点，不用瞄准正中、松手即并
        return { groupKey: o.groupKey, gapAt: o.idx + (yy > o.t + o.h / 2 ? 1 : 0), ontoId: o.id, explicit: true };
      }
    }
    for (const c of snap.cards) {
      if (x >= c.l && x <= c.l + c.w && yy >= c.t && yy <= c.t + c.h) {
        // **必须有这一条**：拖动过程中走的是快照路径（不是 elementFromPoint），
        // 只在这里判 gap 的话 `ontoId` 永远出不来、并组手势等于不存在（踩过）。
        const dx = c.w > 0 ? (x - (c.l + c.w / 2)) / (c.w / 2) : 0;
        const dy = c.h > 0 ? (yy - (c.t + c.h / 2)) / (c.h / 2) : 0;
        const inner = Math.abs(dx) < 0.45 && Math.abs(dy) < 0.45;
        return { groupKey: c.groupKey, gapAt: gapOf(c, x, yy), ...(inner && Number.isFinite(c.id) ? { ontoId: c.id } : {}) };
      }
    }
    // 「并进这一摞」的整块落区（含展开出来的组员行）：这里不要求落在正中，
    // 指哪算哪——整块都是这一摞的地盘，别让人对着子卡片瞄准半天
    for (const g of snap.groups) {
      if (x >= g.l && x <= g.l + g.w && yy >= g.t && yy <= g.t + g.h) {
        return { groupKey: g.groupKey, gapAt: gapInGroup(snap.cards, g.groupKey, x, yy) };
      }
    }
    return null;
  }

  function hitTest(x, y) {
    const snapHit = hitTestBySnapshot(x, y);
    if (snapHit) return snapHit;
    if (st && st.snap) return null;   // 有快照就以快照为准，别混着 elementFromPoint
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const ontoHit = /** @type {HTMLElement} */ (el.closest('[data-drop-onto]'));
    if (ontoHit) {
      const r = ontoHit.getBoundingClientRect();
      return {
        groupKey: ontoHit.dataset.ontoGroup,
        gapAt: Number(ontoHit.dataset.ontoIndex) + (y > r.top + r.height / 2 ? 1 : 0),
        ontoId: Number(ontoHit.dataset.dropOnto),
        explicit: true,
      };
    }
    const card = /** @type {HTMLElement} */ (el.closest('[data-drag-card]'));
    if (card && card.dataset.dragGroup !== undefined) {
      const groupKey = card.dataset.dragGroup;
      const idx = Number(card.dataset.dragIndex);
      const r = card.getBoundingClientRect();
      // 落在卡片哪一半：横向网格看左右、竖向列表看上下。
      // 取「离中心更远的那个轴」当主轴——比按宽高比猜稳：卡片墙里同一行的左右边缘、
      // 列表里窄卡的上下边缘都不会判错。
      const dx = r.width > 0 ? (x - (r.left + r.width / 2)) / (r.width / 2) : 0;
      const dy = r.height > 0 ? (y - (r.top + r.height / 2)) / (r.height / 2) : 0;
      const after = Math.abs(dx) >= Math.abs(dy) ? dx > 0 : dy > 0;
      // 落在卡片**正中间那一小片**＝想并成一组（拖到别的卡片上变卡片堆）；
      // 落在边上还是「插到它前面/后面」。`ontoId` 交给调用方去判断合不合法。
      const onto = Number(card.dataset.dragCard);
      const inner = Math.abs(dy) < 0.45 && Math.abs(dx) < 0.45;
      return { groupKey, gapAt: idx + (after ? 1 : 0), ...(inner ? { ontoId: onto } : {}) };
    }
    const group = /** @type {HTMLElement} */ (el.closest('[data-drag-group][data-drag-count]'));
    if (group) {
      const gk = group.dataset.dragGroup;
      const cards = [...group.querySelectorAll('[data-drag-card]')].map((n) => {
        const nc = /** @type {HTMLElement} */ (n);
        const r = n.getBoundingClientRect();
        return { groupKey: nc.dataset.dragGroup, idx: Number(nc.dataset.dragIndex), l: r.left, t: r.top, w: r.width, h: r.height };
      });
      return { groupKey: gk, gapAt: gapInGroup(cards, gk, x, y) };
    }
    return null;
  }

  function onMove(ev) {
    if (!st) return;
    st.moves += 1;
    st.lastX = ev.clientX;
    st.lastY = ev.clientY;
    if (!st.moved) {
      if (Math.abs(ev.clientX - st.x0) < THRESHOLD && Math.abs(ev.clientY - st.y0) < THRESHOLD) return;
      st.moved = true;
      document.body.classList.add('is-pointer-dragging');
      ghost = makeGhost(st.el);
      if (ghost) ghost.style.transform = 'rotate(1.2deg) scale(1.02)';
      st.sp = scrollParentOf(st.el);
      st.snapScroll = st.sp ? st.sp.scrollTop : 0;
      st.snap = takeSnapshot();
      onStart?.(st.id);
      raf = requestAnimationFrame(follow);
    }
    ev.preventDefault();
    const hit = hitTest(ev.clientX, ev.clientY);
    if (hit && hit.groupKey !== undefined) {
      st.hits += 1;
      considerHit(hit);
    } else {
      st.misses += 1;
    }
    // 每 8 次移动记一行：拖动现场不刷屏，也看得出移动事件到底有没有进来
    if (st.moves === 1 || st.moves % 8 === 0) {
      logDrag({
        surface: name,
        phase: 'move',
        moved: st.moved,
        moves: st.moves,
        hits: st.hits,
        misses: st.misses,
        x: ev.clientX,
        y: ev.clientY,
        hit: hit || null,
      });
    }
  }

  function onUp() {
    if (!st) return;
    const { id, moved, last, moves, hits } = st;
    // 松手时优先用「刚滑到、还没等它落定」的那个落点：手快的人拖过去就松，不该掉回上一格
    let target = pendingHit || last;
    // 落点里没有 ontoId 时，按松手那一刻的坐标再判一次（手掠过卡片边角再滑到正中很常见，
    // 那一下 gapAt 没变、`considerHit` 会早退，ontoId 就丢了）
    // 只有「停够 ONTO_DWELL」把 ontoId 亮出来的（st.last 带 ontoId）才允许并组；
    // 手快滑过去就松手的，这里把 ontoId 抹掉 —— 只当排序，不并进平行组
    const armedOnto = st.last && st.last.ontoId;
    if (moved && st.lastX !== undefined && armedOnto) {
      const fresh = hitTest(st.lastX, st.lastY);
      if (fresh && fresh.ontoId === armedOnto) target = { ...(target || {}), ...fresh };
    }
    if (target && target.ontoId && target.ontoId !== armedOnto) target = { ...target, ontoId: undefined };
    clearTimeout(ontoTimer);
    ontoTimer = 0;
    pendingOnto = null;
    if (st.lastX !== undefined && ghost) ghost.style.transform += ' rotate(0deg) scale(1)';
    cleanup();
    onCancel?.();
    logDrag({ surface: name, phase: 'up', moved, moves, hits, drop: moved ? target || null : null });
    if (moved) {
      lastDropAt = Date.now();
      if (target && target.groupKey !== undefined) onDrop?.(Number(id), target.groupKey, target.gapAt, target.ontoId);
    }
  }

  function onCancel_() {
    if (!st) return;
    const { moves, moved } = st;
    cleanup();
    onCancel?.();
    logDrag({ surface: name, phase: 'cancel', moves, moved });
  }

  return {
    /** 卡片上 @mousedown="sorter.down($event, c.id)" */
    down(ev, id) {
      if (ev.button !== 0) return;
      if (id === undefined || id === null) return;
      st = {
        id,
        el: ev.currentTarget || ev.target,
        x0: ev.clientX,
        y0: ev.clientY,
        lastX: ev.clientX,
        lastY: ev.clientY,
        sp: null,
        snap: null,
        snapScroll: 0,
        moved: false,
        last: null,
        moves: 0,
        hits: 0,
        misses: 0,
      };
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
      window.addEventListener('blur', onCancel_, true);
      document.addEventListener('dragstart', blockNative, true);
      // 按下就记一行：日志里没有 down，就说明 mousedown 根本没到组件上
      logDrag({
        surface: name,
        phase: 'down',
        id,
        x: ev.clientX,
        y: ev.clientY,
        target: ev.target?.className || ev.target?.tagName || '',
      });
    },
    /** 点击时先问一句：这次点击是不是拖动收尾？是就别跳转 */
    clickIsDrag() {
      return clickAfterDrag();
    },
    cancel: onCancel_,
  };
}
