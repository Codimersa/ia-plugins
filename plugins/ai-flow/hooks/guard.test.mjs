// Tests for guard.mjs. Each test runs the hook as Claude Code does: JSON on stdin, exit code out.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const GUARD = fileURLToPath(new URL("./guard.mjs", import.meta.url));
const WRITE = "mcp__plugin_ai-flow_azure-devops__wit_work_item_write";
const READ = "mcp__plugin_ai-flow_azure-devops__wit_work_item";
const CONFIG = {
  workItemTypes: { story: "Product Backlog Item", bug: "Bug", task: "Task" },
  states: { draft: "New", ready: "Ready", inProgress: "In Progress", pendingAcceptance: "Ready for testing", closed: "Done" },
};

let repo, cache;
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "guard-repo-"));
  cache = mkdtempSync(join(tmpdir(), "guard-cache-"));
  mkdirSync(join(repo, ".claude"));
  writeFileSync(join(repo, ".claude", "ai-flow.json"), JSON.stringify(CONFIG));
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(cache, { recursive: true, force: true });
});

function run(input, { dir = repo, raw } = {}) {
  const r = spawnSync(process.execPath, [GUARD], {
    input: raw ?? JSON.stringify({ cwd: dir, ...input }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, AI_FLOW_GUARD_CACHE: cache },
    encoding: "utf8",
  });
  return { code: r.status, err: r.stderr };
}
const pre = (tool_name, tool_input, opts) => run({ hook_event_name: "PreToolUse", tool_name, tool_input }, opts);
const post = (tool_name, tool_input, tool_response) =>
  run({ hook_event_name: "PostToolUse", tool_name, tool_input, tool_response });
const bash = (command, opts) => pre("Bash", { command }, opts);
const setState = (id, value) =>
  pre(WRITE, { action: "update", id, updates: [{ op: "add", path: "/fields/System.State", value }] });
const sawItem = (id, type) =>
  post(READ, { action: "get", id }, JSON.stringify({ id, rev: 3, fields: { "System.WorkItemType": type } }));

// --- closing keywords in git and gh ---

test("blocks a commit that says Fixes AB#", () => {
  const r = bash('git commit -m "Add export. Fixes AB#123"');
  assert.equal(r.code, 2);
  assert.match(r.err, /closing keyword/);
});

test("blocks every closing keyword, in any case, with a colon or a space", () => {
  for (const k of ["fix", "Fixed", "close", "Closes", "CLOSED", "resolve", "Resolves", "resolved"]) {
    assert.equal(bash(`git commit -m "${k} AB#7"`).code, 2, k);
    assert.equal(bash(`git commit -m "${k}: AB#7"`).code, 2, `${k}:`);
  }
});

test("blocks closing keywords in gh pr create, edit, merge and comment", () => {
  for (const sub of ["create --title x --body", "edit 5 --body", "merge 5 --body", "comment 5 --body"]) {
    assert.equal(bash(`gh pr ${sub} "Closes AB#12"`).code, 2, sub);
  }
});

test("allows a commit and a PR that only mention AB#", () => {
  assert.equal(bash('git commit -m "AB#123 add export"').code, 0);
  assert.equal(bash('gh pr create --title "AB#123 export" --body "Story: AB#123"').code, 0);
});

test("allows closing keywords that aren't next to AB#", () => {
  assert.equal(bash('git commit -m "Fix the date parser (AB#123)"').code, 0);
  assert.equal(bash('git commit -m "Fixes #45"').code, 0);
});

test("ignores commands that don't write to git or a PR", () => {
  assert.equal(bash('grep -r "Fixes AB#1" docs/').code, 0);
  assert.equal(bash('echo "Closes AB#9"').code, 0);
});

// --- story states ---

test("blocks moving a story to ready or closed", () => {
  sawItem(10, "Product Backlog Item");
  for (const state of ["Ready", "Done"]) {
    const r = setState(10, state);
    assert.equal(r.code, 2, state);
    assert.match(r.err, /Only the PO/);
  }
});

test("blocks a bug the same way as a story", () => {
  sawItem(11, "Bug");
  assert.equal(setState(11, "Done").code, 2);
});

test("compares state names without caring about case", () => {
  sawItem(10, "Product Backlog Item");
  assert.equal(setState(10, "done").code, 2);
});

