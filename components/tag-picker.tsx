"use client";

import type { LibraryItem } from "../src/types.ts";
import { useMemo, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Check, Plus } from "lucide-react";
import { TagDot, useTags } from "@/components/tags";
import { useSetTag, useSetTagColor } from "@/lib/api";
import {
  quietestColor,
  sameTag,
  searchTags,
  tagPalette,
  type TagColor,
} from "@/lib/tags";

// The popup is a React child of its trigger, so its events would reach whatever the trigger sits in
// (a card that opens on click, say).
const contain = {
  onClick: (event: React.SyntheticEvent) => event.stopPropagation(),
  onKeyDown: (event: React.SyntheticEvent) => event.stopPropagation(),
};
// Keeps typing focus in the search box while the pointer works the list.
const keepFocus = (event: React.SyntheticEvent) => event.preventDefault();

function Swatches({
  current,
  clearable,
  onPick,
}: {
  current?: TagColor;
  clearable: boolean;
  onPick: (color: TagColor | null) => void;
}) {
  return (
    <span
      className="tag-swatches"
      role="group"
      aria-label="Tag color"
      onMouseDown={keepFocus}
      onClick={(event) => event.stopPropagation()}
    >
      {tagPalette.map((color) => (
        <button
          key={color}
          type="button"
          tabIndex={-1}
          aria-label={color}
          aria-pressed={color === current}
          onClick={() => onPick(color)}
        >
          <TagDot color={color} />
        </button>
      ))}
      {clearable && (
        <button
          type="button"
          tabIndex={-1}
          className="tag-swatch-none"
          aria-pressed={!current}
          onClick={() => onPick(null)}
        >
          None
        </button>
      )}
    </span>
  );
}

// Search the library's tags to put them on a save or take them off, or type a new one to create it.
// `children` is the button that opens the picker. Where that button moves as tags come and go,
// `anchor` names something steadier to open against.
export function TagPicker({
  item,
  anchor,
  children,
}: {
  item: Pick<LibraryItem, "id" | "tags">;
  anchor?: React.RefObject<Element | null>;
  children: React.ReactElement;
}) {
  const { all, colors } = useTags();
  const setTag = useSetTag(item.id);
  const setColor = useSetTagColor();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The list is ordered once, as the picker opens: this save's tags, then every other. Toggling
  // changes counts, and rows must not move under the pointer. Tags made since then go on top.
  const [order, setOrder] = useState<string[]>([]);
  const [coloring, setColoring] = useState<string | null>(null);
  const known = useMemo(
    () => new Map(all.map((tag) => [tag.name, tag])),
    [all],
  );
  const typed = query.trim().replace(/\s+/g, " ");
  const options = useMemo(() => {
    if (!open) return [];
    const names = [
      ...[...known.keys()].filter((name) => !order.includes(name)),
      ...order,
    ];
    const found = searchTags(names, typed);
    return typed && !names.some((name) => sameTag(name, typed))
      ? [...found, typed]
      : found;
  }, [open, order, known, typed]);
  const isNew = (name: string) => !known.has(name) && !order.includes(name);
  const suggested = quietestColor(colors);
  const put = (tag: string, on: boolean, color = suggested) => {
    if (on && isNew(tag)) setColor.trigger({ tag, color });
    setTag.trigger({ tag, on });
    setQuery("");
    setColoring(null);
  };
  const error = setTag.error || setColor.error;
  return (
    <Combobox.Root
      multiple
      autoHighlight
      items={options}
      filteredItems={options}
      value={item.tags}
      onValueChange={(next: string[]) => {
        const added = next.find((tag) => !item.tags.includes(tag));
        const removed = item.tags.find((tag) => !next.includes(tag));
        if (added) put(added, true);
        else if (removed) put(removed, false);
      }}
      inputValue={query}
      onInputValueChange={(value) => {
        setQuery(value);
        setColoring(null);
      }}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setOrder([...new Set([...item.tags, ...known.keys()])]);
        setColoring(null);
        setTag.reset();
        setColor.reset();
      }}
    >
      <Combobox.Trigger render={children} {...contain} />
      <Combobox.Portal>
        <Combobox.Positioner
          anchor={anchor}
          align="start"
          sideOffset={6}
          className="isolate z-50"
        >
          <Combobox.Popup className="tag-picker" aria-label="Tags" {...contain}>
            <Combobox.Input placeholder="Add a tag…" maxLength={40} />
            <Combobox.Empty>
              <p className="tag-picker-note">
                No tags yet. Type a name to make your first.
              </p>
            </Combobox.Empty>
            <Combobox.List>
              {(name: string) => {
                const fresh = isNew(name);
                const color = fresh ? suggested : colors[name];
                return (
                  <Combobox.Item
                    key={name}
                    value={name}
                    className="tag-option"
                    onMouseDown={keepFocus}
                  >
                    {coloring === name ? (
                      <Swatches
                        current={color}
                        clearable={!fresh}
                        onPick={(picked) => {
                          if (fresh) put(name, true, picked || suggested);
                          else if (picked !== (color || null))
                            setColor.trigger({ tag: name, color: picked });
                          setColoring(null);
                        }}
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          tabIndex={-1}
                          className="tag-color"
                          aria-label={`Choose a color for ${name}`}
                          title="Choose a color"
                          onClick={(event) => {
                            event.stopPropagation();
                            setColoring(name);
                          }}
                        >
                          <TagDot color={color} />
                        </button>
                        <span className="tag-name">
                          {fresh ? (
                            <>
                              <Plus size={13} aria-hidden="true" /> Create “
                              {name}”
                            </>
                          ) : (
                            name
                          )}
                        </span>
                        {!fresh && <small>{known.get(name)?.count}</small>}
                        <Combobox.ItemIndicator
                          keepMounted
                          className="tag-check"
                        >
                          <Check size={14} aria-hidden="true" />
                        </Combobox.ItemIndicator>
                      </>
                    )}
                  </Combobox.Item>
                );
              }}
            </Combobox.List>
            {error && (
              <p className="tag-picker-note tag-picker-error" role="alert">
                {error.message}
              </p>
            )}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
