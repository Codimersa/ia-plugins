#!/usr/bin/env node
// ai-flow guard. Only active in repos that have .claude/ai-flow.json.
//
// PreToolUse blocks the agent from:
//   1. moving a story (any work item that isn't a Task) to the configured `ready` or `closed`
//      state: only the PO does that. `closed` is always blocked (the PO closes in Boards).
//      `ready` is allowed on the PO's own machine, where `/ai-flow:setup` saved the role `po`
//      in ~/.claude/ai-flow.user.json: that is how `/ai-flow:assign` releases a story;
//   2. writing closing keywords before AB#<id> in a commit or pull request
//      (the Azure Boards GitHub app would try to close the story).
//
// Tasks are the dev's to close, and a Task state can share its name with a story state
// ("Done"). The update call doesn't say the item's type, so PostToolUse remembers the type
// of every work item the agent reads or creates, and PreToolUse looks it up. An item whose
// type isn't known yet is treated as a story: read it first.
//
// It also checks two things a prompt can't guarantee:
//   3. after a state change, that the board kept the state that was asked for (PostToolUse);
//   4. if the repo sets `testCommand`, that it passed on the current code before `gh pr create`.
//      PostToolUse records the working tree's hash when the command succeeds; PreToolUse
//      compares it. Any change to a file after the tests means running them again.
//
// Exit code 2 blocks the tool call and shows stderr to the agent. Any error here allows the call.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { tmpdir, homedir } from "node:os";
import { createHash } from "node:crypto";

const allow = () => process.exit(0);
const block = (msg) => {
  process.stderr.write(`ai-flow guard: ${msg}\n`);
  process.exit(2);
};

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  allow();
}

const tool = input.tool_name || "";
const args = input.tool_input || {};

// The repo is the nearest folder with .claude/ai-flow.json, looking up from where the call
// runs. The session's project folder comes last: a session opened in a parent folder (or a
// command that starts with `cd <repo> &&`) still works on a repo that has the flow.
const findRepo = (start) => {
  if (typeof start !== "string" || !start) return null;
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, ".claude", "ai-flow.json"))) return d;
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
};
const cwd = input.cwd || process.cwd();
const starts = [];
if (tool === "Bash") {
  const cd = String(args.command || "").match(/^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*(?:&&|;)/);
  const target = cd && (cd[1] ?? cd[2] ?? cd[3]);
  if (target) starts.push(resolve(cwd, target.replace(/^~(?=\/|$)/, homedir())));
}
starts.push(cwd, process.env.CLAUDE_PROJECT_DIR);
let dir = null;
for (const s of starts) if ((dir = findRepo(s))) break;
let config;
try {
  config = JSON.parse(readFileSync(join(dir, ".claude", "ai-flow.json"), "utf8"));
} catch {
  allow(); // not an ai-flow repo
}

const taskType = String(config.workItemTypes?.task || "Task").toLowerCase();

// --- work item type cache (per project, in the temp dir) ---
const cacheDir = join(process.env.AI_FLOW_GUARD_CACHE || tmpdir(), "ai-flow-guard");
const cacheFile = join(cacheDir, createHash("sha1").update(dir).digest("hex").slice(0, 16) + ".json");
const readCache = () => {
  try {
    return JSON.parse(readFileSync(cacheFile, "utf8"));
  } catch {
    return {};
  }
};
const remember = (pairs) => {
  if (pairs.length === 0) return;
  const cache = readCache();
  for (const [id, type] of pairs) cache[String(id)] = type;
  try {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cacheFile, JSON.stringify(cache));
  } catch {}
};

// Every value a call writes to System.State, whatever the shape:
// {path: "/fields/System.State", value}, {name: "System.State", value}, {"System.State": value}
const statesWritten = (root) => {
  const found = [];
  const isStateRef = (v) => typeof v === "string" && /(^|\/)System\.State$/i.test(v);
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    for (const [k, v] of Object.entries(node)) {
      if (isStateRef(k) && typeof v === "string") found.push(v);
    }
    if (Object.values(node).some(isStateRef) && typeof node.value === "string") found.push(node.value);
    Object.values(node).forEach(walk);
  };
  walk(root);
  return found;
};

