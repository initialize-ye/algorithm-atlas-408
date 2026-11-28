import { Timeline, button } from "../lib/timeline.js";
import { createExampleControls, createInputError, parseBlockInput } from "../lib/exampleInput.js";

const DEFAULT_BLOCKS = [[12, 18, 24, 30], [33, 37, 42, 49], [52, 58, 63, 71]];
const DEFAULT_EXAMPLE = "12,18,24,30;33,37,42,49;52,58,63,71|37";

export default function createBlockSearch(ctx) {
  let blocks = DEFAULT_BLOCKS.map((block) => [...block]);
  let target = 37;
  let frames = [];
  let comparisons = 0;

  ctx.stage.innerHTML = `
    <div class="block-stage">
      <div class="search-target">TARGET <b id="block-target">37</b><span id="block-hint" style="margin-left:auto">索引表记录每块最大关键字</span></div>
      <div class="block-index" id="block-index"></div>
      <div class="block-array" id="block-array"></div>
      <div class="half-note" id="block-note">先在索引表中确定目标所在块，再进入块内顺序查找。</div>
    </div>
  `;
  const indexHost = ctx.stage.querySelector("#block-index");
  const arrayHost = ctx.stage.querySelector("#block-array");
  const noteEl = ctx.stage.querySelector("#block-note");
  const targetEl = ctx.stage.querySelector("#block-target");

  function generate() {
    frames = [];
    comparisons = 0;
    let activeBlock = -1;
    let checking = null;
    let found = null;
    let phase = "index";
    const push = (status, code) => {
      frames.push({
        activeBlock,
        checking,
        found,
        phase,
        target,
        status,
        code,
        metrics: [{ label: "COMPARE", value: comparisons }],
      });
    };
    const maxima = blocks.map((block) => Math.max(...block));
    const offsets = [];
    let total = 0;
    blocks.forEach((block) => { offsets.push(total); total += block.length; });
    push(`初始状态：索引表保存各块的最大关键字 ${maxima.join("、")}。先扫描索引表。`, 1);
    for (let b = 0; b < blocks.length; b++) {
      activeBlock = b;
      comparisons++;
      const max = Math.max(...blocks[b]);
      if (target <= max) {
        push(`索引项 ${b + 1}：最大关键字 ${max} ≥ ${target}，目标只能落在第 ${b + 1} 块。`, 2);
        phase = "block";
        for (let i = 0; i < blocks[b].length; i++) {
          checking = i;
          comparisons++;
          if (blocks[b][i] === target) {
            found = i;
            const index = offsets[b] + i;
            push(`块内顺序查找：A[${index}] = ${target}，命中，返回下标 ${index}。`, 6);
            return frames;
          }
          const index = offsets[b] + i;
          push(`块内顺序查找：A[${index}] = ${blocks[b][i]} ≠ ${target}，继续。`, 6);
        }
        push(`第 ${b + 1} 块扫描完毕仍未找到，查找失败。`, 7);
        return frames;
      }
      push(`索引项 ${b + 1}：最大关键字 ${max} < ${target}，跳过该块。`, 2);
    }
    push(`索引表已经扫描完，目标 ${target} 不在任何块中。`, 3);
    return frames;
  }

  frames = generate();

  const render = (frame) => {
    const offsets = [];
    let total = 0;
    blocks.forEach((block) => { offsets.push(total); total += block.length; });
    indexHost.innerHTML = blocks
      .map((b, i) => {
        const active = i === frame.activeBlock;
        return `<div class="block-index-item ${active ? "active" : ""}">
          <span class="bi-no">块 ${i + 1}</span>
          <span class="bi-max">max ${Math.max(...b)}</span>
          <span class="bi-range">[${Math.min(...b)} … ${Math.max(...b)}]</span>
        </div>`;
      })
      .join("");
    arrayHost.innerHTML = blocks
      .map((block, b) => {
        const dim = frame.phase === "block" && frame.activeBlock !== b;
        return `<div class="block-group ${dim ? "dim" : ""} ${frame.activeBlock === b ? "active" : ""}">
          <div class="block-label">BLOCK ${b + 1}</div>
          <div class="block-cells">${block
            .map((v, i) => {
              const idx = offsets[b] + i;
              const isFound = frame.phase === "block" && frame.activeBlock === b && frame.found === i;
              const isChecking = frame.phase === "block" && frame.activeBlock === b && frame.checking === i;
              return `<div class="block-cell-wrap"><div class="search-cell ${isFound ? "found" : isChecking ? "checking" : ""}">${v}</div><div class="search-idx">${idx}</div></div>`;
            })
            .join("")}</div>
        </div>`;
      })
      .join("");
    targetEl.textContent = frame.target;
    noteEl.textContent = frame.status;
  };

  const timeline = new Timeline({
    frames,
    onFrame: render,
    onStatus: (s) => ctx.status(s),
    onMetrics: (m) => ctx.metrics(m),
    onCode: (c) => ctx.code(c),
  });

  const input = document.createElement("input");
  input.className = "text-input";
  input.type = "number";
  input.value = "37";
  input.setAttribute("aria-label", "查找目标");
  const inputError = createInputError(input, ctx.toast);

  const searchBtn = button("查找", {
    iconName: "search",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("查找目标必须是有限整数"); return; }
      inputError.clear();
      target = v;
      frames = generate();
      timeline.setFrames(frames);
      timeline.play(false);
    },
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "块1;块2;…|目标；每块 1–8 个整数，块间最大/最小范围不得重叠",
    parse: (raw) => parseBlockInput(raw),
    apply: ({ blocks: nextBlocks, target: nextTarget }) => {
      blocks = nextBlocks;
      target = nextTarget;
      input.value = String(target);
      inputError.clear();
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, searchBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
