import { useConfirmation } from "./Confirmation";
import { useLayoutEffect, useRef, useState } from "react";
import type { State, Kind } from "../shared/domain";
import { selection } from "../shared/assistant";
import {
  initial,
  pages,
  pageKinds,
  type Page,
  type Panel,
  type MapTarget,
  type Filters,
} from "./lib";

export type View = {
  personalGroup?: string;
  personalStatus?: string;
  personalLimit?: number;
  list?: boolean;
  gallery?: boolean;
  kind?: Kind;
  archive?: boolean;
  target?: MapTarget;
  impact?: boolean;
  planning?: boolean;
  full?: boolean;
};
type Screen = { page: Page; view: View; panels: Panel[]; filters: Filters };
type Step = { screen: Screen; scroll?: number; panelScroll?: number };

// Keep only navigation metadata in each tab history entry. Never serialize
// forms, titles, search queries or chat text. Resolve IDs against fresh state.
function bookmark(screen: Screen) {
  const { page, view, filters, panels } = screen;
  return {
    page,
    view,
    filters,
    details: panels.flatMap((p) => (p.mode === "detail" && p.id ? [p.id] : [])),
  };
}
type Bookmark = ReturnType<typeof bookmark>;
function restore(state: State, data?: Bookmark): Screen | undefined {
  if (
    !data ||
    !pages.includes(data.page) ||
    (data.page === "Team" && !state.admin)
  )
    return;
  const parsed = selection.safeParse(data.filters);
  if (!parsed.success || !data.view || !Array.isArray(data.details)) return;
  const filters = parsed.data;
  if (!state.units.some((u) => u.id === filters.unit)) filters.unit = "";
  if (
    !state.items.some(
      (i) => i.kind === "pillar" && !i.archived && i.id === filters.pillar,
    )
  )
    filters.pillar = "";
  const view = { ...data.view };
  if (view.kind && !pageKinds[data.page]?.includes(view.kind)) delete view.kind;
  if (view.planning && (!state.admin || data.page !== "Organisation"))
    delete view.planning;
  if (
    view.personalGroup &&
    !["Alle", "Ziele", "Maßnahmen", "Messwerte", "Weitere"].includes(
      view.personalGroup,
    )
  )
    delete view.personalGroup;
  const panels: Panel[] = data.details
    .filter((id) => state.items.some((i) => i.id === id))
    .map((id) => ({ mode: "detail", id }));
  return { page: data.page, view, filters, panels };
}

