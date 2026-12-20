import { flushSync } from "react-dom";
import { useLayoutEffect, useRef } from "react";

const easing = "cubic-bezier(.22,.74,.22,1)";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Capture positions in viewport coordinates, including pan and zoom. MapStage
// frames the new branch before this parent hook measures its destination.
export function useBranchMotion(focus?: string) {
  const tree = useRef<HTMLDivElement>(null);
  const pending = useRef<Map<HTMLElement, DOMRect> | null>(null);
  const animations = useRef<Animation[]>([]);
  const overview = useRef<{ left: number; top: number } | null>(null);
  function stop() {
    animations.current.forEach((a) => a.cancel());
    animations.current = [];
  }
  function change(commit: () => void) {
    const root = tree.current;
    if (!root) return;
    const box = root.closest<HTMLElement>(".mapFrame")!;
    const detail = root.querySelector<HTMLElement>(".goalDetail");
    if (!detail)
      overview.current = { left: box.scrollLeft, top: box.scrollTop };
    function apply() {
      if (root && !reduced()) {
        const nodes = root.querySelectorAll<HTMLElement>(
          ".vision,.fieldBranch,.goalBranch,.goalNode,.pillarNode",
        );
        pending.current = new Map(
          Array.from(nodes, (el) => [el, el.getBoundingClientRect()]),
        );
      }
      stop();
      flushSync(commit);
    }
    if (!detail || reduced()) {
      apply();
      return;
    }
    // Retract just the contributions. The vision, field and goal stay mounted.
    stop();
    const exit = detail.animate(
      [
        { clipPath: "inset(0)", opacity: 1 },
        { clipPath: "inset(0 0 100%)", opacity: 0 },
      ],
      { duration: 165, easing: "ease-in", fill: "forwards" },
    );
    animations.current.push(exit);
    exit.onfinish = () => {
      if (animations.current.includes(exit)) apply();
    };
  }

  useLayoutEffect(() => {
    const root = tree.current;
    const before = pending.current;
    pending.current = null;
    stop();
    if (!root) return;
    if (!focus && overview.current) {
      root
        .closest(".mapFrame")
        ?.scrollTo(overview.current.left, overview.current.top);
      overview.current = null;
    }
    if (!before || reduced()) return;
    const zoom = root.getBoundingClientRect().width / root.offsetWidth;
    if (!zoom) return;
    const widening: { el: HTMLElement; inset: number }[] = [];
    const moves = new Map<HTMLElement, { x: number; y: number }>();
    for (const [el, from] of before) {
      if (!el.isConnected) continue;
      const to = el.getBoundingClientRect();
      if (el.matches(".goalNode,.pillarNode")) {
        const inset = (to.width - from.width) / (2 * zoom);
        if (inset > 8) widening.push({ el, inset });
        continue;
      }
      moves.set(el, {
        x: (from.left - to.left + (from.width - to.width) / 2) / zoom,
        y: (from.top - to.top) / zoom,
      });
    }
    // Open the card edges at the same pace that neighbouring lanes move.
    // The image and type keep their proportions throughout the transition.
    for (const { el, inset } of widening) {
      const timing = { duration: 430, easing };
      animations.current.push(
        el.animate(
          [
            { clipPath: `inset(-5px ${inset}px -13px round 8px)` },
            { clipPath: "inset(-5px -5px -13px round 8px)" },
          ],
          timing,
        ),
      );
      for (const label of el.querySelectorAll(
        ".fieldIcon,.fieldBody,.goalSummary button,.goalFoot button",
      )) {
        const field = label.matches(".fieldIcon,.fieldBody");
        const shift = label.matches(".scoreToggle,.goalSwitch")
          ? -inset
          : inset;
        animations.current.push(
          label.animate(
            [
              {
                transform: `translateX(${shift}px)`,
                opacity: field ? 1 : 0,
              },
              { transform: "translateX(0)", opacity: 1 },
            ],
            timing,
          ),
        );
      }
    }
    for (const [el, delta] of moves) {
      // Nested goals already travel with their parent field.
      const parent = el.parentElement?.closest<HTMLElement>(".fieldBranch");
      const shift = parent && moves.get(parent);
      const x = delta.x - (shift?.x ?? 0),
        y = delta.y - (shift?.y ?? 0);
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      animations.current.push(
        el.animate(
          [
            { transform: `translate3d(${x}px,${y}px,0)` },
            { transform: "translate3d(0,0,0)" },
          ],
          { duration: 430, easing },
        ),
      );
    }
    const detail = root.querySelector<HTMLElement>(".goalDetail");
    if (detail)
      animations.current.push(
        detail.animate(
          [
            {
              clipPath: "inset(0 8% 100%)",
              opacity: 0,
              transform: "translateY(-12px)",
            },
            {
              clipPath: "inset(0 0 0)",
              opacity: 1,
              transform: "translateY(0)",
            },
          ],
          { duration: 390, delay: 155, fill: "backwards", easing },
        ),
      );
  }, [focus]);
  useLayoutEffect(() => stop, []);
  return { tree, change };
}
