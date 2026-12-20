import { useRef, useState } from "react";
import { states, type Entry } from "../shared/domain";
import { api, Badge, Drop, useApp } from "./lib";

type Status = Entry["status"];
const menu: Status[] = [
  "Offen",
  "Im Plan",
  "Gefährdet",
  "Kritisch",
  "Abgeschlossen",
];
function StatusPill({
  value,
  choose,
  title = "Status",
}: {
  value: Status;
  choose: (s: Status) => void;
  title?: string;
}) {
  return (
    <Drop
      menuClass="statusMenu"
      title={title + " · " + value}
      variant={"statusPill s" + states.indexOf(value)}
      label={<Badge s={value} />}
      items={menu.map((s) => [
        <Badge s={s} />,
        () => {
          if (s !== value) choose(s);
        },
        s === value,
      ])}
    />
  );
}
export function StatusField({ item }: { item?: Entry }) {
  const [value, set] = useState<Status>(item?.status || "Offen");
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="statusField">
      Status
      <input ref={input} type="hidden" name="status" value={value} />
      <StatusPill
        value={value}
        choose={(s) => {
          const form = input.current?.form;
          if (form) form.dataset.changed = "true";
          set(s);
        }}
      />
    </div>
  );
}
export function QuickStatus({ item }: { item: Entry }) {
  const { editable, refresh, notify } = useApp();
  const [busy, wait] = useState(false);
  if (item.archived || !editable(item) || busy)
    return <Badge s={item.status} />;
  async function change(status: Status) {
    wait(true);
    try {
      await api("items/" + item.id + "/status", {
        status,
        version: item.version,
      });
      await refresh();
      notify("Status auf „" + status + "“ gesetzt");
    } catch (error) {
      notify((error as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <StatusPill
      title={"Status von " + item.title}
      value={item.status}
      choose={change}
    />
  );
}
