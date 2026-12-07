import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Store } from "../src/store.ts";
import { OWNER_TAGS, ownerTags } from "../examples/annotate/owner-tags.ts";

const temp = (name) => mkdtempSync(join(tmpdir(), `keepsake-${name}-`));
const save = (store, n, text) =>
  store.capture({
    url: `https://x.com/example/status/${n}`,
    kind: "bookmark",
    title: `Example ${n}`,
    text,
    author: "@example",
    links: [],
  });

test("the owner's hand tagging becomes examples for the annotation pass", () => {
  const store = new Store(temp("owner"));
  const pricing = save(store, 1, "A pricing page with three plans");
  const landing = save(store, 2, "A landing page with a bold hero");
  const article = save(store, 3, "An essay about database indexes");
  store.setTagEdits(article.id, {
    add: ["Swipe File", "article"],
    by: "agent",
  });
  store.setUserTag(pricing.id, "Swipe File", true);
  store.setUserTag(landing.id, "Swipe File", true);
  store.setUserTag(landing.id, "hero", true);
  store.setUserTag(article.id, "Swipe File", false);
  const text = ownerTags(store.list());
  // The owner's tags form one vocabulary line, the most used first.
  assert.match(text, /^Swipe File, hero$/m);
  const [, swipe] = text.split("### Swipe File");
  assert.match(
    swipe,
    /added it to 2 saves:\n> • Example \d: A (pricing|landing)/,
  );
  assert.match(swipe, /took it off 1 save:\n> • Example 3: An essay/);
  // A tag only an agent applied teaches nothing.
  assert.doesNotMatch(text, /### article/);
  assert.match(ownerTags([]), /has not tagged anything by hand yet/);
});

test("the merge keeps the owner's tags in their spelling, even on a single save", () => {
  const run = temp("run");
  for (const dir of ["items/a1", "proposals"])
    mkdirSync(join(run, dir), { recursive: true });
  writeFileSync(join(run, "items/a1/item.json"), '{"inferredTags":[]}');
  writeFileSync(
    join(run, OWNER_TAGS),
    "## Tags the owner adds\n\nSwipe File\n\n### Swipe File\n\n> • Example: text\n",
  );
  writeFileSync(
    join(run, "proposals/shard-01.jsonl"),
    JSON.stringify({
      id: "a1",
      add: ["swipe file", "one-off idea", "popover"],
      description: "A pricing page with three plans and a toggle.",
    }) + "\n",
  );
  const report = JSON.parse(
    execFileSync(process.execPath, ["examples/annotate/consolidate.ts", run], {
      encoding: "utf8",
    }),
  );
  assert.deepEqual(report.ownerTagged, { "Swipe File": 1 });
  assert.deepEqual(report.coinedDropped, ["one-off idea"]);
  assert.deepEqual(
    JSON.parse(readFileSync(join(run, "apply.jsonl"), "utf8")).add,
    ["Swipe File", "popover", "overlays"],
  );
});

test("spreading gives an annotated save the owner's tags and nothing else", () => {
  const run = temp("spread");
  const item = (id, tags) => {
    mkdirSync(join(run, "items", id), { recursive: true });
    writeFileSync(
      join(run, "items", id, "item.json"),
      JSON.stringify({
        tags,
        keep: { add: ["popover", "overlays", "odd one"], remove: ["React"] },
      }),
    );
  };
  item("a1", ["popover", "overlays"]);
  item("a2", ["popover", "overlays", "Swipe File"]);
  item("a3", ["popover", "overlays"]);
  mkdirSync(join(run, "proposals"));
  writeFileSync(join(run, OWNER_TAGS), "Swipe File\n");
  const emit = (lines) =>
    execFileSync(
      process.execPath,
      ["examples/annotate/emit.ts", run, "shard-01"],
      { input: lines.map((l) => JSON.stringify(l)).join("\n") },
    );
  // No description is asked of a save that already has one, and a batch goes in one call.
  emit([
    { id: "a1", add: ["swipe file", "dashboard"] },
    { id: "a2", add: ["Swipe File"] },
    { id: "a3", add: [] },
  ]);
  const report = JSON.parse(
    execFileSync(process.execPath, ["examples/annotate/consolidate.ts", run], {
      encoding: "utf8",
    }),
  );
  assert.deepEqual(report.ownerTagged, { "Swipe File": 1 });
  assert.equal(report.unchanged, 2);
  assert.deepEqual(report.missing, []);
  assert.deepEqual(JSON.parse(readFileSync(join(run, "apply.jsonl"), "utf8")), {
    id: "a1",
    // Tags an earlier run kept are carried through untouched, coined ones included.
    add: ["popover", "overlays", "odd one", "Swipe File"],
    remove: ["React"],
  });
});
