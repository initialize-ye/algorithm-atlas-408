export function animateBoxes(host, selector, previous = new Map()) {
  const items = [...host.querySelectorAll(selector)];
  const next = new Map();
  const reduceMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  items.forEach((el) => {
    const key = el.dataset.key;
    if (!key) return;
    const r = el.getBoundingClientRect();
    next.set(key, { x: r.left, y: r.top });
    const prev = previous.get(key);
    if (!prev) {
      el.classList.add("just");
      return;
    }
    const dx = prev.x - r.left;
    const dy = prev.y - r.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 || reduceMotion) return;
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.transition = "transform .5s cubic-bezier(.22, 1, .36, 1)";
        el.style.transform = "translate(0, 0)";
      });
    });
  });
  return next;
}
