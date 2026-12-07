// Validate proposals (JSON on stdin) and append them to <runDir>/proposals/<agent>.jsonl.
// Usage: node examples/annotate/emit.ts <runDir> <agent> <<'JSON' ... JSON
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const [run, agent] = process.argv.slice(2);
const fail = (m: string): never => {
  console.error("ERROR: " + m);
  process.exit(1);
};
if (!run || !/^[a-z0-9-]+$/.test(agent || ""))
  fail("usage: node emit.ts <runDir> <agent-name> < json");
interface Proposal {
  id: string;
  add: string[];
  remove?: string[];
  description?: string;
  flags?: string[];
}
const forbidden = [
  "overlays",
  "data display",
  "activity states",
  "navigation",
  "inputs",
  "motion",
  "AI interface",
  "video",
  "image",
];
function check(j: Proposal) {
  const file = join(run, "items", String(j.id), "item.json");
  if (!existsSync(file)) fail("unknown id " + j.id);
  if (
    !Array.isArray(j.add) ||
    !j.add.every((t) => typeof t === "string" && t.trim() && t.length <= 40)
  )
    fail("add must be an array of tags (<= 40 chars each)");
  if (j.add.length > 10) fail("too many tags (max 10): keep the most findable");
  // A save being given the owner's tags (prep.ts --spread) keeps the description it has, and the
  // owner may use any name, a group's included. The merge lets only their tags through.
  if (JSON.parse(readFileSync(file, "utf8")).keep) return;
  const bad = j.add.filter((t) => forbidden.includes(t));
  if (bad.length) fail("don't add group/forbidden tags: " + bad.join(", "));
  if (!Array.isArray(j.remove ?? [])) fail("remove must be an array");
  if (typeof j.description !== "string" || j.description.trim().length < 40)
    return fail("description missing or too short");
  if (j.description.length > 800)
    fail(`description too long (${j.description.length} chars, max 800)`);
  if (
    /^(this|the) (image|video|post|screenshot) (shows|is)/i.test(
      j.description.trim(),
    )
  )
    fail("lead the description with the subject, not 'This image shows'");
}
// One object, or several as JSON lines. Nothing is written unless every one passes.
const input = readFileSync(0, "utf8").trim();
let proposals: Proposal[] = [];
try {
  proposals = [JSON.parse(input)];
} catch {
  try {
    proposals = input.split("\n").map((line) => JSON.parse(line));
  } catch (e) {
    fail("invalid JSON: " + e.message);
  }
}
proposals.forEach(check);
appendFileSync(
  join(run, "proposals", agent + ".jsonl"),
  proposals.map((j) => JSON.stringify(j) + "\n").join(""),
);
console.log("ok " + proposals.map((j) => j.id).join(" "));
