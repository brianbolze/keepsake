"use client";

import { createContext, useContext, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { useTagColors } from "@/lib/api";
import { tagList, type Tag, type TagColor, type TagColors } from "@/lib/tags";

const noColors: TagColors = {};
const TagsContext = createContext<{ all: Tag[]; colors: TagColors }>({
  all: [],
  colors: noColors,
});
// Every tag in the library with its color, for anything that shows or picks tags.
export const useTags = () => useContext(TagsContext);
export function TagsProvider({
  counts,
  children,
}: {
  counts: [string, number][];
  children: React.ReactNode;
}) {
  const { data: colors = noColors } = useTagColors();
  const value = useMemo(
    () => ({ all: tagList(counts, colors), colors }),
    [counts, colors],
  );
  return <TagsContext value={value}>{children}</TagsContext>;
}

// A tag's color. Without one it is a quiet placeholder, so rows of tags stay aligned.
export const TagDot = ({ color }: { color?: TagColor }) => (
  <span className="tag-dot" data-color={color} aria-hidden="true" />
);

// A save's tags as chips, the user's own (colored) first.
export function TagChips({ tags, limit }: { tags: string[]; limit?: number }) {
  const { colors } = useTags();
  const ordered = [...tags].sort(
    (a, b) => Number(!!colors[b]) - Number(!!colors[a]),
  );
  return ordered.slice(0, limit).map((tag) => (
    <Badge key={tag} variant="secondary">
      {colors[tag] && <TagDot color={colors[tag]} />}
      {tag}
    </Badge>
  ));
}
