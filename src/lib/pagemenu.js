import { openCtxMenu, CTX_SEP } from './ctxmenu.js';
import { router } from '../router.js';
import { createExperiment, createCompound, loadList, loadCompounds } from '../store.js';
import { toast } from './feedback.js';
import { promptNewCategory } from './catmenu.js';

/**
 * 空白处（页面底色、纸面、表格缝里）右键：接管系统菜单，给一份「到处都能用」的菜单。
 * 卡片、组头、列表行自己有菜单（它们会先 preventDefault + stopPropagation），轮不到这里。
 * 输入框里、以及选了一段文字时**不接管**——那里要复制粘贴，交给系统。
 */
/**
 * 页面可以把自己那份「空白处右键」接管过去（挂了就优先用它的，卸载时自动解除）。
 * 返回一个解除函数，页面在 onBeforeUnmount 里调一下。
 * 处理器返回 `false` = 这一次不接管，落回通用菜单。
 */
let pageOverride = null;
export function setPageMenu(handler) {
  pageOverride = handler;
  return () => {
    if (pageOverride === handler) pageOverride = null;
  };
}

export function openPageMenu(ev) {
  if (pageOverride && pageOverride(ev) !== false) return;

  const onCompounds = router.currentRoute.value.path.startsWith('/c');
  // 「新建」这类会落数据的动作**收进子菜单、放最底下**：右键十次有九次是想刷新或跳页，
  // 一打开就顶着「新建实验」太容易点错（用户报过）。
  openCtxMenu(
    ev,
    [
      { key: 'reload', label: '刷新当前列表', icon: 'down' },
      CTX_SEP,
      { key: 'home', label: '工作台', icon: 'flask' },
      { key: 'list', label: '实验记录', icon: 'file' },
      { key: 'compounds', label: '化合物库', icon: 'molecule' },
      { key: 'settings', label: '设置', icon: 'settings' },
      CTX_SEP,
      {
        key: 'new',
        label: '新建…',
        icon: 'plus',
        sub: [
          { key: 'new-exp', label: '新建实验', icon: 'plus' },
          { key: 'new-cmp', label: '新建化合物', icon: 'plus' },
          { key: 'new-cat', label: onCompounds ? '新建化合物分类' : '新建实验分类', icon: 'folder' },
        ],
      },
    ],
    async (key) => {
      try {
        if (key === 'new-exp') {
          const exp = await createExperiment();
          router.push(`/e/${exp.id}`);
          return;
        }
        if (key === 'new-cmp') {
          const c = await createCompound();
          router.push(`/c/${c.id}`);
          return;
        }
        if (key === 'new-cat') {
          await promptNewCategory(onCompounds ? 'compound' : 'experiment');
          return;
        }
        if (key === 'reload') {
          await (onCompounds ? loadCompounds() : loadList());
          return;
        }
        const paths = { home: '/', list: '/list', compounds: '/compounds', settings: '/settings' };
        if (paths[key]) router.push(paths[key]);
      } catch (e) {
        toast(e.message || '没做成', 'err');
      }
    }
  );
}

/**
 * 这个右键要不要让给系统：输入框 / 下拉 / 链接 / 图片（存图、复制链接）里要原生菜单；
 * 选中了字也要复制（复制选中内容）。`images:false` = 图片上我们有针对性的菜单
 *（比如 TLC 缩略图的「看大图 / 删除」），此时不把它让给原生菜单。
 */
export function keepNativeMenu(ev, opts = {}) {
  const t = ev.target;
  const tag = (t?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return true;
  if (tag === 'a' && t?.closest?.('a[href]')) return true;
  if (opts.images !== false && tag === 'img') return true;
  const sel = String(window.getSelection?.()?.toString() || '');
  return sel.length > 0;
}