// --- test receipt: the working tree's hash when `testCommand` last passed ---
const testCommand = typeof config.testCommand === "string" ? config.testCommand.trim().replace(/\s+/g, " ") : "";
const receiptFile = cacheFile.replace(/\.json$/, ".tests.json");
const git = (args, env) =>
  execFileSync("git", args, { cwd: dir, env: { ...process.env, ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
// Hash of every tracked and untracked (not ignored) file as it is on disk, staged or not.
// Uses a throwaway index, so the dev's staging area isn't touched. null = not a git repo.
const treeHash = () => {
  const tmp = cacheFile.replace(/\.json$/, `.${process.pid}.idx`);
  try {
    mkdirSync(cacheDir, { recursive: true });
    const index = git(["rev-parse", "--path-format=absolute", "--git-path", "index"]);
    if (existsSync(index)) copyFileSync(index, tmp);
    git(["add", "-A"], { GIT_INDEX_FILE: tmp });
    return git(["write-tree"], { GIT_INDEX_FILE: tmp });
  } catch {
    return null;
  } finally {
    rmSync(tmp, { force: true });
  }
};
// The test command, run so that its exit code is the command's: no `;`, `|` or `||` to mask it.
// The whole command must be the test command: after an optional `cd <dir> &&`, and with an optional
// `2>&1`. A command that only mentions it (a commit message, an `echo`, a report written with `cat`)
// is not a test run, and extra arguments may run only part of the suite.
const runsTests = (cmd) => {
  if (testCommand === "") return false;
  const c = cmd
    .trim()
    .replace(/^cd\s+(?:"[^"]+"|'[^']+'|[^\s;&|]+)\s*&&\s*/, "")
    .replace(/\s+/g, " ");
  return c === testCommand || c === `${testCommand} 2>&1`;
};

// --- PostToolUse on Bash: the test command passed, remember for which code ---
if (input.hook_event_name === "PostToolUse" && tool === "Bash") {
  const r = input.tool_response;
  const code = r && typeof r === "object" ? r.exitCode ?? r.exit_code ?? r.returnCode ?? r.code : undefined;
  const failed = (r && typeof r === "object" && (r.interrupted === true || r.is_error === true)) || (typeof code === "number" && code !== 0);
  if (!failed && runsTests(String(args.command || ""))) {
    const tree = treeHash();
    if (tree) {
      try {
        writeFileSync(receiptFile, JSON.stringify({ tree, at: new Date().toISOString() }));
      } catch {}
    }
  }
  allow();
}

// --- PostToolUseFailure on Bash: the test command failed, so an earlier pass no longer counts ---
if (input.hook_event_name === "PostToolUseFailure") {
  if (tool === "Bash" && testCommand && String(args.command || "").replace(/\s+/g, " ").includes(testCommand)) {
    rmSync(receiptFile, { force: true });
  }
  allow();
}

// --- PostToolUse: remember the type of the work items just read or created ---
if (input.hook_event_name === "PostToolUse") {
  // The response is JSON, sometimes nested as an escaped string: flatten it to plain text.
  const text = JSON.stringify(input.tool_response ?? "").replace(/\\+/g, "");
  const pairs = [];
  // Each work item carries `"id": N` followed, before the next item, by its System.WorkItemType.
  const itemRe = /"id"\s*:\s*(\d+)\s*,\s*"rev"\s*:\s*\d+[\s\S]*?"System\.WorkItemType"\s*:\s*"([^"]+)"/g;
  for (const m of text.matchAll(itemRe)) pairs.push([m[1], m[2]]);
  if (pairs.length === 0) {
    // Fallback: one item, id from the request.
    const type = text.match(/"System\.WorkItemType"\s*:\s*"([^"]+)"/)?.[1] || args.workItemType;
    const id = args.id ?? text.match(/"id"\s*:\s*(\d+)/)?.[1];
    if (type && id != null) pairs.push([id, type]);
  }
  remember(pairs);

  // A single-item state change: the response is the item as the board left it.
  if (/wit_work_item_write$/.test(tool) && args.id != null) {
    const asked = statesWritten(args);
    const got = [...text.matchAll(/"System\.State"\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
    if (asked.length === 1 && got.length > 0 && !got.some((g) => g.toLowerCase() === asked[0].toLowerCase())) {
      block(`work item ${args.id} was asked to move to "${asked[0]}" but the board shows "${got[got.length - 1]}". Read it again (wit_work_item, action get) and tell the user: don't report this change as done.`);
    }
  }
  allow();
}

// Anything else that isn't PreToolUse (a failed tool call, for instance) is none of the guard's business.
if (input.hook_event_name && input.hook_event_name !== "PreToolUse") allow();

// --- PreToolUse: Bash ---
if (tool === "Bash") {
  const cmd = String(args.command || "");
  const writesToGit = /\bgit\s+(commit|merge|tag)\b|\bgh\s+pr\s+(create|edit|merge|comment)\b/.test(cmd);
  const closing = /\b(fix|fixes|fixed|close|closes|closed|resolve|resolves|resolved)[\s:]+AB#\d+/i;
  if (writesToGit && closing.test(cmd)) {
    block("remove the closing keyword before AB#<id> (write only `AB#<id>`). The merge must not close the story; only the PO closes it.");
  }
  if (testCommand && /\bgh\s+pr\s+create\b/.test(cmd)) {
    const tree = treeHash();
    if (tree) {
      let receipt = null;
      try {
        receipt = JSON.parse(readFileSync(receiptFile, "utf8"));
      } catch {}
      if (!receipt) {
        block(`run the tests before opening the pull request: \`${testCommand}\`, on its own (no \`;\`, pipes or \`|| true\`), and open the PR only if it passes.`);
      }
      if (receipt.tree !== tree) {
        block(`files changed since \`${testCommand}\` last passed (${receipt.at}). Run it again, on its own, and open the PR only if it passes.`);
      }
    }
  }
  allow();
}

// --- PreToolUse: work item writes ---
if (/azure-devops__wit_work_item_write$/.test(tool)) {
  const states = config.states || {};
  const guarded = new Map();
  for (const key of ["ready", "closed"]) {
    if (typeof states[key] === "string" && states[key]) guarded.set(states[key].toLowerCase(), key);
  }
  if (guarded.size === 0) allow();

  // The person's role, saved by `/ai-flow:setup`. Anything but a readable "po" counts as not the PO.
  let role = "";
  try {
    const file = process.env.AI_FLOW_USER_FILE || join(homedir(), ".claude", "ai-flow.user.json");
    role = String(JSON.parse(readFileSync(file, "utf8")).role || "").toLowerCase();
  } catch {}
  const readyName = String(states.ready || "").toLowerCase();
  if (role === "po" && guarded.get(readyName) === "ready") guarded.delete(readyName);
  if (guarded.size === 0) allow();

  // One entry per work item the call touches: update_batch carries several, each with its own id.
  const cache = readCache();
  const targets = Array.isArray(args.batchUpdates) && args.batchUpdates.length
    ? args.batchUpdates.map((u) => ({ id: u?.id, node: u }))
    : [{ id: args.id, node: args }];

  for (const { id, node } of targets) {
    // Type: given on create, remembered from an earlier read otherwise.
    const type = String(args.workItemType || cache[String(id)] || "").toLowerCase();
    if (type === taskType) continue;
    for (const value of statesWritten(node)) {
      const key = guarded.get(value.toLowerCase());
      if (!key) continue;
      if (!type) {
        block(`work item ${id ?? ""} would move to "${value}", but its type isn't known yet. Read it first (wit_work_item, action get) and retry: a Task is allowed, a story is not.`);
      }
      if (key === "ready") {
        block(`the agent can't move a ${type} to "${value}" (the flow's \`ready\` state) here. Only the PO does that: in Azure Boards, or with /ai-flow:assign on a machine set up with the PO role (/ai-flow:setup po). Tell the user.`);
      }
      block(`the agent can't move a ${type} to "${value}" (the flow's \`${key}\` state). Only the PO does that, in Azure Boards. Tell the user to move it there.`);
    }
  }
}
allow();
