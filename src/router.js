import { createRouter, createWebHashHistory } from 'vue-router';
import { installScrollKeep } from './lib/scrollkeep.js';

/**
 * 每个页面都**懒加载**（`() => import(...)`）：以前一次性静态 import 进来，首屏要把
 * 编辑器、画板、筛选表、设置页全下完才出画面（1.5 MB 一个 chunk）。拆开之后各页各一个
 * chunk，Vite 的模块预取会在浏览器闲时把相邻页预取回来，点过去并不慢。
 * 只有外壳用到的组件留在 `App.vue` 里同步引（导轨、列表这类）。
 */
const DashboardView = () => import('./views/DashboardView.vue');
const EditorView = () => import('./views/EditorView.vue');
const EmptyEditor = () => import('./views/EmptyEditor.vue');
const CompoundsView = () => import('./views/CompoundsView.vue');
const CompoundDetail = () => import('./views/CompoundDetail.vue');
const ScreeningsView = () => import('./views/ScreeningsView.vue');
const ScreeningView = () => import('./views/ScreeningView.vue');
const SettingsView = () => import('./views/SettingsView.vue');
const TrashView = () => import('./views/TrashView.vue');
const ReagentLibView = () => import('./views/ReagentLibView.vue');
const SpectraView = () => import('./views/SpectraView.vue');
const BoardsView = () => import('./views/BoardsView.vue');
const MobileHome = () => import('./components/MobileHome.vue');

/** 手机上只放这几页（扫瓶签看档案 / 看记录 / 拍照上传），其它一律送到 `#/m` */
const PHONE_ALLOWED = ['compound', 'editor', 'mobile'];

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: DashboardView },
    { path: '/list', name: 'list', component: EmptyEditor },
    { path: '/m', name: 'mobile', component: MobileHome },
    { path: '/e/:id', name: 'editor', component: EditorView },
    { path: '/compounds', name: 'compounds', component: CompoundsView },
    {
      path: '/c/:id',
      name: 'compound',
      component: CompoundDetail,
      props: (route) => ({ compoundId: route.params.id }),
    },
    { path: '/screenings', name: 'screenings', component: ScreeningsView },
    { path: '/s/:id', name: 'screening', component: ScreeningView },
    // 「对照」页已撤（用户：排版板够了），老链接直接送到排版板
    { path: '/compare', redirect: '/boards' },
    { path: '/reagents', name: 'reagents', component: ReagentLibView },
    // 谱图库：实验附件 + 化合物文件里的谱图类汇总（原始 FID/mnova + 处理后的 PDF/图）
    { path: '/spectra', name: 'spectra', component: SpectraView },
    { path: '/boards', name: 'boards', component: BoardsView },
    // 排版板 = Excalidraw 那套画布（老 HTML 画布已废弃）
    { path: '/b/:id', name: 'board', component: () => import('./views/BoardV2View.vue') },
    { path: '/b2/:id', redirect: (to) => `/b/${to.params.id}` },
    { path: '/trash', name: 'trash', component: TrashView },
    { path: '/settings', name: 'settings', component: SettingsView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

/* 懒加载的页面 chunk 拿不到（最典型：刚 `npm run build` 换了文件名，而这个页面还是旧的），
   路由会静默失败、看起来就是「点了没反应 / 页面加载不出来」。
   本机单人用，直接整页刷新一次就能拿到新构建——比让人猜「是不是没刷新」强。 */
router.onError((err, to) => {
  const msg = String((err && err.message) || err || '');
  const stale = /dynamically imported module|Importing a module script failed|Loading chunk|module script/i.test(msg);
  if (!stale) return;
  const key = 'eln:stale-reload';
  const last = Number(sessionStorage.getItem(key) || 0);
  if (Date.now() - last < 8000) return; // 刷过还是不行就别死循环
  sessionStorage.setItem(key, String(Date.now()));
  if (to && to.fullPath) location.hash = to.fullPath;
  location.reload();
});

// 手机上打开根地址 / 桌面版页面（工作台、化合物墙、设置…）→ 直接进「最近实验」
// 以前是在 App.vue 的 onMounted 里判断，那时 route.name 还没定，结果只显示「请到电脑上用」。
router.beforeEach((to) => {
  if (typeof window === 'undefined') return true;
  if (window.innerWidth > 820) return true;
  return PHONE_ALLOWED.includes(String(to.name)) ? true : { name: 'mobile' };
});

// 换页回来把内层滚动容器的位置放回去（window 不滚，scrollBehavior 管不到）
installScrollKeep(router);
