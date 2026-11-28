function n(id, label, x, y) { return { id, label, x, y }; }
function e(u, v, w = null, directed = false) { return { id: `${u}-${v}`, u, v, w, directed }; }

export const graphs = {
  unweighted: {
    nodes: [
      n("A", "A", 105, 100), n("B", "B", 250, 62), n("C", "C", 405, 96), n("D", "D", 570, 68),
      n("E", "E", 155, 290), n("F", "F", 330, 260), n("G", "G", 505, 282), n("H", "H", 650, 210),
    ],
    edges: [
      e("A", "B"), e("A", "E"), e("B", "C"), e("B", "F"), e("C", "D"),
      e("C", "F"), e("D", "G"), e("D", "H"), e("E", "F"), e("F", "G"), e("G", "H"),
    ],
  },
  weighted: {
    nodes: [
      n("A", "A", 90, 120), n("B", "B", 245, 62), n("C", "C", 405, 92), n("D", "D", 580, 70),
      n("E", "E", 155, 315), n("F", "F", 355, 285), n("G", "G", 560, 290),
    ],
    edges: [
      e("A", "B", 4), e("A", "E", 2), e("B", "C", 5), e("B", "E", 3), e("B", "F", 6),
      e("C", "D", 3), e("C", "F", 4), e("D", "G", 2), e("E", "F", 1), e("F", "G", 7),
    ],
  },
  dijkstra: {
    nodes: [
      n("A", "A", 95, 220), n("B", "B", 250, 90), n("C", "C", 250, 345),
      n("D", "D", 465, 95), n("E", "E", 465, 340), n("F", "F", 635, 220),
    ],
    edges: [
      { id: "A-B", u: "A", v: "B", w: 4, directed: true },
      { id: "A-C", u: "A", v: "C", w: 2, directed: true },
      { id: "B-C", u: "B", v: "C", w: 3, directed: true },
      { id: "B-D", u: "B", v: "D", w: 2, directed: true },
      { id: "C-D", u: "C", v: "D", w: 4, directed: true },
      { id: "C-E", u: "C", v: "E", w: 3, directed: true },
      { id: "D-E", u: "D", v: "E", w: 1, directed: true },
      { id: "D-F", u: "D", v: "F", w: 6, directed: true },
      { id: "E-F", u: "E", v: "F", w: 2, directed: true },
    ],
  },
  topo: {
    nodes: [
      n("v1", "v1", 100, 80), n("v2", "v2", 300, 68), n("v3", "v3", 300, 250),
      n("v4", "v4", 510, 145), n("v5", "v5", 660, 85), n("v6", "v6", 665, 300),
    ],
    edges: [
      { id: "v1-v2", u: "v1", v: "v2", directed: true },
      { id: "v1-v3", u: "v1", v: "v3", directed: true },
      { id: "v2-v4", u: "v2", v: "v4", directed: true },
      { id: "v3-v4", u: "v3", v: "v4", directed: true },
      { id: "v4-v5", u: "v4", v: "v5", directed: true },
      { id: "v4-v6", u: "v4", v: "v6", directed: true },
      { id: "v5-v6", u: "v5", v: "v6", directed: true },
    ],
  },
  aoe: {
    nodes: [
      n("v1", "v1", 90, 215), n("v2", "v2", 270, 90), n("v3", "v3", 270, 340),
      n("v4", "v4", 475, 105), n("v5", "v5", 475, 325), n("v6", "v6", 660, 215),
    ],
    edges: [
      { id: "a1", u: "v1", v: "v2", w: 3, directed: true, label: "a1" },
      { id: "a2", u: "v1", v: "v3", w: 2, directed: true, label: "a2" },
      { id: "a3", u: "v2", v: "v4", w: 2, directed: true, label: "a3" },
      { id: "a4", u: "v2", v: "v5", w: 3, directed: true, label: "a4" },
      { id: "a5", u: "v3", v: "v4", w: 4, directed: true, label: "a5" },
      { id: "a6", u: "v3", v: "v6", w: 3, directed: true, label: "a6" },
      { id: "a7", u: "v4", v: "v6", w: 2, directed: true, label: "a7" },
      { id: "a8", u: "v5", v: "v6", w: 1, directed: true, label: "a8" },
    ],
  },
  floyd: {
    nodes: [
      n("A", "A", 135, 95), n("B", "B", 550, 95), n("C", "C", 135, 320), n("D", "D", 550, 320),
    ],
    edges: [
      { id: "A-B", u: "A", v: "B", w: 3, directed: true },
      { id: "A-C", u: "A", v: "C", w: 8, directed: true },
      { id: "B-C", u: "B", v: "C", w: 2, directed: true },
      { id: "B-D", u: "B", v: "D", w: 5, directed: true },
      { id: "C-D", u: "C", v: "D", w: 1, directed: true },
      { id: "D-A", u: "D", v: "A", w: 4, directed: true },
    ],
  },
};

export function graphIndex(g) {
  const map = new Map(g.nodes.map((x) => [x.id, x]));
  return { map, edges: g.edges.map((x) => ({ ...x, uNode: map.get(x.u), vNode: map.get(x.v) })) };
}

export function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}
