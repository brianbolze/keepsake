"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";

export const noFilters = {
  category: "all",
  topic: "all",
  folder: "all",
  media: "all",
  added: "all",
  scope: "all",
};
interface ViewState {
  query: string;
  asked: string;
  kind: string;
  filters: typeof noFilters;
  sort: string;
  group: string;
  view: string;
  pages: number;
  // Pages shown in each group when grouped, by group name; absent means one.
  groupPages: Record<string, number>;
  closed: string[];
}
type ViewChange =
  Partial<ViewState> | ((state: ViewState) => Partial<ViewState>);
const initial: ViewState = {
  query: "",
  // The query sent to Jev; cleared by typing, so only pressing Enter spends Jev budget.
  asked: "",
  kind: "all",
  filters: noFilters,
  sort: "posted-new",
  group: "none",
  view: "grid",
  pages: 1,
  groupPages: {},
  closed: [],
};
// Any change to what is being browsed starts again from the first page, unless it says otherwise.
function reducer(state: ViewState, change: ViewChange): ViewState {
  return {
    ...state,
    pages: 1,
    groupPages: {},
    ...(typeof change === "function" ? change(state) : change),
  };
}

// How the library is being browsed: the search box, filters, sort, grouping, layout and paging.
export function useLibraryView() {
  const [state, change] = useReducer(reducer, initial);
  const actions = useMemo(
    () => ({
      type: (query: string) => change({ query, asked: "" }),
      ask: () => change((s) => ({ asked: s.query.trim() })),
      setKind: (kind: string) => change({ kind }),
      setFilter: (key: string, value: string | null) =>
        change((s) => ({ filters: { ...s.filters, [key]: value || "all" } })),
      clearFilters: () => change({ filters: noFilters }),
      setSort: (sort: string | null) => change({ sort: sort || "posted-new" }),
      setGroup: (group: string | null) =>
        change({ group: group || "none", closed: [] }),
      setView: (view: string) =>
        change((s) => ({ view, pages: s.pages, groupPages: s.groupPages })),
      toggleGroup: (name: string) =>
        change((s) => ({
          pages: s.pages,
          groupPages: s.groupPages,
          closed: s.closed.includes(name)
            ? s.closed.filter((other) => other !== name)
            : [...s.closed, name],
        })),
      showMore: () => change((s) => ({ pages: s.pages + 1 })),
      // Grows one group, leaving the others (and the ungrouped page count) alone.
      showMoreIn: (name: string) =>
        change((s) => ({
          pages: s.pages,
          groupPages: {
            ...s.groupPages,
            [name]: (s.groupPages[name] ?? 1) + 1,
          },
        })),
      reset: () =>
        change({ query: "", asked: "", kind: "all", filters: noFilters }),
    }),
    [],
  );
  return {
    ...state,
    ...actions,
    visible: state.pages * 60,
    visibleIn: (name: string) => (state.groupPages[name] ?? 1) * 12,
  };
}

export function useDebounced<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

// Calls onVisible when the returned element scrolls within `margin` of the viewport.
// `key` should change whenever more content is shown, so a sentinel that is still on
// screen after loading (a short page, a tall window) asks again instead of stalling.
export function useWhenNear<T extends Element>(
  onVisible: () => void,
  {
    enabled = true,
    margin = "600px",
    key,
  }: {
    enabled?: boolean;
    margin?: string;
    key?: unknown;
  } = {},
) {
  const ref = useRef<T>(null);
  const callback = useRef(onVisible);
  callback.current = onVisible;
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof IntersectionObserver === "undefined")
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callback.current();
      },
      { rootMargin: `0px 0px ${margin} 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, margin, key]);
  return ref;
}
