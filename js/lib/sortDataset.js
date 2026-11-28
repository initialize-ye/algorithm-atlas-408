/**
 * 排序算法的共享教学数据集。
 *
 * 408 学生最高频的动作是「在两个排序算法之间来回对照」——
 * 「我刚才看到堆排序第 37 帧长这样，现在切到快排看看同一组数据」。
 * 若每个排序算法各自随机生成数据，这两件事都做不到：
 * 数据对不上、进度也回不去，等于每次切换都要从头再看一遍。
 *
 * 这里把数据集提到模块级并落到 sessionStorage：
 *   · 8 种排序算法共用同一组数，切换即可对照；
 *   · 页面刷新后仍是同一组数，学生可以接着上次继续；
 *   · 任何一种排序算法重新随机或应用自定义数据，其他算法立即跟随。
 *
 * 取值统一为「非负整数」：基数排序要求非负整数，统一后 8 种算法才可能共用一组数据。
 */

const STORAGE_KEY = "atlas.sort-dataset";
const DEFAULT_SIZE = 12;
const MIN_VALUE = 8;
const MAX_VALUE = 99;
const MIN_DATASET_SIZE = 4;
const MAX_DATASET_SIZE = 20;

let current = null; // { values: number[], seed: number }

/** 恢复数据必须本身合法；不过滤、不修补损坏或重复的旧数据。 */
export function isValidSharedValues(values) {
  return Array.isArray(values) &&
    values.length >= MIN_DATASET_SIZE &&
    values.length <= MAX_DATASET_SIZE &&
    values.every((v) => Number.isSafeInteger(v) && v >= 0) &&
    new Set(values).size === values.length;
}

/** 保留已有值并循环补足 size 个不重复整数，随机碰撞不会缩短结果。 */
export function fillUniqueValues(existing, size, random = Math.random) {
  const values = [...existing];
  const used = new Set(values);
  while (values.length < size) {
    const value = MIN_VALUE + Math.floor(random() * (MAX_VALUE - MIN_VALUE + 1));
    if (used.has(value)) continue;
    used.add(value);
    values.push(value);
  }
  return values;
}

/** 读 sessionStorage（可能损坏或来自旧版本，静默忽略）。 */
function loadPersisted() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !isValidSharedValues(parsed.values)) return null;
    return { values: [...parsed.values], seed: Number(parsed.seed) || 1 };
  } catch {
    return null;
  }
}

function persist() {
  if (!current) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* 隐私模式下 sessionStorage 可能不可用：静默降级为仅内存共享 */
  }
}

function generate(size) {
  return fillUniqueValues([], size);
}

/**
 * 取共享数据集；已发布的数据保持原长度，确保每个排序页看到同一组完整数据。
 * @param {number} n 仅在没有共享数据时用于生成初始数组
 * @returns {number[]} 共享数据的副本
 */
export function sharedValues(n) {
  if (!current) current = loadPersisted();
  if (current) return [...current.values];
  const fresh = generate(n);
  current = { values: fresh, seed: Date.now() % 100000 };
  persist();
  return [...fresh];
}

/**
 * 发布一组新的共享数据集（随机重置或应用自定义数据时调用）。
 * 共享数据集必须是「非负整数」——基数排序只支持非负整数，
 * 若发布带负数或小数的集合，radix 就无法与其它排序共用同一组数据。
 * @param {number[]} values 新的数据集
 * @returns {boolean} 是否成功发布（false 表示这组数据无法共享）
 */
export function setSharedValues(values) {
  if (!isValidSharedValues(values)) return false;
  current = { values: [...values], seed: Date.now() % 100000 };
  persist();
  return true;
}

/**
 * 生成一组全新的随机数据并发布为共享数据集（「随机数据」按钮使用）。
 * @param {number} n 元素个数
 * @returns {number[]} 新数据
 */
export function newSharedValues(n) {
  const fresh = generate(n);
  current = { values: fresh, seed: Date.now() % 100000 };
  persist();
  return [...fresh];
}

/** 当前共享数据集（只读副本）。 */
export function peekSharedValues() {
  if (!current) current = loadPersisted();
  return current ? [...current.values] : [];
}
