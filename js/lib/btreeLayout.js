export function layoutBTree(root) {
  if (!root) return { nodes: [], edges: [], width: 380, height: 240 };
  const nodes = [];
  const edges = [];
  let cursor = 0;
  let maxDepth = 0;
  const walk = (n, depth) => {
    n._w = n.keys.length * 34 + 16;
    n._h = 30;
    maxDepth = Math.max(maxDepth, depth);
    if (n.children.length === 0) {
      n._x = cursor + n._w / 2;
      cursor += n._w + 24;
      n._y = depth * 86 + 34;
    } else {
      n.children.forEach((c) => walk(c, depth + 1));
      const xs = n.children.map((c) => c._x);
      n._x = (Math.min(...xs) + Math.max(...xs)) / 2;
      n._y = depth * 86 + 34;
      n.children.forEach((c) => edges.push({ from: n, to: c }));
    }
    nodes.push(n);
  };
  walk(root, 0);
  return { nodes, edges, width: Math.max(380, cursor + 30), height: 34 + maxDepth * 86 + 55 };
}

export function layoutBPlus(root) {
  if (!root) return { nodes: [], edges: [], links: [], width: 420, height: 240 };
  const nodes = [];
  const edges = [];
  const leaves = [];
  let cursor = 0;
  let maxDepth = 0;
  const walk = (n, depth) => {
    n._w = n.keys.length * 32 + 12;
    n._h = 32;
    maxDepth = Math.max(maxDepth, depth);
    if (n.leaf) {
      n._x = cursor + n._w / 2;
      cursor += n._w + 30;
      n._y = depth * 84 + 30;
      leaves.push(n);
    } else {
      n.children.forEach((c) => walk(c, depth + 1));
      n._x = (n.children[0]._x + n.children[n.children.length - 1]._x) / 2;
      n._y = depth * 84 + 30;
      n.children.forEach((c) => edges.push({ from: n, to: c }));
    }
    nodes.push(n);
  };
  walk(root, 0);
  const links = [];
  leaves.forEach((leaf) => {
    const nextId = leaf.next?.id ?? leaf.nextId;
    if (!nextId) return;
    const next = leaves.find((x) => x.id === nextId);
    if (next) links.push({ from: leaf, to: next });
  });
  return { nodes, edges, links, width: Math.max(420, cursor + 30), height: 45 + maxDepth * 84 + 55 };
}
