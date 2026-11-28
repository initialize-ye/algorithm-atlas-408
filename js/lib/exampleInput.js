import { button } from "./timeline.js";
import { parseIntegerTokens } from "./integerInput.js";

let exampleErrorId = 0;

export function createExampleControls({
  timeline,
  initial,
  format,
  placeholder,
  parse,
  apply,
  toast = () => {},
}) {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "text-input custom-data example-input";
  input.value = initial;
  input.placeholder = placeholder || initial;
  input.title = format;
  input.setAttribute("aria-label", "自定义示例数据");
  input.dataset.exampleInput = "";
  const errorId = `example-error-${++exampleErrorId}`;
  input.setAttribute("aria-describedby", errorId);
  const errorEl = document.createElement("span");
  errorEl.className = "example-error";
  errorEl.id = errorId;
  errorEl.role = "alert";
  errorEl.hidden = true;
  const clearError = () => {
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    errorEl.hidden = true;
    errorEl.textContent = "";
  };
  input.addEventListener("input", clearError);

  const fail = (message) => {
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    errorEl.textContent = message;
    errorEl.hidden = false;
    toast(message);
    input.focus({ preventScroll: true });
  };
  const run = (raw, message) => {
    const result = parse(raw);
    if (result.error) {
      fail(result.error);
      return false;
    }
    clearError();
    const frames = apply(result.value);
    timeline.setFrames(frames);
    toast(message);
    return true;
  };

  const applyBtn = button("应用示例", {
    iconName: "plus",
    onClick: () => run(input.value, "已应用自定义示例"),
  });
  const resetBtn = button("恢复示例", {
    iconName: "reset",
    onClick: () => {
      input.value = initial;
      run(initial, "已恢复默认示例");
    },
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    run(input.value, "已应用自定义示例");
  });
  return [input, applyBtn, resetBtn, errorEl];
}

let inputErrorId = 0;

export function createInputError(input, toast = () => {}) {
  const errorId = `input-error-${++inputErrorId}`;
  input.setAttribute("aria-describedby", errorId);
  const errorEl = document.createElement("span");
  errorEl.className = "example-error";
  errorEl.id = errorId;
  errorEl.role = "alert";
  errorEl.hidden = true;
  const clear = () => {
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
    toast(message);
    input.focus({ preventScroll: true });
  };
  input.addEventListener("input", clear);
  return { errorEl, clear, fail };
}

export function parseIntegerSequence(raw, {
  min = 1,
  max = 20,
  unique = true,
  nonNegative = false,
} = {}) {
  const { values, error } = parseIntegerTokens(raw, { nonNegative });
  if (error) return { value: null, error };
  if (values.length < min || values.length > max) {
    return { value: null, error: `请输入 ${min}–${max} 个有限整数` };
  }
  if (unique && new Set(values).size !== values.length) {
    return { value: null, error: "关键字不能重复" };
  }
  return { value: values, error: null };
}

export function parseWeightedSymbols(raw, { min = 2, max = 8 } = {}) {
  const parts = String(raw).split(/[,，]/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < min || parts.length > max) {
    return { value: null, error: `请输入 ${min}–${max} 个“字符:正整数”项` };
  }
  const symbols = new Set();
  const items = parts.map((part) => {
    const match = /^([A-Za-z0-9]):([0-9]+)$/.exec(part);
    if (!match) return null;
    const weight = Number(match[2]);
    if (!Number.isSafeInteger(weight) || weight <= 0 || symbols.has(match[1])) return null;
    symbols.add(match[1]);
    return [match[1], weight];
  });
  if (items.some((item) => !item)) {
    return { value: null, error: "格式应为 A:5,B:7；字符唯一，权值为正整数" };
  }
  return { value: items, error: null };
}

