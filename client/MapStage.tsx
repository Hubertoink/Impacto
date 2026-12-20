import { useApp } from "./lib";
import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  type ReactNode,
  type PointerEvent,
} from "react";
import {
  Minus,
  GalleryHorizontal,
  Plus,
  Scan,
  Maximize2,
  Minimize2,
  Network,
  List,
} from "lucide-react";
import "./maps.css";

export function ViewSwitch({
  org,
  list,
  impact,
  onStrategy,
  onChange,
}: {
  org: boolean;
  list: boolean;
  impact?: boolean;
  onStrategy?: () => void;
  onChange: (v: boolean) => void;
}) {
  const { view, changeView } = useApp();
  return (
    <div className="switch">
      <button
        aria-pressed={!list && !impact && !view.gallery}
        onClick={() => {
          onStrategy?.();
          onChange(false);
        }}
      >
        <Network />
        {org ? "Organigramm" : "Strategiekarte"}
      </button>
      {!org && (
        <button
          aria-pressed={!!view.gallery}
          onClick={() =>
            changeView({
              gallery: true,
              list: false,
              impact: false,
              full: false,
              target: undefined,
            })
          }
        >
          <GalleryHorizontal />
          Galerie
        </button>
      )}
      <button aria-pressed={list} onClick={() => onChange(true)}>
        <List />
        Liste
      </button>
    </div>
  );
}
export function Branches({ children }: { children: ReactNode }) {
  return <div className="branches">{children}</div>;
}
export function MapStage({
  org = false,
  tools,
  children,
  reset,
  focus,
  list,
  impact,
  onStrategy,
  setList,
}: {
  org?: boolean;
  tools?: ReactNode;
  children: ReactNode;
  reset: string;
  focus?: string;
  list: boolean;
  impact?: boolean;
  onStrategy?: () => void;
  setList: (value: boolean) => void;
}) {
  const frame = useRef<HTMLDivElement>(null),
    tree = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const { view, changeView } = useApp();
  const full = !!view.full,
    expand = (v: boolean) => changeView({ full: v });
  const [scale, zoom] = useState<number | null>(null),
    [auto, fit] = useState(1);
  const level = scale ?? (focus ? 1 : auto);
  // Keep the entire tree pannable. Fit the open branch in the viewport
  // independently of the number of neighbouring fields.
  function centerBranch(box: HTMLElement) {
    const branch = box.querySelector<HTMLElement>(".selectedGoal");
    if (!branch) return;
    const rect = branch.getBoundingClientRect(),
      view = box.getBoundingClientRect();
    box.scrollLeft +=
      rect.left - view.left + (rect.width - box.clientWidth) / 2;
  }
  useLayoutEffect(() => {
    const box = frame.current!,
      content = tree.current!;
    let widthBefore = 0;
    function measure() {
      const width = box.clientWidth - 24;
      if (width !== widthBefore) {
        widthBefore = width;
        box.style.setProperty("--available", width + "px");
        if (box.querySelector(".selectedGoal")) centerBranch(box);
        else if (width < 660)
          box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
      }
      if (box.querySelector(".selectedGoal")) return;
      fit(
        Math.max(
          width < 660 ? 0.95 : org ? 0.67 : 0.7,
          Math.min(1, width / content.offsetWidth),
        ),
      );
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(content);
    return () => {
      observer.disconnect();
    };
  }, [org]);
  useLayoutEffect(() => {
    zoom(null);
    frame.current!.scrollTop = 0;
  }, [reset]);
  useLayoutEffect(() => {
    const box = frame.current!;
    const goal = box.querySelector<HTMLElement>(".selectedGoal");
    if (!goal) {
      box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
      if (!org) box.scrollTop = 0;
      return;
    }
    centerBranch(box);
  }, [focus, level, reset, full, org]);
  useLayoutEffect(() => {
    if (!focus) return;
    const box = frame.current!;
    const target = box.querySelector<HTMLElement>(
      box.clientHeight >= 490
        ? ".selectedField>.pillarNode"
        : ".selectedGoal .goalNode",
    );
    if (target)
      box.scrollTop +=
        target.getBoundingClientRect().top -
        box.getBoundingClientRect().top -
        10;
  }, [focus, reset]);
  useEffect(() => {
    if (!full) return;
    const exit = (e: KeyboardEvent) => {
      if (focus || document.querySelector('[role="dialog"]')) return;
      if (e.key === "Escape") expand(false);
    };
    document.addEventListener("keydown", exit);
    return () => document.removeEventListener("keydown", exit);
  }, [full, focus]);
  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!pan.current) return;
    e.currentTarget.scrollTo(
      pan.current.x - e.clientX,
      pan.current.y - e.clientY,
    );
  }
  function fitAll() {
    const box = frame.current!,
      content = tree.current!;
    zoom(
      Math.max(
        0.12,
        Math.min(
          1,
          (box.clientWidth - 38) / content.offsetWidth,
          (box.clientHeight -
            parseFloat(getComputedStyle(box).paddingTop) -
            parseFloat(getComputedStyle(box).paddingBottom)) /
            content.offsetHeight,
        ),
      ),
    );
    box.scrollTop = 0;
  }
  return (
    <section
      className={
        "mapStage" + (org ? " orgStage" : "") + (full ? " fullscreen" : "")
      }
    >
      <div className="mapTools">
        <ViewSwitch
          org={org}
          list={list}
          impact={impact}
          onStrategy={onStrategy}
          onChange={setList}
        />
        {tools}
      </div>
      <div className="zoom">
        <button
          className="icon"
          title="Verkleinern"
          disabled={level <= 0.2}
          onClick={() => zoom(Math.max(0.2, level - 0.1))}
        >
          <Minus />
        </button>
        <button title="Originalgröße" onClick={() => zoom(1)}>
          {Math.round(level * 100)} %
        </button>
        <button
          className="icon"
          title="Vergrößern"
          disabled={level >= 1.8}
          onClick={() => zoom(Math.min(1.8, level + 0.1))}
        >
          <Plus />
        </button>
        <button className="icon" title="Einpassen" onClick={fitAll}>
          <Scan />
        </button>
        <button
          className="icon"
          title={full ? "Verkleinern und schließen" : "Vollbild"}
          onClick={() => expand(!full)}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div
        className="mapFrame"
        ref={frame}
        tabIndex={0}
        aria-label={
          org ? "Organisationseinheiten" : "Strategische Zusammenhänge"
        }
        onPointerDown={(e) => {
          if (
            e.pointerType === "touch" ||
            e.button !== 0 ||
            !e.currentTarget.contains(e.target as Node) ||
            (e.target as Element).closest("button,select,input,summary")
          )
            return;
          const box = e.currentTarget;
          box.setPointerCapture(e.pointerId);
          pan.current = {
            x: box.scrollLeft + e.clientX,
            y: box.scrollTop + e.clientY,
          };
        }}
        onPointerMove={drag}
        onLostPointerCapture={() => (pan.current = null)}
      >
        <div className="mapCanvas" style={{ zoom: level }} ref={tree}>
          {children}
        </div>
      </div>
    </section>
  );
}
