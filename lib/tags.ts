// Tag colors and the tag list, shared by the library and the local API.
export const tagPalette = [
  "red",
  "amber",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
  "gray",
] as const;
export type TagColor = (typeof tagPalette)[number];
// Only the tags the user has given a color. Giving one a color marks it as theirs.
export type TagColors = Record<string, TagColor>;
export interface Tag {
  name: string;
  count: number;
  color?: TagColor;
}

// Compares tag names the way a person does: "Read Later" is "read later".
export const sameTag = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// Every known tag, the user's own first, then the most used. `counts` is `facets().topics`;
// a colored tag stays listed even when no save carries it any more.
export function tagList(counts: [string, number][], colors: TagColors): Tag[] {
  const used = new Map(counts);
  const names = [...new Set([...Object.keys(colors), ...used.keys()])];
  return names
    .map((name) => ({
      name,
      count: used.get(name) || 0,
      color: colors[name],
    }))
    .sort(
      (a, b) =>
        Number(!!b.color) - Number(!!a.color) ||
        b.count - a.count ||
        a.name.localeCompare(b.name),
    );
}

// The color a new tag starts with: the one the user has used least.
export function quietestColor(colors: TagColors): TagColor {
  const uses = Object.values(colors);
  const count = (color: TagColor) => uses.filter((c) => c === color).length;
  return tagPalette.reduce((least, color) =>
    count(color) < count(least) ? color : least,
  );
}

// The names matching what was typed, best first: those that start with it, then those with a
// word that does, then those that merely contain it. Ties keep the order they came in.
export function searchTags(names: string[], typed: string) {
  const query = typed.toLowerCase();
  if (!query) return names;
  const rank = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.startsWith(query)) return 0;
    if (lower.includes(" " + query)) return 1;
    return lower.includes(query) ? 2 : 3;
  };
  return [0, 1, 2].flatMap((wanted) =>
    names.filter((name) => rank(name) === wanted),
  );
}
