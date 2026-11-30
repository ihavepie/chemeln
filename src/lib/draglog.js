/**
 * 拖动诊断：把一次拖动的现场发给本机服务，落到 `data/drag-debug.log`。
 *
 * 为什么需要它：合成事件在测试里永远「成功」，真鼠标却可能一个 `mousemove` 都传不到页面。
 * 用户拖一次之后，日志里就能看出到底卡在「按下没触发」「没收到移动」「起了拖但没落点」哪一步。
 * 默认关（拖动是最高频的操作，不该每次都往磁盘写一行、还跟着 data/ 进备份）。
 * 要查拖动问题时，控制台执行 `localStorage.elnDragDebug = '1'` 再拖一次。
 */
export function logDrag(payload) {
  try {
    if (typeof localStorage === 'undefined' || localStorage.elnDragDebug !== '1') return;
    // **同步 XHR**：自动化的拖动检查（jsrun）里求值一返回进程就没了，普通 fetch 会被掐掉；
    // 这条只在 `localStorage.elnDragDebug === '1'` 时才走到，正常使用没有成本。
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/debug/drag', false);
    xhr.setRequestHeader('content-type', 'application/json');
    xhr.send(JSON.stringify(payload));
  } catch {
    /* 记不上就算了，绝不能影响拖动本身 */
  }
}
