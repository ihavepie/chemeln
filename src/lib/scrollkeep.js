/**
 * 换页回来，把主滚动容器的位置放回去。
 *
 * 全站的滚动都在内层容器上（列表 / 记录页 `.editor`、其余单页 `.single`），
 * window 本身不滚，所以 vue-router 的 scrollBehavior 管不到。
 * 这里在 beforeEach（还是旧页面的 DOM）记下滚到哪，afterEach 之后等页面数据 / 版面
 * 渲染完再放回去：内容异步加载时高度一时不够，先设不进去就每 60ms 再试，最多 2.5s；
 * 期间用户一滚轮 / 一碰屏就放弃，别跟用户抢滚动条。
 */
const mem = new Map();
let restoreSeq = 0;

function scroller() {
  return document.querySelector('.editor') || document.querySelector('.single');
}

function restore(path) {
  const seq = ++restoreSeq;
  const want = mem.get(path) || 0;
  if (want <= 0) return;
  const born = performance.now();
  const clear = () => {
    clearInterval(int);
    window.removeEventListener('wheel', clear);
    window.removeEventListener('touchstart', clear);
  };
  const tick = () => {
    if (seq !== restoreSeq) return clear();
    const el = scroller();
    if (el) el.scrollTop = want;
    if (el && Math.abs(el.scrollTop - want) < 1) return clear();
    if (performance.now() - born > 2500) clear();
  };
  const int = setInterval(tick, 60);
  window.addEventListener('wheel', clear, { passive: true });
  window.addEventListener('touchstart', clear, { passive: true });
  tick();
}

export function installScrollKeep(router) {
  router.beforeEach((to, from) => {
    if (!from.fullPath || from.fullPath === to.fullPath) return;
    const el = scroller();
    if (el) mem.set(from.fullPath, Math.round(el.scrollTop));
  });
  router.afterEach((to) => {
    // 等本轮 DOM 更新完再试着放回去（restore 自己会重试等异步数据）
    setTimeout(() => restore(to.fullPath), 0);
  });
}