test("allows the states the dev owns: in progress and pending acceptance", () => {
  sawItem(10, "Product Backlog Item");
  assert.equal(setState(10, "In Progress").code, 0);
  assert.equal(setState(10, "Ready for testing").code, 0);
});

test("allows closing a Task, even though Done is also the story's closed state", () => {
  sawItem(20, "Task");
  assert.equal(setState(20, "Done").code, 0);
});

test("blocks a guarded state on an item it hasn't seen, and asks to read it first", () => {
  const r = setState(99, "Done");
  assert.equal(r.code, 2);
  assert.match(r.err, /Read it first/);
});

test("allows other fields on an item it hasn't seen", () => {
  const r = pre(WRITE, { action: "update", id: 99, updates: [{ op: "add", path: "/fields/System.Title", value: "Done" }] });
  assert.equal(r.code, 0);
});

test("on create, uses the type in the call", () => {
  const fields = [{ name: "System.State", value: "Ready" }];
  assert.equal(pre(WRITE, { action: "create", workItemType: "Product Backlog Item", fields }).code, 2);
  assert.equal(pre(WRITE, { action: "create", workItemType: "Task", fields: [{ name: "System.State", value: "Done" }] }).code, 0);
});

test("finds the state in every shape the call can take", () => {
  sawItem(10, "Product Backlog Item");
  const shapes = [
    { updates: [{ op: "replace", path: "/fields/System.State", value: "Done" }] },
    { fields: [{ name: "System.State", value: "Done" }] },
    { fields: { "System.State": "Done" } },
    { updates: [{ id: 10, changes: [{ path: "/fields/System.State", value: "Done" }] }] },
  ];
  for (const shape of shapes) {
    assert.equal(pre(WRITE, { action: "update", id: 10, ...shape }).code, 2, JSON.stringify(shape));
  }
});

test("works with the tool name a repo's own .mcp.json gives", () => {
  sawItem(10, "Product Backlog Item");
  const r = pre("mcp__azure-devops__wit_work_item_write", { action: "update", id: 10, fields: { "System.State": "Done" } });
  assert.equal(r.code, 2);
});

// --- remembering types (PostToolUse) ---

test("remembers every item of a batch read", () => {
  const response = JSON.stringify([
    { id: 30, rev: 1, fields: { "System.WorkItemType": "Task" } },
    { id: 31, rev: 4, fields: { "System.WorkItemType": "Product Backlog Item" } },
  ]);
  post(READ, { action: "get_batch", ids: [30, 31] }, response);
  assert.equal(setState(30, "Done").code, 0);
  assert.equal(setState(31, "Done").code, 2);
});

test("remembers the type when the response arrives as text inside a content list", () => {
  const text = JSON.stringify({ id: 40, rev: 2, fields: { "System.WorkItemType": "Task" } });
  post(READ, { action: "get", id: 40 }, [{ type: "text", text }]);
  assert.equal(setState(40, "Done").code, 0);
});

test("remembers a Task it has just created", () => {
  post(WRITE, { action: "add_child", workItemType: "Task" }, JSON.stringify({ id: 50, rev: 1, fields: { "System.WorkItemType": "Task" } }));
  assert.equal(setState(50, "Done").code, 0);
});

test("PostToolUse never blocks", () => {
  assert.equal(sawItem(10, "Product Backlog Item").code, 0);
  assert.equal(post(READ, { action: "get", id: 1 }, "not json at all").code, 0);
});

// --- when the guard stays out of the way ---

test("does nothing in a repo without .claude/ai-flow.json", () => {
  const other = mkdtempSync(join(tmpdir(), "guard-other-"));
  try {
    assert.equal(bash('git commit -m "Fixes AB#1"', { dir: other }).code, 0);
    assert.equal(pre(WRITE, { id: 1, fields: { "System.State": "Done" } }, { dir: other }).code, 0);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

test("allows state changes while the config has no states yet", () => {
  writeFileSync(join(repo, ".claude", "ai-flow.json"), JSON.stringify({ project: "", states: {} }));
  assert.equal(setState(99, "Done").code, 0);
});

test("allows the call when its own input can't be read", () => {
  assert.equal(run({}, { raw: "{ not json" }).code, 0);
  writeFileSync(join(repo, ".claude", "ai-flow.json"), "{ broken");
  assert.equal(bash('git commit -m "Fixes AB#1"').code, 0);
});
