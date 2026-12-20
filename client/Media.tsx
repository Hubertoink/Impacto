import { useId, useRef, useState } from "react";
import { Bold, Italic, List, Search, Upload, X } from "lucide-react";
import type { Entry } from "../shared/domain";
import { api, useApp } from "./lib";

const examples: Record<string, number> = {
  "Beteiligung und Demokratie": 3184433,
  "Bildung und Chancengerechtigkeit": 256417,
  "Sozialräumliche Entwicklung": 2119713,
  "Inklusion und Teilhabe": 296301,
  "Qualität und Organisationsentwicklung": 3183150,
};
export function coverOf(item: Entry, demo: boolean) {
  if (item.data.cover !== undefined) return item.data.cover;
  const photo = demo && item.kind === "pillar" && examples[item.title];
  return photo ? "/strategy/" + photo + ".jpg" : undefined;
}

type Photo = { thumb: string; src: string; credit: string; alt: string };
async function compress(file: Blob | HTMLImageElement, portrait: boolean) {
  if (
    file instanceof Blob &&
    (file.size > 12 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type))
  )
    throw Error("Bitte JPG, PNG oder WebP bis 12 MB auswählen.");
  const img = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = portrait ? 160 : 960;
    canvas.height = portrait ? 160 : 460;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.max(
      canvas.width / img.width,
      canvas.height / img.height,
    );
    const w = img.width * scale,
      h = img.height * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    for (const q of [0.86, 0.72, 0.56, 0.4]) {
      const src = canvas.toDataURL("image/jpeg", q);
      if (src.length <= (portrait ? 60000 : 320000)) return src;
    }
    throw Error("Das Bild ist zu groß.");
  } finally {
    img.close();
  }
}

export function ImagePicker({
  item,
  avatar,
  portrait = false,
}: {
  item?: Entry;
  avatar?: string | null;
  portrait?: boolean;
}) {
  const { state } = useApp();
  const id = useId();
  const label = portrait ? "Profilbild" : "Titelbild";
  const [src, set] = useState(
    portrait ? avatar : item && coverOf(item, state.tenant.demo),
  );
  const [credit, by] = useState(item?.data.credit ?? "");
  const [query, search] = useState("");
  const [photos, show] = useState<Photo[]>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const box = useRef<HTMLDivElement>(null);
  function change(image: string | null, author = "") {
    const form = box.current?.closest("form");
    if (form) form.dataset.changed = "true";
    set(image);
    by(author);
    show(undefined);
  }
  async function load(input: File | Photo) {
    wait(true);
    fail("");
    try {
      if (input instanceof File) change(await compress(input, portrait));
      else {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.referrerPolicy = "no-referrer";
        img.src = input.src;
        await img.decode();
        change(await compress(img, false), input.credit);
      }
    } catch (e) {
      fail(
        e instanceof Error && e.message.startsWith("Bitte")
          ? e.message
          : "Das Bild lässt sich nicht laden. Bitte ein anderes wählen.",
      );
    } finally {
      wait(false);
    }
  }
  async function find() {
    if (query.trim().length < 2 || busy) return;
    wait(true);
    fail("");
    try {
      show(await api("photos", { query }));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div ref={box} className="imagePicker">
      <strong>{label}</strong>
      {src && (
        <img
          className={portrait ? "profilePreview" : "cover"}
          alt={label + " Vorschau"}
          src={src}
        />
      )}
      {credit && <small>{credit}</small>}
      {portrait ? (
        <input name="avatar" type="hidden" value={src || ""} />
      ) : (
        <>
          {(src === null || src?.startsWith("data:")) && (
            <input name="cover" type="hidden" value={src || ""} />
          )}
          <input name="credit" type="hidden" value={credit} />
        </>
      )}
      <div className="inline">
        <input
          id={id}
          type="file"
          hidden
          disabled={busy}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) load(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => document.getElementById(id)?.click()}
        >
          <Upload />
          Bild hochladen
        </button>
        {src && (
          <button
            type="button"
            className="btn flat"
            disabled={busy}
            onClick={() => change(null)}
          >
            <X />
            Entfernen
          </button>
        )}
      </div>
      {!portrait &&
        (state.photoSearch ? (
          <details>
            <summary>Bild bei Pexafy suchen</summary>
            <small>
              Nur den Suchbegriff an Pexafy senden. Bitte keine persönlichen
              Angaben eingeben.
            </small>
            <div className="photoQuery">
              <input
                type="search"
                aria-label="Bildsuche"
                maxLength={140}
                placeholder="z. B. Jugendwerkstatt"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    find();
                  }
                }}
              />
              <button
                className="btn"
                type="button"
                disabled={busy || query.trim().length < 2}
                onClick={find}
              >
                <Search />
                Suchen
              </button>
            </div>
            {photos?.length === 0 && (
              <small>Keine passenden Fotos gefunden.</small>
            )}
            <div className="photoResults">
              {photos?.map((photo) => (
                <button
                  type="button"
                  key={photo.src}
                  disabled={busy}
                  title={photo.credit}
                  onClick={() => load(photo)}
                >
                  <img
                    alt={photo.alt}
                    src={photo.thumb}
                    referrerPolicy="no-referrer"
                  />
                </button>
              ))}
            </div>
          </details>
        ) : (
          <small>
            Die Bildsuche wird mit einem Pexafy-Schlüssel verfügbar.
          </small>
        ))}
      {busy && <small role="status">Bitte warten …</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

export function Formatted({ text }: { text: string }) {
  return (
    <span className="formatted">
      {text.split("\n").map((line, i) => (
        <span key={i}>
          {line
            .replace(/^- /, "• ")
            .split(/(\*\*[^*]+\*\*|_[^_]+_)/g)
            .map((part, k) =>
              k % 2 === 0 ? (
                part
              ) : part.startsWith("**") ? (
                <b key={k}>{part.slice(2, -2)}</b>
              ) : (
                <em key={k}>{part.slice(1, -1)}</em>
              ),
            )}
        </span>
      ))}
    </span>
  );
}
export function Description({ initial = "" }: { initial?: string }) {
  const [value, set] = useState(initial);
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  function format(mark: string) {
    const el = input.current!;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const content = value.slice(start, end) || "Text";
    const list = mark === "- ";
    const from = list ? value.lastIndexOf("\n", start - 1) + 1 : start;
    const chunk = list
      ? mark + (value.slice(from, end) || "Text").replaceAll("\n", "\n- ")
      : mark + content + mark;
    set(value.slice(0, from) + chunk + value.slice(end));
    if (el.form) el.form.dataset.changed = "true";
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        from + mark.length,
        from + chunk.length - (list ? 0 : mark.length),
      );
    });
  }
  return (
    <div className="richInput">
      <div className="inline">
        <label className="grow" htmlFor={id}>
          Beschreibung
        </label>
        <button
          type="button"
          className="icon"
          title="Fett"
          onClick={() => format("**")}
        >
          <Bold />
        </button>
        <button
          type="button"
          className="icon"
          title="Kursiv"
          onClick={() => format("_")}
        >
          <Italic />
        </button>
        <button
          type="button"
          className="icon"
          title="Aufzählung"
          onClick={() => format("- ")}
        >
          <List />
        </button>
      </div>
      <textarea
        id={id}
        ref={input}
        name="description"
        rows={4}
        maxLength={4000}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <div className="preview">
          <small>Vorschau</small>
          <Formatted text={value} />
        </div>
      )}
    </div>
  );
}
