import { analyzeSmiles } from './chem.js';

/**
 * 试剂库结构缩略图：同一张 SMILES 只画一次，排队渲染（一次同时 2 张）。
 * 用分析出来的 SVG 复用本项目的结构式观感（重排 / 摆正），而不是拉 PubChem 的图。
 * 缓存只活在这次页面里；SMILES 本身由服务端从 lookup 缓存带出来。
 */
const svgBySmiles = new Map();
const pending = new Map();
const queue = [];
let active = 0;
const CONCURRENT = 2;

function pump() {
  while (active < CONCURRENT && queue.length) {
    const job = queue.shift();
    active += 1;
    analyzeSmiles(job.key)
      .then((parsed) => {
        const svg = (parsed && parsed.svg) || '';
        svgBySmiles.set(job.key, svg);
        job.resolve(svg);
      })
      .catch(() => {
        svgBySmiles.set(job.key, '');
        job.resolve('');
      })
      .finally(() => {
        pending.delete(job.key);
        active -= 1;
        pump();
      });
  }
}

/** 已经在缓存里的一张（没画过返回 null，与「画了但没画出来」的 '' 区分） */
export function peekStructureSvg(smiles) {
  const key = String(smiles || '').trim();
  return svgBySmiles.has(key) ? svgBySmiles.get(key) : null;
}

/** 排一张结构图，返回 SVG 字符串（画不出就是 ''） */
export function loadStructureSvg(smiles) {
  const key = String(smiles || '').trim();
  if (!key) return Promise.resolve('');
  if (svgBySmiles.has(key)) return Promise.resolve(svgBySmiles.get(key));
  if (pending.has(key)) return pending.get(key);
  const p = new Promise((resolve) => {
    queue.push({ key, resolve });
    pump();
  });
  pending.set(key, p);
  return p;
}
