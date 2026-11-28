import { Timeline, button } from "../lib/timeline.js";
import { createExampleControls, createInputError, parseSearchInput } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "21,34,13,56,48,76,29,62,85,17|48";
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

export default function createSequential(ctx) {
  ctx.stage.innerHTML = `
    <div class="search-stage">
      <div class="search-target">TARGET <b id="seq-target">48</b><span id="seq-hint" style="margin-left:auto">从表尾向表头扫，0 号单元为哨兵</span></div>
      <div class="search-array" id="seq-array"></div>
      <div class="range-bar"><div class="range-fill" id="seq-progress" style="left:0;width:0"></div></div>
      <div class="half-note" id="seq-note">顺序查找不要求有序，平均查找长度 ASL = (n + 1) / 2。</div>
    </div>
  `;
  const arrayHost = ctx.stage.querySelector("#seq-array");
  const targetEl = ctx.stage.querySelector("#seq-target");
  const noteEl = ctx.stage.querySelector("#seq-note");
  const progressEl = ctx.stage.querySelector("#seq-progress");

  let data = [21, 34, 13, 56, 48, 76, 29, 62, 85, 17];
  let target = 48;
  let frames = [];
  let comparisons = 0;

  function generate() {
    frames = [];
    comparisons = 0;
    const push = (checking, found, status, code, visited = [], sentinel = false) => {
      frames.push({
        data: [...data],
        target,
        checking,
        found,
        sentinel,
        visited,
        status,
        code,
        metrics: [{ label: "COMPARE", value: comparisons }],
      });
    };
    // 教材哨兵方案：0 号单元放 target，真正的循环从表尾向表头扫。
    // 循环到 0 号时必然命中哨兵，因此不需要每次判断 i >= 1。
    const n = data.length;
    push(
      null, false,
      `准备查找 ${target}。把目标放入 0 号单元作哨兵，从表尾（位置 ${n}）向表头逐个比较。`,
      1
    );
    for (let i = n - 1; i >= 0; i--) {
      comparisons++;
      const pos = i + 1; // 1-based：表元素从位置 1 起
      if (data[i] === target) {
        push(i, i, `比较位置 ${pos} 的 A[${pos}] = ${data[i]}，与目标 ${target} 相等，查找成功，返回位置 ${pos}。`, 5, rangeFrom(i));
        return frames;
      }
      push(i, false, `比较位置 ${pos} 的 A[${pos}] = ${data[i]} ≠ ${target}，继续向表头。`, 3, rangeFrom(i));
    }
    // 真正的哨兵比较：0 号单元的值就是 target，循环在此命中并终止。
    comparisons++;
    push(
      null, false,
      `比较 0 号哨兵 A[0] = ${target}：与目标相等，循环终止；说明表中没有 ${target}，查找失败，返回 0。`,
      3, data.map((_, k) => k), true
    );
    push(null, false, `查找失败：哨兵命中后返回 0。`, 5, data.map((_, k) => k), true);
    function rangeFrom(k) { return Array.from({ length: n - k }, (_, j) => k + j); }
    return frames;
  }

  // 0 号单元：哨兵槽位（不放真实数据，仅用于可视化哨兵概念）。
  const sentinelWrap = document.createElement("div");
  sentinelWrap.className = "search-cell-wrap sentinel";
  sentinelWrap.innerHTML = `<span class="ptr-tag" hidden>i</span><div class="search-cell sentinel-cell">哨兵</div><div class="search-idx">0</div>`;
  arrayHost.appendChild(sentinelWrap);
  const sentinelCell = sentinelWrap.querySelector(".search-cell");

  let cells = [];
  function rebuildCells() {
    arrayHost.querySelectorAll(".search-cell-wrap:not(.sentinel)").forEach((node) => node.remove());
    cells = data.map((v, i) => {
      const wrap = document.createElement("div");
      wrap.className = "search-cell-wrap";
      wrap.innerHTML = `<span class="ptr-tag" hidden>i</span><div class="search-cell">${v}</div><div class="search-idx">${i + 1}</div>`;
      arrayHost.appendChild(wrap);
      return { wrap, cell: wrap.querySelector(".search-cell"), tag: wrap.querySelector(".ptr-tag"), animation: null };
    });
  }
  rebuildCells();

  function render(frame) {
    // 哨兵槽位显示当前查找目标
    sentinelCell.textContent = frame.target;
    sentinelCell.classList.toggle("checking", Boolean(frame.sentinel));
    cells.forEach((entry, i) => {
      const { cell, tag } = entry;
      const cls = ["search-cell"];
      if (frame.found === i) cls.push("found");
      else if (frame.checking === i) cls.push("checking");
      else if (frame.visited.includes(i)) cls.push("out-range");
      cell.className = cls.join(" ");
      cell.textContent = frame.data[i];
      const isPtr = i === frame.checking;
      const pointerChanged = isPtr && tag.hidden;
      tag.hidden = !isPtr;
      if (!isPtr) entry.animation?.cancel();
      else if (pointerChanged && !motionQuery.matches) {
        entry.animation?.cancel();
        entry.animation = tag.animate(
          [{ opacity: 0.35, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }],
          { duration: 220, easing: "ease-out" }
        );
      }
    });
    targetEl.textContent = frame.target;
    progressEl.style.width = frame.checking === null ? (frame.visited.length ? "100%" : "0") : `${((frame.checking + 1) / frame.data.length) * 100}%`;
    noteEl.textContent = frame.status;
  }

  frames = generate();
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
  input.value = "48";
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

  const randomBtn = button("随机数据", {
    iconName: "shuffle",
    onClick: () => {
      data = Array.from({ length: 10 }, () => 8 + Math.floor(Math.random() * 88));
      target = data[Math.floor(Math.random() * data.length)];
      input.value = target;
      inputError.clear();
      rebuildCells();
      frames = generate();
      timeline.setFrames(frames);
    },
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "无序数据列表|查找目标，例如 3,8,1,9|8；允许重复值",
    parse: (raw) => parseSearchInput(raw),
    apply: ({ values, target: nextTarget }) => {
      data = values;
      target = nextTarget;
      input.value = String(target);
      inputError.clear();
      rebuildCells();
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, searchBtn, randomBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
