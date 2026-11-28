import { Timeline, button, completedOps } from "../lib/timeline.js";
import { createExampleControls, createInputError, parseOperationSequence } from "../lib/exampleInput.js";

const DEFAULT_EXAMPLE = "insert:22,insert:41,insert:53,insert:46,insert:30,insert:13,insert:1,insert:67,search:46,insert:78";

const M = 11;
const initialKeys = [22, 41, 53, 46, 30, 13, 1, 67];

// 容量与重复关键字都必须以当前时间线帧为准，不能用完整操作序列的最终状态。
export function canInsertHashKey(frame, key, capacity = M) {
  return !frame || frame.mode !== "linear" || frame.count < capacity || frame.table.includes(key);
}

/** 单值关键字与批量输入使用同一严格整数规则，且不静默截断小数。 */
export function parseHashKey(raw) {
  const text = String(raw).trim();
  if (!text) return { key: null, error: "请输入一个数字" };
  const value = Number(text);
  if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
    return { key: null, error: "关键字必须为有限整数（不支持小数）" };
  }
  if (value < 0) return { key: null, error: "关键字必须为非负整数" };
  return { key: value, error: null };
}

export default function createHash(ctx) {
  ctx.stage.innerHTML = `
    <div class="hash-stage">
      <div class="search-target" style="justify-content:center;margin-bottom:8px">
        HASH <b>h(k) = k mod 11</b>
        <span id="hash-mode-label" style="margin-left:12px">线性探测 · 开放定址</span>
      </div>
      <div class="hash-table" id="hash-table"></div>
      <div class="hash-stats">
        <span>装填因子 α = <b id="hash-load">0.00</b></span>
        <span>本次探测 <b id="hash-probes">0</b> 次</span>
        <span id="hash-status-inline">—</span>
      </div>
    </div>
  `;
  const tableHost = ctx.stage.querySelector("#hash-table");
  const modeLabel = ctx.stage.querySelector("#hash-mode-label");
  const loadEl = ctx.stage.querySelector("#hash-load");
  const probesEl = ctx.stage.querySelector("#hash-probes");
  const inlineEl = ctx.stage.querySelector("#hash-status-inline");

  let mode = "linear";
  const demoOps = initialKeys.map((k) => ({ type: "insert", value: k }));
  demoOps.push({ type: "search", value: 46 });
  demoOps.push({ type: "insert", value: 78 });
  let ops = demoOps.map((op) => ({ ...op }));
  let frames = [];
  let opStarts = [];

  function generate() {
    frames = [];
    opStarts = [];
    let count = 0;
    const table = mode === "linear" ? Array(M).fill(null) : Array.from({ length: M }, () => []);
    let opProbes = 0;

    const push = (status, code, active = null, collision = null, found = null) => {
      frames.push({
        mode,
        table: mode === "linear" ? [...table] : table.map((b) => [...b]),
        active,
        collision,
        found,
        count,
        opProbes,
        status,
        code,
        metrics: [
          { label: "PROBES", value: opProbes },
          { label: "LOAD", value: (count / M).toFixed(2) },
        ],
      });
    };

    push("空表。散列函数 h(k) = k mod 11，冲突处理方式：" + (mode === "linear" ? "线性探测。" : "拉链法。"), 1);
    ops.forEach((op) => {
      opStarts.push(frames.length);
      opProbes = 0;
      const key = op.value;
      if (op.type === "insert") {
        if (mode === "linear") {
          let idx = ((key % M) + M) % M;
          let first = true;
          let probed = 0;
          while (table[idx] !== null && table[idx] !== key && probed < M) {
            if (first) {
              push(`插入 ${key}：h(${key}) = ${idx}，该位置已被 ${table[idx]} 占用，发生冲突。`, 8, idx, idx);
              first = false;
            } else {
              push(`线性探测到 [${idx}]，仍被 ${table[idx]} 占用，继续向后。`, 8, idx, idx);
            }
            opProbes++;
            probed++;
            idx = (idx + 1) % M;
          }
          if (probed >= M && table[idx] !== key) {
            push(`散列表已满，插入失败：探测 ${M} 次仍未找到空槽，${key} 未插入。`, 6, idx);
            return;
          }
          if (table[idx] === key) {
            push(`关键字 ${key} 已存在于 [${idx}]，不再重复插入。`, mode === "linear" ? 9 : 7, idx);
            return;
          }
          table[idx] = key;
          count++;
          push(`找到空槽 [${idx}]，把 ${key} 放入表中。`, mode === "linear" ? 13 : 10, idx);
        } else {
          const idx = ((key % M) + M) % M;
          if (table[idx].includes(key)) {
            push(`桶 ${idx} 中已有关键字 ${key}，不再重复插入。`, 7, idx);
            return;
          }
          table[idx].push(key);
          count++;
          opProbes = table[idx].length;
          push(`h(${key}) = ${idx}，把 ${key} 挂到桶 ${idx} 的链表末尾。`, 8, idx);
        }
      } else {
        if (mode === "linear") {
          let idx = ((key % M) + M) % M;
          let checked = 0;
          while (table[idx] !== null && checked < M) {
            opProbes++;
            push(`查找 ${key}：检查槽 [${idx}]，当前值 ${table[idx]}${table[idx] === key ? "，命中。" : "，不匹配。"}`, 21, idx);
            if (table[idx] === key) { push(`查找成功，${key} 位于槽 [${idx}]，共探测 ${opProbes} 次。`, 21, idx, null, idx); return; }
            idx = (idx + 1) % M;
            checked++;
          }
          if (table[idx] === null) {
            opProbes++;
            push(`查找 ${key}：检查槽 [${idx}] 为空，确定失败。`, 21, idx);
          }
          push(`查找失败：共探测 ${opProbes} 次，遇到空槽或走完整个表。`, 24, idx);
        } else {
          const idx = ((key % M) + M) % M;
          const bucket = table[idx];
          for (let i = 0; i < bucket.length; i++) {
            opProbes++;
            push(`查找 ${key}：沿桶 ${idx} 的链表检查 ${bucket[i]}。`, 17, idx);
            if (bucket[i] === key) { push(`查找成功，${key} 位于桶 ${idx} 的链表中。`, 17, idx, null, idx); return; }
          }
          push(`查找失败：桶 ${idx} 的链表中没有 ${key}。`, 20, idx);
        }
      }
    });
    return frames;
  }
  frames = generate();

  function render(frame) {
    modeLabel.textContent = frame.mode === "linear" ? "线性探测 · 开放定址" : "拉链法 · 链地址";
    let html = "";
    for (let i = 0; i < M; i++) {
      html += `<div class="hash-index">[${i}]</div>`;
      if (frame.mode === "linear") {
        const v = frame.table[i];
        html += `<div class="hash-slot ${frame.active === i ? "active" : ""} ${v !== null ? "filled" : ""}">
          ${v !== null ? `<span class="hash-key ${frame.collision === i ? "collision" : "placed"}">${v}</span><span class="hash-note">h = ${((v % M) + M) % M}</span>` : `<span class="hash-note">空</span>`}
        </div>`;
      } else {
        const b = frame.table[i];
        html += `<div class="hash-slot ${frame.active === i ? "active" : ""} ${b.length ? "filled" : ""}">
          <span class="hash-note">[${i}]</span>
          ${b.length ? '<span class="hash-arrow">→</span>' : ""}
          ${b.map((v) => `<span class="hash-key placed">${v}</span>`).join('<span class="hash-arrow">→</span>')}
          ${b.length ? '<span class="hash-note">NULL</span>' : '<span class="hash-note">∅</span>'}
        </div>`;
      }
    }
    tableHost.innerHTML = html;
    loadEl.textContent = (frame.count / M).toFixed(2);
    probesEl.textContent = frame.opProbes;
    inlineEl.textContent = frame.status;
  }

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
  input.value = "35";
  input.setAttribute("aria-label", "关键字");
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

  const insertBtn = button("插入", { iconName: "plus", onClick: () => {
    const parsed = parseHashKey(input.value);
    if (parsed.error) { inputError.fail(parsed.error); return; }
    inputError.clear();
    const key = parsed.key;
    // 线性探测表满时已无空槽；拉链法的桶没有容量上限。
    if (!canInsertHashKey(timeline.frame, key)) {
      ctx.toast("散列表已满，插入失败");
      return;
    }
    addOp({ type: "insert", value: key });
  }});
  const searchBtn = button("查找", { iconName: "search", onClick: () => {
    const parsed = parseHashKey(input.value);
    if (parsed.error) { inputError.fail(parsed.error); return; }
    inputError.clear();
    const key = parsed.key;
    addOp({ type: "search", value: key });
  }});

  const seg = document.createElement("div");
  seg.className = "seg";
  [["linear", "线性探测"], ["chain", "拉链法"]].forEach(([key, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.className = key === mode ? "active" : "";
    b.setAttribute("aria-pressed", key === mode ? "true" : "false");
    b.addEventListener("click", () => {
      mode = key;
      ctx.setCodeLines(ctx.algo.codeVariants[key]);
      seg.querySelectorAll("button").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      frames = generate();
      timeline.setFrames(frames);
    });
    seg.appendChild(b);
  });

  const exampleControls = createExampleControls({
    timeline,
    initial: DEFAULT_EXAMPLE,
    format: "操作序列，例如 insert:22,insert:41,search:22；关键字为非负整数",
    parse: (raw) => parseOperationSequence(raw, { insert: true, search: true }, { nonNegative: true }),
    apply: (nextOps) => {
      ops = nextOps;
      return generate();
    },
    toast: ctx.toast,
  });

  timeline.mount(ctx.controls, [seg, input, inputError.errorEl, insertBtn, searchBtn, ...exampleControls]);
  ctx.setTimeline(timeline);
  timeline._render();
  return { destroy: () => timeline.destroy() };
}
