import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Bold, Italic, List, ChevronDown } from "lucide-react";
import { EditorState, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
  baseKeymap,
  setBlockType,
  toggleMark,
  splitBlockAs,
} from "prosemirror-commands";
import { history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { schema, readDescription, writeDescription } from "../shared/richText";
import "prosemirror-view/style/prosemirror.css";
import "./description.css";

export function Formatted({ text }: { text: string }) {
  const lines: ReactNode[] = [];
  readDescription(text).forEach((line, _, i) => {
    const parts: ReactNode[] = [];
    line.forEach((node, _, j) => {
      let part: ReactNode = node.text;
      if (schema.marks.italic.isInSet(node.marks))
        part = <em key={j}>{part}</em>;
      if (schema.marks.bold.isInSet(node.marks)) part = <b key={j}>{part}</b>;
      parts.push(part);
    });
    const heading = line.type === schema.nodes.heading;
    lines.push(
      <span
        key={i}
        className={
          heading
            ? "richHeading"
            : line.type === schema.nodes.bullet
              ? "richBullet"
              : undefined
        }
        role={heading ? "heading" : undefined}
        aria-level={heading ? 3 : undefined}
      >
        {parts}
      </span>,
    );
  });
  return <span className="formatted">{lines}</span>;
}
const { paragraph, heading, bullet } = schema.nodes;
const bold = toggleMark(schema.marks.bold),
  italic = toggleMark(schema.marks.italic);
const toggleList: Command = (state, dispatch) =>
  setBlockType(
    state.selection.$from.parent.type === bullet ? paragraph : bullet,
  )(state, dispatch);
const enter: Command = (state, dispatch) => {
  const block = state.selection.$from.parent;
  if (block.type === bullet && !block.content.size)
    return setBlockType(paragraph)(state, dispatch);
  return splitBlockAs((node) =>
    node.type === bullet ? { type: bullet } : null,
  )(state, dispatch);
};
function toolbar(state: EditorState) {
  const { from, to, empty, $from } = state.selection;
  const marked = (name: string) =>
    empty
      ? !!schema.marks[name].isInSet(state.storedMarks ?? $from.marks())
      : state.doc.rangeHasMark(from, to, schema.marks[name]);
  return {
    bold: marked("bold"),
    italic: marked("italic"),
    block: $from.parent.type.name,
  };
}
export function Description({
  initial = "",
  onChange,
}: {
  initial?: string;
  onChange?: (value: string) => void;
}) {
  const id = useId(),
    host = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null);
  const [start] = useState(initial),
    [value, set] = useState(initial),
    [active, show] = useState({
      block: "paragraph",
      bold: false,
      italic: false,
    });
  const change = useRef(onChange);
  change.current = onChange;
  useLayoutEffect(() => {
    const state = EditorState.create({
      doc: readDescription(start),
      plugins: [
        history(),
        keymap({
          "Mod-b": bold,
          "Mod-i": italic,
          "Mod-z": undo,
          "Mod-Shift-z": redo,
          "Mod-y": redo,
          "Mod-Shift-8": toggleList,
          Enter: enter,
          "Shift-Enter": enter,
          Backspace: (s, d) =>
            s.selection.empty &&
            !s.selection.$from.parentOffset &&
            s.selection.$from.parent.type !== paragraph &&
            setBlockType(paragraph)(s, d),
        }),
        keymap(baseKeymap),
      ],
    });
    show(toolbar(state));
    const editor = new EditorView(host.current!, {
      state,
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": id,
        lang: "de",
      },
      dispatchTransaction(tr) {
        const next = editor.state.apply(tr);
        editor.updateState(next);
        show(toolbar(next));
        if (tr.docChanged) {
          const raw = writeDescription(next.doc);
          set(raw);
          change.current?.(raw);
          const form = editor.dom.closest("form");
          if (form) form.dataset.changed = "true";
        }
      },
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [start, id]);
  function run(command: Command) {
    const editor = view.current!;
    command(editor.state, editor.dispatch);
    editor.focus();
  }
  return (
    <div className="richInput">
      <span
        id={id}
        className="assignLabel"
        onClick={() => view.current?.focus()}
      >
        Beschreibung
      </span>
      <div className="richBox">
        <div role="group" aria-label="Textformatierung" className="richTools">
          <div>
            <select
              aria-label="Textstil"
              value={active.block}
              onChange={(e) => run(setBlockType(schema.nodes[e.target.value]))}
            >
              <option value="paragraph">Standardtext</option>
              <option value="heading">Überschrift</option>
              {active.block === "bullet" && (
                <option value="bullet">Aufzählung</option>
              )}
            </select>
            <ChevronDown size={14} />
          </div>
          {(
            [
              [Bold, "Fett", bold, active.bold],
              [Italic, "Kursiv", italic, active.italic],
              [List, "Aufzählung", toggleList, active.block === "bullet"],
            ] as const
          ).map(([Icon, title, cmd, pressed]) => (
            <button
              key={title}
              className="icon"
              title={title}
              aria-label={title}
              aria-pressed={pressed}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(cmd)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <div ref={host} />
      </div>
      <input type="hidden" name="description" value={value} />
      {value.length > 3700 && (
        <small role={value.length > 4000 ? "alert" : undefined}>
          {value.length} von 4.000 Zeichen inklusive Formatierung
        </small>
      )}
    </div>
  );
}
