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
  onChange,
}: {
  org: boolean;
  list: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="switch">
      <button aria-pressed={!list} onClick={() => onChange(false)}>
        <Network />
        {org ? "Organigramm" : "Strategiekarte"}
      </button>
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
  list,
  setList,
}: {
  org?: boolean;
  tools?: ReactNode;
  children: ReactNode;
  reset: string;
  list: boolean;
  setList: (value: boolean) => void;
}) {
  const frame = useRef<HTMLDivElement>(null),
    tree = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const [full, expand] = useState(false),
    [scale, zoom] = useState<number | null>(null),
    [auto, fit] = useState(1);
  const level = scale ?? auto;
  useLayoutEffect(() => {
    const box = frame.current!,
      content = tree.current!;
    function measure() {
      const width = box.clientWidth - 38;
      fit(
        Math.max(
          width < 660 ? 0.92 : 0.8,
          Math.min(1, width / content.offsetWidth),
        ),
      );
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    zoom(null);
    frame.current!.scrollTop = 0;
  }, [reset]);
  useLayoutEffect(() => {
    const box = frame.current!;
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }, [level, reset, full]);
  useEffect(() => {
    if (!full) return;
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    document.addEventListener("keydown", exit);
    return () => document.removeEventListener("keydown", exit);
  }, [full]);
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
          (box.clientHeight - 42) / content.offsetHeight,
        ),
      ),
    );
    box.scrollTop = 0;
  }
  return (
    <section className={"mapStage card" + (full ? " fullscreen" : "")}>
      <div className="mapTools">
        <ViewSwitch org={org} list={list} onChange={setList} />
        {tools}
        <div className="grow" />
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
            (e.target as Element).closest("button,select,input")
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
