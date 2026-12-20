import { useLayoutEffect, useRef, useState } from "react";
import type { State, Kind } from "../shared/domain";
import {
  initial,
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

// Keep the actual screens in this signed-in workspace only. URLs and browser
// history never contain record titles, search queries or form values.
export function useNavigation(state: State) {
  const [screen, render] = useState<Screen>(() => {
    const example =
      state.tenant.demo && state.items.find((i) => i.kind === "objective");
    return {
      page: "Mein Bereich",
      view: {},
      panels: [],
      filters: example
        ? { ...initial, period: example.period.slice(0, 4) }
        : initial,
    };
  });
  const [session] = useState(() => crypto.randomUUID());
  const steps = useRef<Step[]>([{ screen }]),
    index = useRef(0),
    returning = useRef(false);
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
    if (replace) history.replaceState({ session, n }, "");
    else {
      history.pushState({ session, n }, "");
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
    history.replaceState({ session, n: 0 }, "");
    const old = history.scrollRestoration;
    history.scrollRestoration = "manual";
    function pop(event: PopStateEvent) {
      const n = event.state?.n;
      if (event.state?.session !== session || !steps.current[n]) return;
      const manual = returning.current;
      returning.current = false;
      if (n === index.current) return;
      if (
        !manual &&
        (!window.dispatchEvent(
          new Event("impacto:leave", { cancelable: true }),
        ) ||
          (document.querySelector('.panelBody form[data-changed="true"]') &&
            !window.confirm("Ungespeicherte Eingaben verwerfen?")))
      ) {
        history.go(index.current - n);
        return;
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
  }, [session]);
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
