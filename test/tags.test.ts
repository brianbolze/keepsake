import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store, effectiveTags } from "../src/store.ts";
import { quietestColor, searchTags, tagList } from "../lib/tags.ts";

const make = () => new Store(mkdtempSync(join(tmpdir(), "keepsake-tags-")));
const capture = (store, text = "A useful software component") =>
  store.capture({
    url: "https://x.com/example/status/1",
    kind: "bookmark",
    title: "Example",
    text,
    author: "@example",
    links: [],
  });

test("curated tag edits extend and hide inferred topics without touching them", () => {
  const store = make();
  const saved = capture(store);
  store.put({ ...saved, tags: ["animation", "React"] });
  const edited = store.setTagEdits(saved.id, {
    add: ["screen recording", " scroll effects ", "screen recording"],
    remove: ["React"],
    by: "agent",
  });
  assert.deepEqual(edited.tags, ["animation", "React"]);
  assert.deepEqual(effectiveTags(edited), [
    "animation",
    "screen recording",
    "scroll effects",
  ]);
  assert.equal(store.candidates("scroll effects", 5).length, 1);
  assert.equal(store.candidates("React", 5).length, 0);
});

test("curated tags survive recapture, changed text, and backup restore", () => {
  const store = make();
  const saved = capture(store);
  store.setTagEdits(saved.id, { add: ["dashboard"], by: "agent" });
  capture(store);
  const changed = capture(store, "Completely different words about layout");
  assert.deepEqual(effectiveTags(changed), ["dashboard"]);
  const restored = make();
  restored.restore(JSON.parse(JSON.stringify(store.list()[0])));
  assert.deepEqual(effectiveTags(restored.list()[0]), ["dashboard"]);
});

test("invalid curated tags are rejected", () => {
  const store = make();
  const saved = capture(store);
  assert.throws(() => store.setTagEdits(saved.id, { add: ["x".repeat(41)] }));
  assert.throws(() => store.setTagEdits(saved.id, { add: [""] }));
  assert.equal(store.setTagEdits("missing", { add: ["a"] }), null);
});

test("a written description is searchable and survives recapture and restore", () => {
  const store = make();
  const saved = capture(store);
  store.setDescription(
    saved.id,
    "Dark dashboard where a tooltip follows the cursor across a chart.",
    "agent",
  );
  assert.equal(store.candidates("tooltip cursor", 5).length, 1);
  const again = capture(store, "Other words entirely");
  assert.match(again.description.text, /tooltip follows/);
  const restored = make();
  restored.restore(JSON.parse(JSON.stringify(store.list()[0])));
  assert.match(restored.list()[0].description.text, /tooltip follows/);
  assert.throws(() => store.setDescription(saved.id, "  "));
});

test("the user's tags layer over inferred and curated ones and outlast both", () => {
  const store = make();
  const saved = capture(store);
  store.put({ ...saved, tags: ["animation"] });
  store.setTagEdits(saved.id, { add: ["popover"], by: "agent" });
  store.setUserTag(saved.id, " design  inspo ", true);
  store.setUserTag(saved.id, "popover", false);
  // Already suggested, so there is nothing of the user's to record.
  const tagged = store.setUserTag(saved.id, "animation", true);
  assert.deepEqual(tagged.userTagEdits.add, ["design inspo"]);
  assert.deepEqual(tagged.userTagEdits.remove, ["popover"]);
  assert.deepEqual(effectiveTags(tagged), ["animation", "design inspo"]);
  assert.equal(store.candidates("design inspo", 5).length, 1);
  // A later annotation pass replaces its own layer, not the user's.
  const annotated = store.setTagEdits(saved.id, {
    add: ["popover", "tooltip"],
    by: "agent",
  });
  assert.deepEqual(effectiveTags(annotated), [
    "animation",
    "tooltip",
    "design inspo",
  ]);
  assert.deepEqual(effectiveTags(store.setUserTag(saved.id, "popover", true)), [
    "animation",
    "popover",
    "tooltip",
    "design inspo",
  ]);
  assert.deepEqual(
    effectiveTags(store.setUserTag(saved.id, "design inspo", false)),
    ["animation", "popover", "tooltip"],
  );
  store.setUserTag(saved.id, "read later", true);
  const changed = capture(store, "Completely different words about layout");
  assert.deepEqual(effectiveTags(changed), [
    "popover",
    "tooltip",
    "read later",
  ]);
  const restored = make();
  restored.restore(JSON.parse(JSON.stringify(store.list()[0])));
  assert.deepEqual(restored.list()[0].userTagEdits.add, ["read later"]);
  assert.throws(() => store.setUserTag(saved.id, "", true));
  assert.equal(store.setUserTag("missing", "a", true), null);
});

test("tag colors are kept per tag and limited to the palette", () => {
  const store = make();
  store.setTagColor("read later", "amber");
  assert.deepEqual(store.setTagColor(" design  inspo ", "teal"), {
    "read later": "amber",
    "design inspo": "teal",
  });
  assert.deepEqual(store.setTagColor("read later", null), {
    "design inspo": "teal",
  });
  // @ts-expect-error: not in the palette
  assert.throws(() => store.setTagColor("x", "chartreuse"));
  assert.deepEqual(store.tagColors(), { "design inspo": "teal" });
});

test("the tag list leads with the user's own tags and search ranks by how a name matches", () => {
  const tags = tagList(
    [
      ["popover", 40],
      ["design systems", 12],
      ["sidebar", 9],
    ],
    { "design inspo": "teal", sidebar: "red" },
  );
  assert.deepEqual(
    tags.map((tag) => [tag.name, tag.count, tag.color]),
    [
      ["sidebar", 9, "red"],
      ["design inspo", 0, "teal"],
      ["popover", 40, undefined],
      ["design systems", 12, undefined],
    ],
  );
  const names = tags.map((tag) => tag.name);
  assert.deepEqual(searchTags(names, "De"), [
    "design inspo",
    "design systems",
    "sidebar",
  ]);
  assert.deepEqual(searchTags(names, "sys"), ["design systems"]);
  assert.deepEqual(searchTags(names, ""), names);
  assert.equal(quietestColor({ a: "red", b: "amber", c: "red" }), "green");
});
