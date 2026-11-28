import { Timeline, button } from "../lib/timeline.js";
import { createExampleControls, parseSearchInput } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "7,12,18,24,31,38,45,52,60,68,77,86|45";
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

export default function createBinary(ctx) {
  ctx.stage.innerHTML = `
    <div class="search-stage">
      <div class="search-target">TARGET <b id="bin-target">45</b><span id="bin-range" style="margin-left:auto">low = 0 · high = 11</span></div>
      <div class="search-array" id="bin-array"></div>
      <div class="range-bar"><div class="range-fill" id="bin-range-fill" style="left:0;width:100%"></div></div>
      <div class="half-note" id="bin-note">折半查找要求表有序；每次把候选区间缩小一半。</div>
    </div>
  `;
  const arrayHost = ctx.stage.querySelector("#bin-array");
  const targetEl = ctx.stage.querySelector("#bin-target");
  const rangeEl = ctx.stage.querySelector("#bin-range");
  const noteEl = ctx.stage.querySelector("#bin-note");
  const fillEl = ctx.stage.querySelector("#bin-range-fill");

  let data = [7, 12, 18, 24, 31, 38, 45, 52, 60, 68, 77, 86];
  let target = 45;
  let frames = [];
  let comparisons = 0;
  let cells = [];
  function rebuildCells() {
    arrayHost.innerHTML = "";
    cells = data.map((v, i) => {
      const wrap = document.createElement("div");
      wrap.className = "search-cell-wrap";
      wrap.innerHTML = `<span class="ptr-tag" hidden></span><div class="search-cell">${v}</div><div class="search-idx">${i}</div>`;
      arrayHost.appendChild(wrap);
      return { wrap, cell: wrap.querySelector(".search-cell"), tag: wrap.querySelector(".ptr-tag"), animation: null };
    });
  }
  rebuildCells();

  function generate() {
    frames = [];
    comparisons = 0;
    let low = 0;
    let high = data.length - 1;
    const push = (mid, found, status, code, action = "") => {
      frames.push({
        data: [...data],
        target,
        low,
        high,
        mid,
        found,
        action,
        status,
        code,
        metrics: [{ label: "COMPARE", value: comparisons }],
      });
    };
    push(null, false, `初始区间 [0, ${high}]。取中点 mid = ⌊(low + high) / 2⌋。当前表：${data.join(", ")}（目标 ${target}）。`, 2);
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      comparisons++;
      if (data[mid] === target) {
        push(mid, true, `A[${mid}] = ${data[mid]} = ${target}，查找成功，返回下标 ${mid}。`, 5, "found");
        return frames;
      }
      if (data[mid] > target) {
        high = mid - 1;
        push(mid, false, `A[${mid}] = ${data[mid]} > ${target}，目标只可能在左半区，high = mid − 1 = ${high}。`, 7, "left");
      } else {
        low = mid + 1;
        push(mid, false, `A[${mid}] = ${data[mid]} < ${target}，目标只可能在右半区，low = mid + 1 = ${low}。`, 9, "right");
      }
    }
    push(null, false, `low = ${low} 超过 high = ${high}，区间为空，查找失败。`, 11, "fail");
    return frames;
  }

  function render(frame) {
    const tags = {};
    const addTag = (i, label) => {
      if (i === null || i === undefined) return;
      (tags[i] ||= []).push(label);
    };
    addTag(frame.low, "low");
    addTag(frame.mid, "mid");
    addTag(frame.high, "high");
    cells.forEach((entry, i) => {
      const { cell, tag } = entry;
      const cls = ["search-cell"];
      if (i < frame.low || i > frame.high) cls.push("out-range");
      else cls.push("in-range");
      if (i === frame.mid) cls.push(frame.found && i === frame.mid ? "found" : "mid");
      cell.className = cls.join(" ");
      cell.textContent = frame.data[i];
      const labels = tags[i]?.join(" · ") || "";
      const labelsChanged = tag.textContent !== labels;
      tag.hidden = !labels;
      tag.textContent = labels;
      if (labels && labelsChanged && !motionQuery.matches) {
        entry.animation?.cancel();
        entry.animation = tag.animate(
          [{ opacity: 0.35, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }],
          { duration: 220, easing: "ease-out" }
        );
      }
    });
    targetEl.textContent = frame.target;
    rangeEl.textContent = `low = ${frame.low} · high = ${frame.high}${frame.mid !== null ? ` · mid = ${frame.mid}` : ""}`;
    if (frame.low <= frame.high) {
      fillEl.style.left = `${(frame.low / frame.data.length) * 100}%`;
      fillEl.style.width = `${((frame.high - frame.low + 1) / frame.data.length) * 100}%`;
    } else {
      fillEl.style.width = "0";
    }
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
  input.value = "45";
  input.setAttribute("aria-label", "查找目标");
  input.setAttribute("aria-describedby", "bin-target-error");
  const errorEl = document.createElement("span");
  errorEl.className = "example-error";
  errorEl.id = "bin-target-error";
  errorEl.role = "alert";
  errorEl.hidden = true;
  const clearError = () => {
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    errorEl.hidden = true;
    errorEl.textContent = "";
  };
  const fail = (message) => {
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.focus({ preventScroll: true });
  };
  input.addEventListener("input", clearError);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") searchBtn.click();
  });

  const searchBtn = button("查找", {
    iconName: "search",
    onClick: () => {
      if (input.value.trim() === "") { fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { fail("查找目标必须是有限整数"); return; }
      clearError();
      target = v;
      frames = generate();
      timeline.setFrames(frames);
      timeline.play(false);
    },
  });

  const randomBtn = button("随机有序表", {
    iconName: "shuffle",
    onClick: () => {
      const set = new Set();
      while (set.size < 12) set.add(5 + Math.floor(Math.random() * 90));
      data = [...set].sort((a, b) => a - b);
      target = data[Math.floor(Math.random() * data.length)];
      input.value = target;
      clearError();
      rebuildCells();
      frames = generate();
      timeline.setFrames(frames);
    },
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "严格升序数据列表|查找目标，例如 3,8,15,26|15",
    parse: (raw) => parseSearchInput(raw, { ordered: true }),
    apply: ({ values, target: nextTarget }) => {
      data = values;
      target = nextTarget;
      input.value = String(target);
      clearError();
      rebuildCells();
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, errorEl, searchBtn, randomBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