export function useNavigation(state: State) {
  const ask = useConfirmation();
  const workspace = state.tenant.id + "/" + state.me;
  const latest = useRef(state);
  latest.current = state;
  const [start] = useState(() => {
    const entry = history.state;
    if (
      entry?.workspace === workspace &&
      Number.isSafeInteger(entry.n) &&
      entry.n >= 0 &&
      typeof entry.session === "string"
    ) {
      const saved = restore(state, entry.bookmark);
      if (saved)
        return {
          screen: saved,
          n: entry.n as number,
          session: entry.session as string,
        };
    }
    const example =
      state.tenant.demo && state.items.find((i) => i.kind === "objective");
    const screen: Screen = {
      page: "Mein Bereich",
      view: {},
      panels: [],
      filters: example
        ? { ...initial, period: example.period.slice(0, 4) }
        : initial,
    };
    return { screen, n: 0, session: crypto.randomUUID() };
  });
  const { session } = start;
  const [screen, render] = useState(start.screen);
  const steps = useRef<Step[]>([]),
    index = useRef(start.n),
    returning = useRef(false);
  steps.current[index.current] ??= { screen };
  const record = (n: number, s: Screen) => ({
    workspace,
    session,
    n,
    bookmark: bookmark(s),
  });
  const current = () => steps.current[index.current];
  function capture() {
    current().scroll = window.scrollY;
    current().panelScroll = document.querySelector(".panelBody")?.scrollTop;
  }
  function navigate(next: Screen, replace = false) {
    if (
      returning.current ||
      JSON.stringify(current().screen) === JSON.stringify(next)
    )
      return;
    capture();
    const n = index.current + (replace ? 0 : 1);
    if (replace) history.replaceState(record(n, next), "");
    else {
      history.pushState(record(n, next), "");
      steps.current.length = n;
    }
    const prior = current().screen;
    steps.current[n] = {
      screen: next,
      scroll: next.page === prior.page ? window.scrollY : 0,
    };
    index.current = n;
    render(next);
  }
  useLayoutEffect(() => {
    history.replaceState(record(index.current, current().screen), "");
    const old = history.scrollRestoration;
    history.scrollRestoration = "manual";
    let deciding = false;
    async function pop(event: PopStateEvent) {
      const n = event.state?.n;
      if (
        event.state?.session !== session ||
        !Number.isSafeInteger(n) ||
        n < 0 ||
        deciding
      )
        return;
      if (!steps.current[n]) {
        const saved = restore(latest.current, event.state.bookmark);
        if (!saved) return;
        steps.current[n] = { screen: saved };
      }
      const manual = returning.current;
      returning.current = false;
      if (n === index.current) return;
      if (!manual) {
        const detail: { confirm?: () => Promise<boolean> } = {};
        const allowed = window.dispatchEvent(
          new CustomEvent("impacto:leave", { cancelable: true, detail }),
        );
        if (document.querySelector('.panelBody form[data-changed="true"]'))
          detail.confirm = () =>
            ask({
              title: "Eingaben verwerfen?",
              description: "Die Änderungen wurden noch nicht gespeichert.",
              action: "Verwerfen",
              destructive: true,
            });
        deciding = true;
        const proceed =
          allowed && (!detail.confirm || (await detail.confirm()));
        deciding = false;
        if (history.state?.session !== session) return;
        if (!proceed || history.state.n !== n) {
          const delta = index.current - history.state.n;
          if (delta) history.go(delta);
          return;
        }
      }
      capture();
      index.current = n;
      render(current().screen);
    }
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      history.scrollRestoration = old;
    };
  }, [session, ask]);
  useLayoutEffect(() => {
    const step = current();
    if (step.scroll !== undefined) window.scrollTo(0, step.scroll);
    const panel = document.querySelector(".panelBody");
    if (panel) panel.scrollTop = step.panelScroll ?? 0;
  }, [screen]);
  function back(count = 1) {
    if (returning.current || !count || index.current < count) return;
    returning.current = true;
    history.go(-count);
  }
  function changeView(patch: View) {
    const s = current().screen;
    navigate({ ...s, view: { ...s.view, ...patch } });
  }
  function setQuery(query: string) {
    const s = current().screen;
    if (s.panels.at(-1)?.mode !== "search") return;
    const updated = {
      ...s,
      panels: [...s.panels.slice(0, -1), { ...s.panels.at(-1)!, query }],
    };
    current().screen = updated;
  }
  function open(panel: Panel) {
    const s = current().screen;
    if (s.view.planning) return;
    navigate({ ...s, panels: [...s.panels, panel] });
  }
  function setFilters(filters: Filters) {
    const s = current().screen;
    if (
      s.panels.length &&
      JSON.stringify(s.filters) === JSON.stringify(filters)
    ) {
      back();
      return;
    }
    // Applying a filter takes the place of the picker in the history.
    navigate({ ...s, filters, panels: [] }, !!s.panels.length);
  }
  function go(page: Page, target?: MapTarget) {
    navigate({
      page,
      view: target ? { target } : {},
      panels: [],
      filters: current().screen.filters,
    });
  }
  return {
    ...screen,
    go,
    changeView,
    setQuery,
    open,
    setFilters,
    close: () => back(),
    dismiss: () => back(current().screen.panels.length),
  };
}
