import { Timeline, button, completedOps } from "../lib/timeline.js";
import { createExampleControls, createInputError, parseOperationSequence } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "tail:12,tail:24,tail:36,head:8,tail:48,delete:24,search:36";

export default function createLinkedList(ctx) {
  ctx.stage.innerHTML = `
    <div class="ll-stage" id="ll-stage"></div>
    <div class="aux-bar">
      <span class="aux-label">HEAD</span><span class="aux-chip" id="ll-head">—</span>
      <span class="aux-label">LENGTH</span><span class="aux-chip" id="ll-len">0</span>
      <span class="aux-label">LAST</span><span id="ll-last" style="font-family:var(--font-mono);font-size:9px;color:var(--ink-mute)">—</span>
    </div>
  `;
  const stageEl = ctx.stage.querySelector("#ll-stage");
  const headEl = ctx.stage.querySelector("#ll-head");
  const lenEl = ctx.stage.querySelector("#ll-len");
  const lastEl = ctx.stage.querySelector("#ll-last");

  const demoOps = [
    { type: "tail", value: 12 },
    { type: "tail", value: 24 },
    { type: "tail", value: 36 },
    { type: "head", value: 8 },
    { type: "tail", value: 48 },
    { type: "delete", value: 24 },
    { type: "search", value: 36 },
  ];
  let ops = demoOps.map((op) => ({ ...op }));
  let opStarts = [];

  const generate = () => {
    const frames = [];
    opStarts = [];
    let list = [];
    const push = (highlight, status, code, last) => {
      frames.push({
        list: [...list],
        highlight,
        status,
        code,
        last,
        metrics: [
          { label: "LENGTH", value: list.length },
          { label: "HEAD", value: list.length ? list[0] : "NULL" },
        ],
      });
    };
    push({}, "初始化：头指针 L 指向头结点，头结点的 next 为 NULL，当前没有数据结点。", 0, "初始化空链表");
    ops.forEach((op, opIndex) => {
      opStarts.push(frames.length);
      if (op.type === "head") {
        list.unshift(op.value);
        push({ active: 0, inserted: true }, `头插法：新结点 ${op.value} 成为首元结点，next 指向原首元。`, 6, `头插 ${op.value}`);
      } else if (op.type === "tail") {
        list.push(op.value);
        push({ active: list.length - 1, inserted: true }, `尾插法：新结点 ${op.value} 接到链表末尾，尾指针后移。`, 10, `尾插 ${op.value}`);
      } else if (op.type === "delete") {
        const idx = list.indexOf(op.value);
        if (idx < 0) {
          push({}, `未找到值为 ${op.value} 的结点，删除失败。`, 15, `删除 ${op.value}（失败）`);
        } else {
          const predIdx = idx - 1; // 前驱结点，负责让 next 越过被删结点
          list.splice(idx, 1);
          push(
            { active: Math.max(0, Math.min(predIdx, list.length - 1)) },
            idx === 0
              ? `删除首元 ${op.value}：让头结点 L 的 next 越过它，直接指向后继。`
              : `删除值为 ${op.value} 的结点：让前驱的 next 越过它，直接指向其后继。`,
            19,
            `删除 ${op.value}`
          );
        }
      } else if (op.type === "search") {
        let found = -1;
        for (let i = 0; i < list.length; i++) {
          const visited = Array.from({ length: list.length }, (_, k) => k <= i);
          if (list[i] === op.value) {
            found = i;
            push({ visited, found: i }, `比较 data = ${list[i]}，命中关键字 ${op.value}，查找成功。`, 25, `查找 ${op.value}（命中）`);
            break;
          }
          push({ visited, active: i }, `访问结点 ${list[i]}，不匹配，沿 next 继续。`, 26, `查找 ${op.value}（遍历）`);
        }
        if (found < 0) push({}, `到达 NULL 仍未找到 ${op.value}，查找失败。`, 27, `查找 ${op.value}（失败）`);
      }
    });
    return frames;
  };

  let frames = generate();
  const render = (frame) => {
    if (!frame.list.length) {
      stageEl.innerHTML = `<div style="text-align:center;color:var(--ink-faint);font-family:var(--font-mono);font-size:10px;letter-spacing:.1em">L → [头结点] → NULL<br><span style="font-family:var(--font-body);letter-spacing:0;margin-top:8px;display:block">空链表</span></div>`;
    } else {
      let html = `<div class="ll-track"><div class="ll-node ll-head-node"><span class="ll-head">HEAD / L</span><span class="val">头</span><span class="next">→</span></div><span class="ll-arrow"></span>`;
      frame.list.forEach((v, i) => {
        const cls = ["ll-node"];
        if (frame.highlight?.visited?.[i]) cls.push("visited");
        if (frame.highlight?.found === i) cls.push("found");
        if (frame.highlight?.active === i) cls.push("visited");
        if (frame.highlight?.inserted && frame.highlight?.active === i) cls.push("inserted");
        html += `<div class="${cls.join(" ")}"><span class="val">${v}</span><span class="next">→</span></div>`;
        html += `<span class="ll-arrow"></span>`;
      });
      html += `<span class="ll-null">NULL</span></div>`;
      stageEl.innerHTML = html;
    }
    headEl.textContent = frame.list.length ? frame.list[0] : "NULL";
    lenEl.textContent = frame.list.length;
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
  input.value = "56";
  input.setAttribute("aria-label", "结点数值");
  const inputError = createInputError(input, ctx.toast);

  function addOp(op) {
    const prefix = ops.slice(0, completedOps(opStarts, timeline.index));
    if (prefix.length >= 30) { ctx.toast("最多保留 30 步操作，请先恢复示例"); return; }
    ops = [...prefix, op];
    frames = generate();
    const start = opStarts[prefix.length] ?? frames.length - 1;
    timeline.setFrames(frames);
    timeline.seek(start);
    timeline.play(false);
  }

  const headBtn = button("头插", {
    iconName: "plus",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("结点数值必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "head", value: v });
    },
  });
  const tailBtn = button("尾插", {
    iconName: "plus",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("结点数值必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "tail", value: v });
    },
  });
  const delBtn = button("删除", {
    iconName: "trash",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("结点数值必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "delete", value: v });
    },
  });
  const searchBtn = button("查找", {
    iconName: "search",
    onClick: () => {
      if (input.value.trim() === "") { inputError.fail("请输入一个数字"); return; }
      const v = Number(input.value);
      if (!Number.isSafeInteger(v)) { inputError.fail("结点数值必须是有限整数"); return; }
      inputError.clear();
      addOp({ type: "search", value: v });
    },
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "操作序列，例如 tail:12,head:8,delete:12,search:8；最多 30 步",
    parse: (raw) => parseOperationSequence(raw, { head: true, tail: true, delete: true, search: true }),
    apply: (nextOps) => {
      ops = nextOps;
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [input, inputError.errorEl, headBtn, tailBtn, delBtn, searchBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
