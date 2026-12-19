import { flushSync } from "react-dom";
import { useLayoutEffect, useRef } from "react";

// Measure the visible clusters before changing focus. A second measurement
// after layout includes any camera movement and the user's current zoom.
export function useBranchMotion(focus?: string) {
  const tree = useRef<HTMLDivElement>(null);
  const pending = useRef<Map<HTMLElement, DOMRect> | null>(null);
  const animations = useRef<Animation[]>([]);

  function stop() {
    animations.current.forEach((a) => a.cancel());
    animations.current = [];
  }

  function change(commit: () => void) {
    const current = tree.current?.querySelector<HTMLElement>(".selectedField");
    if (!current || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      capture();
      commit();
      return;
    }
    // Withdraw the open lane before its detail DOM is removed. Repeated
    // clicks replace the pending destination instead of queuing animations.
    const start = getComputedStyle(current);
    const frame = { transform: start.transform, opacity: start.opacity };
    stop();
    const exit = current.animate(
      [frame, { transform: "scale(.38)", opacity: 0.08 }],
      {
        duration: 180,
        easing: "cubic-bezier(.4,.02,.72,.84)",
        fill: "forwards",
      },
    );
    animations.current.push(exit);
    exit.onfinish = () => {
      if (!animations.current.includes(exit)) return;
      capture();
      flushSync(commit);
    };
  }
  function capture() {
    const root = tree.current;
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stop();
      pending.current = null;
      return;
    }
    const groups = root.querySelectorAll<HTMLElement>(".fieldBranch");
    pending.current = new Map(
      Array.from(groups, (el) => [el, el.getBoundingClientRect()]),
    );
    stop();
  }

  useLayoutEffect(() => {
    const before = pending.current;
    pending.current = null;
    if (!before || !tree.current) return;
    const zoom =
      tree.current.getBoundingClientRect().width / tree.current.offsetWidth;
    if (!zoom) return;
    const moves = Array.from(before, ([el, from]) => ({
      el,
      from,
      to: el.getBoundingClientRect(),
    }));
    for (const { el, from, to } of moves) {
      if (!el.isConnected || !to.width) continue;
      const x = (from.left - to.left + (from.width - to.width) / 2) / zoom;
      const y = (from.top - to.top) / zoom;
      // Never enlarge the text of a collapsing lane to the full former width.
      const scale = Math.min(1.18, from.width / to.width);
      const changed = Math.abs(to.width - from.width) > 2;
      if (!changed && Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      const motion = el.animate(
        [
          {
            transform: `translate3d(${x}px,${y}px,0) scale(${scale})`,
            opacity: changed ? 0.48 : 1,
          },
          { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
        ],
        { duration: 410, easing: "cubic-bezier(.3,.16,.22,1)" },
      );
      animations.current.push(motion);
    }
  }, [focus]);
  useLayoutEffect(() => stop, []);
  return { tree, change };
}
