import { Timeline } from "../lib/timeline.js";
import { createExampleControls, parseKMPInput } from "../lib/exampleInput.js";

const DEFAULT_TEXT = "ABABABCABABABCAB";
const DEFAULT_PATTERN = "ABABC";
const MATCH_CODE = Object.freeze({
  init: 11,
  compare: 13,
  advance: 14,
  slide: 15,
  success: 17,
  failure: 18,
});

export function buildNext(p) {
  const m = p.length;
  const next = Array(m + 1).fill(0);
  let i = 1;
  let j = 0;
  next[1] = 0;
  while (i < m) {
    if (j === 0 || p[i - 1] === p[j - 1]) {
      i++;
      j++;
      next[i] = j;
    } else {
      j = next[j];
    }
  }
  return next;
}

export function buildKMPFrames(text = DEFAULT_TEXT, pattern = DEFAULT_PATTERN) {
  const next = buildNext(pattern);
  const frames = [];
  let i = 1;
  let j = 1;
  let comparisons = 0;
  const push = (status, code, cls = {}) => {
    frames.push({
      i, j,
      status,
      code,
      comparisons,
      match: cls.match ?? null,
      mismatch: cls.mismatch ?? null,
      found: cls.found ?? false,
    });
  };
  push("初始化：i = 1，j = 1，开始比较主串与模式串的第一个字符。", MATCH_CODE.init);
  while (i <= text.length && j <= pattern.length) {
    comparisons++;
    if (text[i - 1] === pattern[j - 1]) {
      push(`TEXT[${i}] = '${text[i - 1]}' 与 P[${j}] = '${pattern[j - 1]}' 相等，i、j 同时后移。`, MATCH_CODE.compare, { match: { i, j } });
      i++;
      j++;
    } else {
      push(`失配：TEXT[${i}] = '${text[i - 1]}' ≠ P[${j}] = '${pattern[j - 1]}'。`, MATCH_CODE.compare, { mismatch: { i, j } });
      if (j === 1) {
        i++;
        push(`j 已经是 1，没有可用的前缀信息，主串指针 i 右移一位。`, MATCH_CODE.advance);
      } else {
        const old = j;
        j = next[j];
        push(`根据 next[${old}] = ${j}，模式串右滑，j 跳到 ${j}；主串指针 i 保持不动。`, MATCH_CODE.slide);
      }
    }
  }
  if (j > pattern.length) {
    push(`匹配成功！模式串出现在主串下标 ${i - pattern.length}（从 1 开始计数）。`, MATCH_CODE.success, { found: true });
  } else {
    push("主串扫描结束，未找到完整匹配。", MATCH_CODE.failure);
  }
  return frames;
}

