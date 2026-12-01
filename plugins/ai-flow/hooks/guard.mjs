#!/usr/bin/env node
// ai-flow guard. Only active in repos that have .claude/ai-flow.json.
//
// PreToolUse blocks the agent from:
//   1. moving a story (any work item that isn't a Task) to the configured `ready` or `closed`
//      state: only the PO does that, in Boards;
//   2. writing closing keywords before AB#<id> in a commit or pull request
//      (the Azure Boards GitHub app would try to close the story).
//
// Tasks are the dev's to close, and a Task state can share its name with a story state
// ("Done"). The update call doesn't say the item's type, so PostToolUse remembers the type
// of every work item the agent reads or creates, and PreToolUse looks it up. An item whose
// type isn't known yet is treated as a story: read it first.
//
// Exit code 2 blocks the tool call and shows stderr to the agent. Any error here allows the call.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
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

const dir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
let config;
try {
  config = JSON.parse(readFileSync(join(dir, ".claude", "ai-flow.json"), "utf8"));
} catch {
  allow(); // not an ai-flow repo
}

const tool = input.tool_name || "";
const args = input.tool_input || {};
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
  allow();
}

// --- PreToolUse: Bash ---
if (tool === "Bash") {
  const cmd = String(args.command || "");
  const writesToGit = /\bgit\s+(commit|merge|tag)\b|\bgh\s+pr\s+(create|edit|merge|comment)\b/.test(cmd);
  const closing = /\b(fix|fixes|fixed|close|closes|closed|resolve|resolves|resolved)[\s:]+AB#\d+/i;
  if (writesToGit && closing.test(cmd)) {
    block("remove the closing keyword before AB#<id> (write only `AB#<id>`). The merge must not close the story; only the PO closes it.");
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

  // Type: given on create, remembered from an earlier read otherwise.
  const type = String(args.workItemType || readCache()[String(args.id)] || "").toLowerCase();
  if (type === taskType) allow();

  // Collect every value written to System.State, whatever the shape:
  // {path: "/fields/System.State", value}, {name: "System.State", value}, {"System.State": value}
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
  walk(args);

  for (const value of found) {
    const key = guarded.get(value.toLowerCase());
    if (!key) continue;
    if (!type) {
      block(`work item ${args.id ?? ""} would move to "${value}", but its type isn't known yet. Read it first (wit_work_item, action get) and retry: a Task is allowed, a story is not.`);
    }
    block(`the agent can't move a ${type} to "${value}" (the flow's \`${key}\` state). Only the PO does that, in Azure Boards. Tell the user to move it there.`);
  }
}
allow();
