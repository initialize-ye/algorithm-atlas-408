let uid = 0;

export function node(key, extra = {}) {
  return { id: `n${++uid}`, key, left: null, right: null, ...extra };
}

export function layoutTree(root, { xGap = 64, yGap = 84, padX = 52, padY = 46 } = {}) {
  const nodes = [];
  const edges = [];
  let counter = 0;
  let maxDepth = 0;
  const visit = (n, depth) => {
    if (!n) return;
    visit(n.left, depth + 1);
    n._x = padX + counter * xGap;
    n._y = padY + depth * yGap;
    n._depth = depth;
    counter++;
    maxDepth = Math.max(maxDepth, depth);
    if (n.left) edges.push({ from: n, to: n.left, dir: "L" });
    if (n.right) edges.push({ from: n, to: n.right, dir: "R" });
    nodes.push(n);
    visit(n.right, depth + 1);
  };
  visit(root, 0);
  return {
    nodes,
    edges,
    width: Math.max(360, padX * 2 + Math.max(0, counter - 1) * xGap),
    height: Math.max(240, padY * 2 + maxDepth * yGap),
  };
}

export function treeSVG(root, {
  classOf = () => "",
  edgeClassOf = () => "",
  edgeLabelOf = () => "",
  badgeOf = () => "",
  labelOf = () => "",
  viewBox = null,
  radius = 19,
} = {}) {
  if (!root) {
    return `<div class="stage-note" style="text-align:center;padding:60px 0">空树</div>`;
  }
  const { nodes, edges, width, height } = layoutTree(root);
  const vb = viewBox || `0 0 ${width} ${height}`;
  const edgeHTML = edges
    .map(({ from, to, dir }) => {
      const cls = ["tree-edge", edgeClassOf(from, to, dir)].filter(Boolean).join(" ");
      const mx = (from._x + to._x) / 2;
      const my = (from._y + to._y) / 2;
      const el = edgeLabelOf(from, to, dir);
      const c1y = from._y + (to._y - from._y) * 0.42;
      const c2y = from._y + (to._y - from._y) * 0.72;
      return `<path class="${cls}" d="M ${from._x} ${from._y} C ${from._x} ${c1y}, ${to._x} ${c2y}, ${to._x} ${to._y}" />${
        el ? `<text class="edge-label" x="${mx + (dir === "L" ? -8 : 8)}" y="${my - 5}">${el}</text>` : ""
      }`;
    })
    .join("");
  const nodeHTML = nodes
    .map((n) => {
      const cls = ["tree-node", classOf(n)].filter(Boolean).join(" ");
      const badge = badgeOf(n);
      const label = labelOf(n);
      return `<g class="${cls}" data-key="${n.key}" data-x="${n._x}" data-y="${n._y}" transform="translate(${n._x} ${n._y})">
        <circle class="node-halo" r="${radius + 3}"></circle>
        <circle r="${radius}"></circle>
        <text class="node-key">${n.key}</text>
        ${badge ? `<text class="node-badge" x="${radius + 4}" y="${-radius - 3}">${badge}</text>` : ""}
        ${label ? `<text class="node-label" x="0" y="${radius + 14}" text-anchor="middle">${label}</text>` : ""}
      </g>`;
    })
    .join("");
  return `<div class="tree-wrap"><svg class="tree-svg" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="二叉树结构可视化">${edgeHTML}${nodeHTML}</svg></div>`;
}

export function cloneTree(root) {
  if (!root) return null;
  const n = node(root.key, { ...root, left: null, right: null });
  n.left = cloneTree(root.left);
  n.right = cloneTree(root.right);
  return n;
}
