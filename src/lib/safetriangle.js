/**
 * 三级菜单的「安全三角 / 预测锥」用的点在三角形内判断。
 * 顶点 a = 鼠标离开父菜单时的位置；b / c = 子菜单靠父菜单那条边的上下角。
 * 光标沿这条走廊斜着移向子菜单时，菜单不该因为中途划过别的行而关掉。
 */
export function insideTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const cross = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
  const d1 = cross(px, py, ax, ay, bx, by);
  const d2 = cross(px, py, bx, by, cx, cy);
  const d3 = cross(px, py, cx, cy, ax, ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}
