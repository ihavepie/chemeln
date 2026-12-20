/**
 * 变量行 Entry 的「默认名字」：设置里可以改格式（uiprefs → `entryFmt`）。
 * 占位符：`{code}` 实验编号 / `{n}` 序号（从 1 起）/ `{letter}` a、b、c…（26 以后 aa、ab…）。
 * 没写格式 / 空 = `Entry {n}`（老样子）。自己起过名字的行走 `conds[].label`，不套这个。
 */
export const ENTRY_FMT_DEFAULT = 'Entry {n}';
export const ENTRY_FMT_HINT = '占位符：{code} 实验编号 · {n} 序号（1、2、3）· {letter} 字母（a、b、c）';

/** 0 → a、25 → z、26 → aa（跟 Excel 列名一样） */
export function entryLetter(i) {
  let n = Math.max(0, Number(i) || 0);
  let s = '';
  do {
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export function entryName(fmt, code, i) {
  const tpl = String(fmt ?? '').trim() || ENTRY_FMT_DEFAULT;
  return tpl
    .replace(/\{code\}/g, String(code ?? ''))
    .replace(/\{n\}/g, String((Number(i) || 0) + 1))
    .replace(/\{letter\}/g, entryLetter(i));
}
