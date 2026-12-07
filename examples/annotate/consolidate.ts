interface Proposal {
  id: string;
  add: string[];
  remove?: string[];
  description?: string;
  flags?: string[];
}
// Merge <runDir>/proposals/*.jsonl into <runDir>/apply.jsonl for `node src/cli.ts tag-apply`.
// The last line per id wins. Spellings are unified to the vocabulary (VOCAB.md plus the owner's own tags
// for this run), group tags are added from the UI-pattern lines, and tags outside the vocabulary are kept
// only when they are proper nouns or coined by 2+ saves.
// A save prepared with --spread (its item.json has `keep`) only gains the owner's tags: its curated tags
// are carried through, since tag-apply replaces them, and it is left out when it gains nothing.
// Usage: node examples/annotate/consolidate.ts <runDir>
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { OWNER_TAGS } from "./owner-tags.ts";

const run = process.argv[2];
if (!run) throw new Error("usage: node consolidate.ts <runDir>");
const GROUPS = [
  "overlays",
  "data display",
  "activity states",
  "onboarding",
  "navigation",
  "inputs",
  "layout",
  "motion",
  "AI interface",
];
// Every tag listed in a file in VOCAB.md's format, with its group when the line names one.
function tagLists(file: string) {
  const tags: { tag: string; group?: string }[] = [];
  let rules = false;
  for (const line of existsSync(file)
    ? readFileSync(file, "utf8").split("\n")
    : []) {
    if (line.startsWith("#")) rules = line.startsWith("## Rules");
    if (rules || !line.trim() || /^[#>]/.test(line)) continue;
    const group = GROUPS.find((g) => line.startsWith(`- ${g}: `));
    for (const tag of (group ? line.slice(group.length + 4) : line).split(","))
      if (tag.trim()) tags.push({ tag: tag.trim(), group });
  }
  return tags;
}
const groupOf: Record<string, string> = {};
const known = new Set<string>();
for (const { tag, group } of tagLists(
  join(dirname(fileURLToPath(import.meta.url)), "VOCAB.md"),
)) {
  known.add(tag);
  if (group && tag !== group) groupOf[tag] = group;
}
// The owner's own tags are vocabulary too, in their spelling, however few saves carry them.
const owner = new Set(tagLists(join(run, OWNER_TAGS)).map((t) => t.tag));
for (const tag of owner) known.add(tag);

const props = new Map<string, Proposal>();
let badLines = 0;
for (const f of readdirSync(join(run, "proposals")).filter((f) =>
  f.endsWith(".jsonl"),
))
  for (const l of readFileSync(join(run, "proposals", f), "utf8")
    .split("\n")
    .filter(Boolean)) {
    try {
      const j = JSON.parse(l);
      props.set(j.id, j);
    } catch {
      badLines++;
    }
  }

const key = (t: string) => t.toLowerCase().replace(/s$/, "");
const canon: Record<string, string> = {};
for (const t of known) canon[key(t)] = t;
const norm = (t: string) => canon[key(t.trim())] || t.trim();
const coined: Record<string, number> = {};
const stage: Proposal[] = [];
// Saves that only gain the owner's tags. They skip the vocabulary checks below: what an earlier
// run kept stays kept.
const spread: Proposal[] = [];
// How many saves gain each of the owner's tags in this run.
const ownerTagged: Record<string, number> = {};
const countOwner = (tags: string[]) => {
  for (const t of tags)
    if (owner.has(t)) ownerTagged[t] = (ownerTagged[t] || 0) + 1;
};
let unchanged = 0;
for (const j of props.values()) {
  const item = JSON.parse(
    readFileSync(join(run, "items", j.id, "item.json"), "utf8"),
  );
  const proposed = [...new Set(j.add.map(norm))];
  if (item.keep) {
    const gained = proposed.filter(
      (t) => owner.has(t) && !item.tags.includes(t),
    );
    countOwner(gained);
    if (gained.length)
      spread.push({
        id: j.id,
        ...item.keep,
        add: [...item.keep.add, ...gained],
      });
    else unchanged++;
    continue;
  }
  const inferred = item.inferredTags || [];
  const add = proposed.filter((t) => !inferred.includes(t));
  for (const t of add) if (!known.has(t)) coined[t] = (coined[t] || 0) + 1;
  stage.push({
    id: j.id,
    add,
    remove: (j.remove || []).filter((t) => inferred.includes(t)),
    description: j.description!.trim(),
    flags: j.flags || [],
  });
}
const proper = (t: string) => /^[A-Z0-9]/.test(t) || /[.\/]/.test(t);
const dropped = new Set();
const flags: Record<string, number> = {};
for (const s of stage) {
  s.add = s.add.filter(
    (t) => known.has(t) || proper(t) || coined[t] > 1 || !dropped.add(t),
  );
  s.add = [...new Set([...s.add, ...s.add.map((t) => groupOf[t])])].filter(
    Boolean,
  );
  countOwner(s.add);
  for (const f of s.flags || []) flags[f] = (flags[f] || 0) + 1;
  delete s.flags;
}
const lines = [...stage, ...spread];
writeFileSync(
  join(run, "apply.jsonl"),
  lines.map((line) => JSON.stringify(line) + "\n").join(""),
);
const expected = readdirSync(join(run, "items"));
console.log(
  JSON.stringify(
    {
      items: lines.length,
      unchanged,
      missing: expected.filter((id) => !props.has(id)),
      badLines,
      noTags: stage.filter((s) => !s.add.length).map((s) => s.id),
      coinedKept: Object.keys(coined).filter((t) => !dropped.has(t)),
      coinedDropped: [...dropped],
      ownerTagged,
      flags,
      applyFile: join(run, "apply.jsonl"),
    },
    null,
    2,
  ),
);
