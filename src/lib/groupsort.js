/**
 * 组员行的先后：组里存了 `exp_groups.order_json`（手动拖过）就按它，没存过 / 里面的号
 * 已经不在组里（换组、删记录）就退回「创建先后」。
 *
 * **排第一的那条就是基准**——中栏卡片堆、卡片墙、记录页书签都认这一个顺序，
 * 别在别处再写一份 `sort((a,b)=>a.id-b.id)`，那样拖完顺序两边的「基准」会对不上。
 */
export function sortMembers(ms) {
  let ord = [];
  const raw = String((ms[0] || {}).group_order || '').trim();
  if (raw) {
    try {
      const a = JSON.parse(raw);
      if (Array.isArray(a)) ord = a.map(Number);
    } catch { /* 坏 JSON 当没存过 */ }
  }
  const rank = (m) => {
    const i = ord.indexOf(Number(m.id));
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...ms].sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}
