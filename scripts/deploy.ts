// Ship committed work: check, push, rebuild the library, restart the login service, confirm.
// Usage: npm run deploy [-- --skip-checks] [-- --no-push]
// Prints one line per step; full output only when a step fails.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const label = "local.keepsake.library";
const args = new Set(process.argv.slice(2));
const port = Number(process.env.KEEPSAKE_PORT || 47821);

function step(name: string, cmd: string, cmdArgs: string[]) {
  const started = Date.now();
  const result = spawnSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    console.error(`✗ ${name}\n${result.stdout}${result.stderr}`.trimEnd());
    process.exit(1);
  }
  console.log(`✓ ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  return result.stdout.trim();
}
function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}
async function servedBuild(url: string, buildId: string) {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (response.ok && (await response.text()).includes(buildId)) return true;
    } catch {}
    await new Promise((done) => setTimeout(done, 1000));
  }
  return false;
}

if (process.platform !== "darwin")
  fail("Deploy restarts the macOS login service; use npm start elsewhere.");
// The service serves the build in its own checkout, so a deploy from a worktree
// would rebuild files nobody serves. Merge the branch there and deploy from it.
const served = spawnSync(
  "plutil",
  [
    "-extract",
    "WorkingDirectory",
    "raw",
    resolve(homedir(), "Library/LaunchAgents", label + ".plist"),
  ],
  { encoding: "utf8" },
).stdout.trim();
if (served && realpathSync(served) !== realpathSync(root))
  fail(
    `The service runs from ${served}; merge this branch there and deploy from it.`,
  );
const dirty = step("Working tree", "git", [
  "status",
  "--porcelain",
  "--untracked-files=no",
]);
if (dirty) fail(`Uncommitted changes; commit them first:\n${dirty}`);

if (!args.has("--skip-checks")) {
  step("Typecheck", "npm", ["run", "typecheck"]);
  step("Tests", "npm", ["test"]);
  step("Format", "npm", ["run", "format:check"]);
}
if (!args.has("--no-push")) step("Push", "git", ["push", "--quiet"]);
step("Build", "npm", ["run", "build"]);
const buildId = readFileSync(resolve(root, ".next/BUILD_ID"), "utf8").trim();
step("Restart service", "launchctl", [
  "kickstart",
  "-k",
  `gui/${process.getuid!()}/${label}`,
]);
if (!(await servedBuild(`http://127.0.0.1:${port}/`, buildId)))
  fail(`Service is not serving build ${buildId}; see data/service-error.log`);
console.log(`✓ Local service serving ${buildId}`);

// The public hostname, if any, comes from the untracked config.json.
const configPath = resolve(root, "config.json");
const host = existsSync(configPath)
  ? JSON.parse(readFileSync(configPath, "utf8")).remoteHost
  : undefined;
if (host) {
  if (!(await servedBuild(`https://${host}/`, buildId)))
    fail(`${host} is not serving build ${buildId} (local service is)`);
  console.log(`✓ ${host} serving ${buildId}`);
}
const commit = step("Commit", "git", ["log", "-1", "--format=%h %s"]);
console.log(`Deployed ${commit}`);
