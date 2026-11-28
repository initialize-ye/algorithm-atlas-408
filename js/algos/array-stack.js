import { Timeline, button, completedOps } from "../lib/timeline.js";
import { createExampleControls, createInputError, parseOperationSequence } from "../lib/exampleInput.js";

const CAP = 8;
const DEFAULT_EXAMPLE = "push:12,push:27,push:8,pop,push:45,pop,push:63";

export default function createStack(ctx) {
  const stage = ctx.stage;
  stage.innerHTML = `
    <div class="linear-stage">
      <div class="stack-rig" id="stack-rig"></div>
      <div class="stack-side">
        <div class="big-counter"><span id="stack-size">0</span><small>SIZE / 栈内元素</small></div>
        <div class="pointer-note">TOP 指针 <b id="stack-top">-1</b></div>
        <div class="pointer-note" style="margin-top:8px">STACK 容量 <b>${CAP}</b></div>
        <div class="aux-bar" style="margin-top:24px;display:block">
          <div class="aux-label" style="margin-bottom:7px">最近操作</div>
          <div id="stack-last" style="font-family:var(--font-mono);font-size:10px;color:var(--ink-soft);min-height:20px">—</div>
        </div>
      </div>
    </div>
  `;
  const rig = stage.querySelector("#stack-rig");
  const sizeEl = stage.querySelector("#stack-size");
  const topEl = stage.querySelector("#stack-top");
  const lastEl = stage.querySelector("#stack-last");

  const demoOps = [
    { type: "push", value: 12 },
    { type: "push", value: 27 },
    { type: "push", value: 8 },
    { type: "pop" },
    { type: "push", value: 45 },
    { type: "pop" },
    { type: "push", value: 63 },
  ];
  let ops = demoOps.map((op) => ({ ...op }));
  let opStarts = [];

  const generate = () => {
    const frames = [];
    opStarts = [];
    const items = [];
    frames.push({
      items: [],
      top: -1,
      last: "空栈。栈顶指针 top = -1。",
      status: "空栈。top = -1，此时执行出栈会下溢。",
      code: 0,
      metrics: [
        { label: "SIZE", value: 0 },
        { label: "TOP", value: -1 },
      ],
    });
    ops.forEach((op) => {
      opStarts.push(frames.length);
      if (op.type === "push") {
        if (items.length >= CAP) {
          frames.push({
            items: [...items],
            top: items.length - 1,
            last: "栈满，入栈失败。",
            status: `栈满（top = ${CAP - 1}），Push(${op.value}) 失败。`,
            code: 6,
            metrics: [
              { label: "SIZE", value: items.length },
              { label: "TOP", value: items.length - 1 },
            ],
          });
          return;
        }
        items.push(op.value);
        frames.push({
          items: [...items],
          top: items.length - 1,
          last: `PUSH ${op.value}`,
          status: `入栈 ${op.value}：先 ++top，再写入 data[${items.length - 1}]。`,
          code: 7,
          metrics: [
            { label: "SIZE", value: items.length },
            { label: "TOP", value: items.length - 1 },
          ],
        });
      } else {
        if (!items.length) {
          frames.push({
            items: [],
            top: -1,
            last: "栈空，出栈失败。",
            status: "栈空（top = -1），Pop 失败，发生下溢。",
            code: 12,
            metrics: [
              { label: "SIZE", value: 0 },
              { label: "TOP", value: -1 },
            ],
          });
          return;
        }
        const value = items[items.length - 1];
        items.pop();
        frames.push({
          items: [...items],
          top: items.length - 1,
          last: `POP → ${value}`,
          status: `出栈：先取出栈顶 ${value}，再 --top，top 变为 ${items.length - 1}。`,
          code: 13,
          metrics: [
            { label: "SIZE", value: items.length },
            { label: "TOP", value: items.length - 1 },
          ],
        });
      }
    });
    return frames;
  };

  const cells = [];
  for (let i = 0; i < CAP; i++) {
    const cell = document.createElement("div");
    cell.className = "stack-cell";
    cell.innerHTML = `<span class="cell-val">·</span><span class="cell-i">[${i}]</span>`;
    rig.appendChild(cell);
    cells.push(cell);
  }

  let frames = generate();
  let lastItems = [];
  const render = (frame) => {
    const changed = frame.items.length !== lastItems.length;
    for (let i = 0; i < CAP; i++) {
      const cell = cells[i];
      const filled = i < frame.items.length;
      const isTop = filled && i === frame.top;
      cell.classList.toggle("filled", filled);
      cell.classList.toggle("top", isTop);
      cell.classList.remove("just");
      if (changed && isTop) cell.classList.add("just");
      cell.querySelector(".cell-val").textContent = filled ? frame.items[i] : "·";
    }
    lastItems = [...frame.items];
    sizeEl.textContent = frame.items.length;
    topEl.textContent = frame.top;
    lastEl.textContent = frame.last;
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
  input.id = "stack-input";
  input.placeholder="数值";
  input.value = "34";
  input.setAttribute("aria-label", "入栈数值");
  const inputError = createInputError(input, ctx.toast);

  function performOp(op) {
    const prefix = ops.slice(0, completedOps(opStarts, timeline.index));
    if (prefix.length >= 30) { ctx.toast("最多保留 30 步操作，请先恢复示例"); return; }
    ops = [...prefix, op];
    frames = generate();
    const start = opStarts[prefix.length] ?? frames.length - 1;
    timeline.setFrames(frames);
    timeline.seek(start);
    timeline.play(false);
  }

  const pushBtn = button("入栈", {
    iconName: "plus",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("入栈数值必须是有限整数"); return; }
      inputError.clear();
      performOp({ type: "push", value: v });
    },
  });
  const popBtn = button("出栈", {
    iconName: "minus",
    onClick: () => performOp({ type: "pop" }),
  });
  const clearBtn = button("清空", {
    iconName: "trash",
    onClick: () => {
      ops = [];
      frames = generate();
      timeline.setFrames(frames);
      timeline.seek(frames.length - 1);
      ctx.toast("已清空栈与操作历史");
    },
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "操作序列，例如 push:12,push:8,pop,push:45；最多 30 步",
    parse: (raw) => parseOperationSequence(raw, { push: true, pop: false }),
    apply: (nextOps) => {
      ops = nextOps;
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, pushBtn, popBtn, clearBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();

  return { destroy: () => timeline.destroy() };
}
