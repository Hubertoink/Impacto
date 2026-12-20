import { Schema, type Node as DocNode, type Mark } from "prosemirror-model";

// A line is a single block. Persist only the existing text format, never HTML.
export const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block",
      content: "text*",
      toDOM: () => ["p", 0],
      parseDOM: [{ tag: "p" }],
    },
    heading: {
      group: "block",
      content: "text*",
      toDOM: () => ["h3", 0],
      parseDOM: [{ tag: "h1" }, { tag: "h2" }, { tag: "h3" }],
    },
    bullet: {
      group: "block",
      content: "text*",
      toDOM: () => ["div", { class: "richBullet" }, 0],
      parseDOM: [{ tag: "li" }, { tag: "div.richBullet" }],
    },
    text: {},
  },
  marks: {
    bold: {
      toDOM: () => ["b", 0],
      parseDOM: [{ tag: "strong" }, { tag: "b" }],
    },
    italic: { toDOM: () => ["em", 0], parseDOM: [{ tag: "i" }, { tag: "em" }] },
  },
});
const marker: Record<string, string> = { bold: "**", italic: "_" };
function inline(line: string) {
  const nodes: DocNode[] = [];
  let marks: readonly Mark[] = [],
    buffer = "";
  const pieces = line.split(/(\\[\\*_#-]|\*\*|_)/g);
  const lastBold = pieces.lastIndexOf("**"),
    lastItalic = pieces.lastIndexOf("_");
  pieces.forEach((s, index) => {
    if (index % 2 === 0) {
      buffer += s;
      return;
    }
    if (s.startsWith("\\")) {
      buffer += s.slice(1);
      return;
    }
    const bold = s === "**",
      type = bold ? schema.marks.bold : schema.marks.italic;
    const open = type.isInSet(marks);
    if (!open && index === (bold ? lastBold : lastItalic)) {
      buffer += s;
      return;
    }
    if (buffer) nodes.push(schema.text(buffer, marks));
    buffer = "";
    marks = open ? type.removeFromSet(marks) : type.create().addToSet(marks);
  });
  if (buffer) nodes.push(schema.text(buffer, marks));
  return nodes;
}
export function readDescription(text: string) {
  return schema.node(
    "doc",
    null,
    text.split(/\r?\n/).map((line) => {
      const prefix = line.match(/^(#{1,3} |- )/)?.[0] ?? "";
      return schema.node(
        prefix === "- " ? "bullet" : prefix ? "heading" : "paragraph",
        null,
        inline(line.slice(prefix.length)),
      );
    }),
  );
}
export function writeDescription(doc: DocNode) {
  const blocks: string[] = [];
  doc.forEach((block) => {
    let line = "",
      marks: readonly Mark[] = [];
    function transition(next: readonly Mark[]) {
      let common = 0;
      while (
        common < marks.length &&
        common < next.length &&
        marks[common].eq(next[common])
      )
        common++;
      for (let i = marks.length - 1; i >= common; i--)
        line += marker[marks[i].type.name];
      for (let i = common; i < next.length; i++)
        line += marker[next[i].type.name];
      marks = next;
    }
    block.forEach((node) => {
      transition(node.marks);
      line += node.text!.replace(/[\\*_]/g, "\\$&");
    });
    transition([]);
    if (block.type === schema.nodes.heading) line = "## " + line;
    else if (block.type === schema.nodes.bullet) line = "- " + line;
    else line = line.replace(/^(#{1,3} |- )/, "\\$&");
    blocks.push(line);
  });
  return blocks.join("\n");
}