export function parseGraphSpec(raw, { directed = false, weighted = false, connected = false } = {}) {
  const source = String(raw);
  const maxEdges = directed ? 56 : 28;
  if (source.length > 12000) return { value: null, error: `输入过长，请减少到 8 个顶点、${maxEdges} 条边以内` };
  const sections = source.split("|").map((x) => x.trim());
  if (sections.length !== 2) {
    return { value: null, error: "格式应为 顶点列表|边列表，例如 A,B,C|A-B:2,B-C:3" };
  }
  const ids = sections[0].split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
  if (ids.length < 2 || ids.length > 8 || ids.some((id) => !/^[A-Za-z0-9]{1,8}$/.test(id))) {
    return { value: null, error: "请输入 2–8 个字母或数字顶点名" };
  }
  if (new Set(ids).size !== ids.length) {
    return { value: null, error: "顶点名不能重复" };
  }
  const known = new Set(ids);
  const maxWeight = Math.floor(Number.MAX_SAFE_INTEGER / ids.length);
  const edgeParts = sections[1].split(/[,，]/).map((x) => x.trim()).filter(Boolean);
  if (!edgeParts.length || edgeParts.length > maxEdges) {
    return { value: null, error: `请输入 1–${maxEdges} 条边` };
  }
  const seen = new Set();
  const edges = edgeParts.map((part) => {
    const match = directed
      ? /^([A-Za-z0-9]{1,8})>([A-Za-z0-9]{1,8})(?::([0-9]+))?$/.exec(part)
      : /^([A-Za-z0-9]{1,8})-([A-Za-z0-9]{1,8})(?::([0-9]+))?$/.exec(part);
    if (!match || !known.has(match[1]) || !known.has(match[2]) || match[1] === match[2]) {
      return { error: `无效边“${part}”：端点必须存在且不能相同` };
    }
    const u = match[1];
    const v = match[2];
    const key = directed ? `${u}>${v}` : [u, v].sort().join("-");
    if (seen.has(key)) return { error: `边“${part}”重复` };
    seen.add(key);
    if (weighted && match[3] === undefined) return { error: `边“${part}”缺少权值` };
    const w = match[3] === undefined ? null : Number(match[3]);
    if (weighted && (!Number.isSafeInteger(w) || w <= 0 || w > maxWeight)) {
      return { error: `边权必须为正整数，且不能超过 ${maxWeight}` };
    }
    return { edge: { id: key, u, v, w, directed } };
  });
  const bad = edges.find((item) => item.error);
  if (bad) return { value: null, error: bad.error };
  if (connected) {
    const adjacency = new Map(ids.map((id) => [id, []]));
    edges.forEach(({ edge }) => {
      adjacency.get(edge.u).push(edge.v);
      adjacency.get(edge.v).push(edge.u);
    });
    const reached = new Set([ids[0]]);
    const queue = [ids[0]];
    while (queue.length) {
      for (const next of adjacency.get(queue.shift())) {
        if (reached.has(next)) continue;
        reached.add(next);
        queue.push(next);
      }
    }
    if (reached.size !== ids.length) return { value: null, error: "最小生成树算法需要连通无向图" };
  }
  const nodes = ids.map((id, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / ids.length;
    return { id, label: id, x: 380 + Math.cos(angle) * 250, y: 215 + Math.sin(angle) * 150 };
  });
  return { value: { nodes, edges: edges.map((item) => item.edge) }, error: null };
}

export function parseMatrixSpec(raw, { min = 2, max = 6, nonNegative = true } = {}) {
  const rows = String(raw).split(/[;\n]+/).map((row) => row.trim()).filter(Boolean);
  if (rows.length < min || rows.length > max) {
    return { value: null, error: `请输入 ${min}–${max} 行矩阵，用分号分隔` };
  }
  const matrix = rows.map((row) => row.split(/[,，\s]+/).map((cell) => cell.trim()).filter(Boolean));
  if (matrix.some((row) => row.length !== rows.length)) {
    return { value: null, error: "矩阵必须是方阵" };
  }
  let values;
  const maxWeight = Math.floor(Number.MAX_SAFE_INTEGER / (2 * Math.max(1, rows.length - 1)));
  try {
    values = matrix.map((row) => row.map((cell) => {
      if (/^(∞|inf)$/i.test(cell)) return Infinity;
      if (!/^[+-]?\d+$/.test(cell)) throw new Error("invalid matrix cell");
      const value = Number(cell);
      if (!Number.isSafeInteger(value) || (nonNegative && value < 0) || value > maxWeight) {
        throw new Error("invalid matrix cell");
      }
      return value;
    }));
  } catch {
    return { value: null, error: `矩阵元素必须为非负整数或 ∞，且不能超过 ${maxWeight}` };
  }
  for (let i = 0; i < values.length; i++) {
    if (values[i][i] !== 0) return { value: null, error: "矩阵对角线必须为 0" };
  }
  const ids = values.map((_, i) => String.fromCharCode(65 + i));
  const nodes = ids.map((id, index) => {
    const cols = Math.ceil(Math.sqrt(ids.length));
    const rowsCount = Math.ceil(ids.length / cols);
    return {
      id,
      label: id,
      x: 140 + (index % cols) * 480 / Math.max(1, cols - 1),
      y: 95 + Math.floor(index / cols) * 330 / Math.max(1, rowsCount - 1),
    };
  });
  const edges = [];
  for (let i = 0; i < values.length; i++) {
    for (let j = 0; j < values.length; j++) {
      if (i === j || values[i][j] === Infinity) continue;
      edges.push({ id: `${ids[i]}-${ids[j]}`, u: ids[i], v: ids[j], w: values[i][j], directed: true });
    }
  }
  return { value: { graph: { nodes, edges }, matrix: values }, error: null };
}