export default function createKMP(ctx) {
  let text = DEFAULT_TEXT;
  let pattern = DEFAULT_PATTERN;
  let next = buildNext(pattern);
  ctx.stage.innerHTML = `
    <div class="kmp-stage">
      <div class="kmp-banner"><span>PATTERN</span><b id="kmp-pattern">${pattern}</b><span id="kmp-next">next = [${next.slice(1).join(", ")}]</span></div>
      <div class="kmp-scroll">
        <div class="kmp-row kmp-pattern-row" id="kmp-pattern-row"></div>
        <div class="kmp-row" id="kmp-text-row"></div>
        <div class="kmp-row kmp-ptr-row" id="kmp-ptr-row"></div>
      </div>
      <div class="kmp-result" id="kmp-result">主串指针 i 不回退；失配时只移动模式串。</div>
      <div class="aux-bar" id="kmp-aux"></div>
    </div>
  `;
  const patternLabel = ctx.stage.querySelector("#kmp-pattern");
  const nextLabel = ctx.stage.querySelector("#kmp-next");
  const patternRow = ctx.stage.querySelector("#kmp-pattern-row");
  const textRow = ctx.stage.querySelector("#kmp-text-row");
  const ptrRow = ctx.stage.querySelector("#kmp-ptr-row");
  const resultEl = ctx.stage.querySelector("#kmp-result");
  const aux = ctx.stage.querySelector("#kmp-aux");

  let frames = buildKMPFrames(text, pattern);
  let patternCells = [];
  let textCells = [];
  let nextChips = [];
  let patternInner;
  let pointerEl;
  let pointerText;
  let resultBadge;
  let resultText;
  let pitch = 0;

  function cellPitch() {
    const style = getComputedStyle(patternRow);
    const renderedCell = patternRow.querySelector(".kmp-cell") || textRow.querySelector(".kmp-cell");
    // 已渲染时用实际宽度，首帧 offsetWidth 为 0 时回退到统一的 CSS 变量。
    const cellSize = renderedCell?.offsetWidth || parseFloat(style.getPropertyValue("--kmp-cell-size")) || 0;
    const gapVar = parseFloat(style.getPropertyValue("--kmp-gap"));
    const gap = Number.isFinite(gapVar) ? gapVar : parseFloat(style.columnGap) || 0;
    return cellSize + gap;
  }

  function rebuildCells() {
    patternRow.innerHTML = `<span class="kmp-label">PATTERN</span><div class="kmp-inner">${[...pattern]
      .map((ch, idx) => `<div style="display:flex;flex-direction:column;align-items:center"><div class="kmp-cell">${ch}</div><div class="kmp-idx">${idx + 1}</div></div>`)
      .join("")}</div>`;
    textRow.innerHTML = `<span class="kmp-label">TEXT</span>${[...text]
      .map((ch, idx) => `<div style="display:flex;flex-direction:column;align-items:center"><div class="kmp-cell">${ch}</div><div class="kmp-idx">${idx + 1}</div></div>`)
      .join("")}`;
    ptrRow.innerHTML = `<span class="kmp-label">POINTER</span><div class="kmp-pointer"><span class="kmp-cell">j=1</span></div>`;
    aux.innerHTML = `
      <div class="aux-block"><span>NEXT</span><div class="aux-chips">${next
        .slice(1)
        .map((v, idx) => `<span class="aux-chip">${idx + 1}:${v}</span>`)
        .join("")}</div></div>
      <div class="aux-block"><span>SHIFT</span><span class="aux-chip cool">0</span></div>
    `;
    patternInner = patternRow.querySelector(".kmp-inner");
    pointerEl = ptrRow.querySelector(".kmp-pointer");
    pointerText = pointerEl.querySelector(".kmp-cell");
    patternCells = [...patternInner.children].map((wrap) => wrap.firstElementChild);
    textCells = [...textRow.children].slice(1).map((wrap) => wrap.firstElementChild);
    nextChips = [...aux.querySelectorAll(".aux-block:first-child .aux-chip")];
    pitch = cellPitch();
  }

  resultEl.innerHTML = `<b hidden>MATCH</b><span></span>`;
  resultBadge = resultEl.querySelector("b");
  resultText = resultEl.querySelector("span");
  rebuildCells();

  const render = (frame) => {
    const delta = frame.i - frame.j;
    const shift = Math.max(0, delta);
    const offset = shift * pitch;
    patternInner.style.marginLeft = `${offset}px`;
    pointerEl.style.marginLeft = `${offset}px`;
    pointerText.textContent = `j=${frame.j}`;
    patternCells.forEach((cell, idx) => {
      const pos = idx + 1;
      cell.classList.toggle("match", frame.match?.j === pos);
      cell.classList.toggle("mismatch", frame.mismatch?.j === pos);
      cell.classList.toggle("current", pos === frame.j);
    });
    textCells.forEach((cell, idx) => {
      const pos = idx + 1;
      cell.classList.toggle("match", frame.match?.i === pos);
      cell.classList.toggle("mismatch", frame.mismatch?.i === pos);
      cell.classList.toggle("current", pos === frame.i);
      cell.classList.toggle("ghost", pos < delta + 1);
    });
    nextChips.forEach((chip, idx) => chip.classList.toggle("hot", idx + 1 === frame.j));
    aux.querySelector(".aux-block:last-child .aux-chip").textContent = shift;
    resultBadge.hidden = !frame.found;
    resultText.textContent = frame.found
      ? ` 模式串在主串中出现，起始下标 ${frame.i - pattern.length}（从 1 开始计数）。`
      : frame.mismatch
        ? `失配位置：TEXT[${frame.mismatch.i}] ↔ P[${frame.mismatch.j}]`
        : `i = ${frame.i}，j = ${frame.j}，已比较 ${frame.comparisons} 次。`;
  };

  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });
  const onResize = () => {
    pitch = cellPitch();
    if (timeline.frame) render(timeline.frame);
  };
  window.addEventListener("resize", onResize);

  const exampleControls = createExampleControls({
    timeline,
    initial: `${DEFAULT_TEXT}|${DEFAULT_PATTERN}`,
    format: "主串|模式串，仅限字母或数字",
    placeholder: "ABABABCABABABCAB|ABABC",
    parse: parseKMPInput,
    apply: ({ text: nextText, pattern: nextPattern }) => {
      text = nextText;
      pattern = nextPattern;
      next = buildNext(pattern);
      patternLabel.textContent = pattern;
      nextLabel.textContent = `next = [${next.slice(1).join(", ")}]`;
      rebuildCells();
      frames = buildKMPFrames(text, pattern);
      return frames;
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, exampleControls);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => { window.removeEventListener("resize", onResize); timeline.destroy(); } };
}