export function parseLevelTree(raw, { max = 15 } = {}) {
  const source = String(raw);
  if (source.length > 4000) return { value: null, error: `输入过长，请减少到 ${max} 个结点以内` };
  const tokens = source.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
  if (!tokens.length || tokens.length > max * 2 + 1) {
    return { value: null, error: `请输入最多 ${max} 个结点的层序序列，空孩子用 # 表示` };
  }
  const values = tokens.map((token) => {
    if (token === "#") return null;
    if (!/^[+-]?\d+$/.test(token)) return NaN;
    const value = Number(token);
    if (!Number.isSafeInteger(value)) return NaN;
    return value;
  });
  if (values.some((v) => v !== null && !Number.isSafeInteger(v))) {
    return { value: null, error: "结点必须是有限整数，空孩子用 # 表示" };
  }
  if (values[0] === null || values[0] === undefined) {
    return { value: null, error: "根结点不能为空" };
  }
  const real = values.filter((v) => v !== null);
  if (new Set(real).size !== real.length) return { value: null, error: "结点关键字不能重复" };
  if (real.length > max) return { value: null, error: `一棵树最多 ${max} 个结点` };
  const queue = [0];
  let cursor = 1;
  while (queue.length) {
    const parent = queue.shift();
    if (values[parent] === null) continue;
    for (const side of ["left", "right"]) {
      if (cursor >= values.length) continue;
      if (values[cursor] !== null) queue.push(cursor);
      cursor++;
    }
  }
  if (cursor < values.length) return { value: null, error: "空结点之后不能继续挂载孩子" };
  return { value: values, error: null };
}

export function parseOperationSequence(raw, allowed, { max = 30, nonNegative = false } = {}) {
  const source = String(raw);
  if (source.length > 12000) return { value: null, error: `输入过长，请减少到 ${max} 个操作以内` };
  const tokens = source.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
  if (!tokens.length || tokens.length > max) {
    return { value: null, error: `请输入 1–${max} 个操作` };
  }
  const ops = [];
  for (const token of tokens) {
    const [type, rawValue, ...extra] = token.split(":").map((x) => x.trim());
    if (!Object.hasOwn(allowed, type) || extra.length) {
      return { value: null, error: `不支持操作“${token}”` };
    }
    if (!allowed[type]) {
      if (rawValue !== undefined) return { value: null, error: `操作 ${type} 不需要数值` };
      ops.push({ type });
      continue;
    }
    const value = Number(rawValue);
    if (!rawValue || !Number.isSafeInteger(value) || (nonNegative && value < 0)) {
      return { value: null, error: `操作 ${type} 需要${nonNegative ? "非负" : ""}有限整数，格式如 ${type}:12` };
    }
    ops.push({ type, value });
  }
  return { value: ops, error: null };
}

export function parseSearchInput(raw, { ordered = false, min = 1, max = 24 } = {}) {
  const parts = String(raw).split("|").map((x) => x.trim());
  if (parts.length !== 2) return { value: null, error: "格式应为 数据列表|查找目标，例如 3,8,1,9|8" };
  const parsed = parseIntegerSequence(parts[0], { min, max, unique: ordered });
  if (parsed.error) return parsed;
  const target = Number(parts[1]);
  if (!parts[1] || !Number.isSafeInteger(target)) {
    return { value: null, error: "查找目标必须是有限整数" };
  }
  if (ordered && parsed.value.some((v, i) => i > 0 && v <= parsed.value[i - 1])) {
    return { value: null, error: "折半查找的数据必须严格升序且不重复" };
  }
  return { value: { values: parsed.value, target }, error: null };
}

export function parseBlockInput(raw) {
  const parts = String(raw).split("|").map((x) => x.trim());
  if (parts.length !== 2) {
    return { value: null, error: "格式应为 块1;块2;块3|目标，例如 12,18,24;33,37,42;52,58,63|37" };
  }
  const groups = parts[0].split(";").map((x) => x.trim()).filter(Boolean);
  if (groups.length < 2 || groups.length > 6) {
    return { value: null, error: "请输入 2–6 个块，用分号分隔" };
  }
  const blocks = groups.map((group) => {
    const parsed = parseIntegerSequence(group, { min: 1, max: 8, unique: true });
    if (parsed.error) return { error: parsed.error };
    return { value: parsed.value };
  });
  const bad = blocks.find((block) => block.error);
  if (bad) return { value: null, error: bad.error };
  const values = blocks.map((block) => block.value);
  const flat = values.flat();
  if (new Set(flat).size !== flat.length) return { value: null, error: "各块关键字不能重复" };
  for (let i = 1; i < values.length; i++) {
    if (Math.max(...values[i - 1]) >= Math.min(...values[i])) {
      return { value: null, error: "前一块的最大关键字必须小于后一块的最小关键字" };
    }
  }
  const target = Number(parts[1]);
  if (!parts[1] || !Number.isSafeInteger(target)) {
    return { value: null, error: "查找目标必须是有限整数" };
  }
  return { value: { blocks: values, target }, error: null };
}

export function parseKMPInput(raw) {
  const parts = String(raw).split("|").map((x) => x.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { value: null, error: "格式应为 主串|模式串，例如 ABABABC|ABABC" };
  }
  const [text, pattern] = parts;
  if (!/^[A-Za-z0-9]+$/.test(text) || !/^[A-Za-z0-9]+$/.test(pattern)) {
    return { value: null, error: "主串和模式串只能包含字母或数字" };
  }
  if (text.length > 24 || pattern.length > 8) {
    return { value: null, error: "主串最多 24 个字符，模式串最多 8 个字符" };
  }
  return { value: { text, pattern }, error: null };
}
