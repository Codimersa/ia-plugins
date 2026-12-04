// Tests for guard.mjs. Each test runs the hook as Claude Code does: JSON on stdin, exit code out.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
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

// The person's own file (their role) lives in the home folder; tests point the guard at a throwaway one.
const userFile = () => join(cache, "ai-flow.user.json");
const asRole = (role) => writeFileSync(userFile(), JSON.stringify({ role }));

function run(input, { dir = repo, raw } = {}) {
  const r = spawnSync(process.execPath, [GUARD], {
    input: raw ?? JSON.stringify({ cwd: dir, ...input }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, AI_FLOW_GUARD_CACHE: cache, AI_FLOW_USER_FILE: userFile() },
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

// --- the board didn't keep the state that was asked for ---

const wrote = (id, asked, got) =>
  post(WRITE, { action: "update", id, updates: [{ op: "replace", path: "/fields/System.State", value: asked }] },
    JSON.stringify({ id, rev: 9, fields: { "System.WorkItemType": "Product Backlog Item", "System.State": got } }));

test("says so when the board shows another state after a change", () => {
  const r = wrote(10, "Ready for testing", "In Progress");
  assert.equal(r.code, 2);
  assert.match(r.err, /asked to move to "Ready for testing" but the board shows "In Progress"/);
});

test("stays quiet when the board kept the state, or the response doesn't show one", () => {
  assert.equal(wrote(10, "Ready for testing", "ready for testing").code, 0);
  const noState = post(WRITE, { action: "update", id: 10, updates: [{ path: "/fields/System.State", value: "In Progress" }] }, "ok");
  assert.equal(noState.code, 0);
});

test("doesn't compare states on a write that changed none", () => {
  const r = post(WRITE, { action: "update", id: 10, updates: [{ path: "/fields/System.Title", value: "x" }] },
    JSON.stringify({ id: 10, rev: 2, fields: { "System.WorkItemType": "Task", "System.State": "To Do" } }));
  assert.equal(r.code, 0);
});

// --- tests must pass on the current code before gh pr create ---

const PR = 'gh pr create --base main --title "AB#1 x" --body "AB#1"';
function gitRepo() {
  const g = (...a) => execFileSync("git", a, { cwd: repo, stdio: "ignore" });
  g("init", "-q", "-b", "main");
  g("config", "user.email", "t@example.com");
  g("config", "user.name", "t");
  writeFileSync(join(repo, ".claude", "ai-flow.json"), JSON.stringify({ ...CONFIG, testCommand: "npm test" }));
  writeFileSync(join(repo, "a.js"), "1\n");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
  return g;
}
const ran = (command, tool_response = { stdout: "ok", stderr: "", interrupted: false }) =>
  post("Bash", { command }, tool_response);
const failedRun = (command) =>
  run({ hook_event_name: "PostToolUseFailure", tool_name: "Bash", tool_input: { command }, error: "Exit code 1" });

test("blocks gh pr create until the test command has run", () => {
  gitRepo();
  const r = bash(PR);
  assert.equal(r.code, 2);
  assert.match(r.err, /run the tests before opening the pull request: `npm test`/);
});

test("allows gh pr create once the test command passed on this code", () => {
  gitRepo();
  ran("npm test");
  assert.equal(bash(PR).code, 0);
});

test("committing the tested code keeps the pass; changing a file doesn't", () => {
  const g = gitRepo();
  writeFileSync(join(repo, "b.js"), "new\n");
  ran("cd . && npm test 2>&1");
  g("add", "-A");
  g("commit", "-q", "-m", "AB#1 b");
  assert.equal(bash(PR).code, 0, "same files, now committed");
  writeFileSync(join(repo, "a.js"), "2\n");
  const r = bash(PR);
  assert.equal(r.code, 2);
  assert.match(r.err, /files changed since `npm test` last passed/);
});

test("an untracked new file also counts as a change", () => {
  gitRepo();
  ran("npm test");
  writeFileSync(join(repo, "c.js"), "x\n");
  assert.equal(bash(PR).code, 2);
});

test("doesn't count a run whose exit code is masked, or another command", () => {
  gitRepo();
  for (const cmd of ["npm test || true", "npm test | tail -5", "npm test; echo done", "npm run lint", "echo npm tes"]) {
    ran(cmd);
    assert.equal(bash(PR).code, 2, cmd);
  }
});

test("doesn't count a command that only mentions the test command", () => {
  gitRepo();
  for (const cmd of [
    'git commit -m "AB#1 make npm test pass"',
    'echo "npm test"',
    "cat > report.md <<'EOF'\nRan npm test: 3 pass\nEOF",
    "npm test -- --test-name-pattern=AC1",
    "cd src && npm test && echo ok",
  ]) {
    ran(cmd);
    assert.equal(bash(PR).code, 2, cmd);
  }
});

test("counts the test command with its errors sent to the output", () => {
  gitRepo();
  ran("npm test 2>&1");
  assert.equal(bash(PR).code, 0);
});

test("doesn't count an interrupted run", () => {
  gitRepo();
  ran("npm test", { stdout: "", stderr: "", interrupted: true });
  assert.equal(bash(PR).code, 2);
});

test("a failed run cancels an earlier pass on the same code", () => {
  gitRepo();
  ran("npm test");
  failedRun("npm test");
  assert.equal(bash(PR).code, 2);
});

test("the test gate is off without testCommand, and outside a git repo", () => {
  assert.equal(bash(PR).code, 0, "no testCommand");
  writeFileSync(join(repo, ".claude", "ai-flow.json"), JSON.stringify({ ...CONFIG, testCommand: "npm test" }));
  assert.equal(bash(PR).code, 0, "not a git repo");
});

test("the test gate leaves the dev's staging area alone", () => {
  const g = gitRepo();
  writeFileSync(join(repo, "staged.js"), "s\n");
  g("add", "staged.js");
  writeFileSync(join(repo, "unstaged.js"), "u\n");
  ran("npm test");
  bash(PR);
  const status = execFileSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" });
  assert.match(status, /^A  staged\.js$/m);
  assert.match(status, /^\?\? unstaged\.js$/m);
});

test("other gh pr commands aren't gated on tests", () => {
  gitRepo();
  assert.equal(bash("gh pr view 5 --json state").code, 0);
  assert.equal(bash('gh pr comment 5 --body "AB#1 ready"').code, 0);
});

// --- update_batch: each entry is judged by its own work item ---

const batch = (...pairs) =>
  pre(WRITE, { action: "update_batch", batchUpdates: pairs.map(([id, value]) => ({ id, op: "Replace", path: "/fields/System.State", value })) });

test("a batch that closes known Tasks is allowed", () => {
  sawItem(20, "Task");
  sawItem(21, "Task");
  assert.equal(batch([20, "Done"], [21, "Done"]).code, 0);
});

test("a batch is blocked by the one story in it, named by id", () => {
  sawItem(20, "Task");
  sawItem(10, "Product Backlog Item");
  const r = batch([20, "Done"], [10, "Done"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Only the PO/);
});

test("a batch with an item it hasn't seen asks to read that item", () => {
  sawItem(20, "Task");
  const r = batch([20, "Done"], [77, "Done"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /work item 77 .*Read it first/);
});

test("a batch that moves a story to pending acceptance and closes its Task is allowed", () => {
  sawItem(20, "Task");
  sawItem(10, "Product Backlog Item");
  assert.equal(batch([20, "Done"], [10, "Ready for testing"]).code, 0);
});

test("remembers types from the escaped body an add_child or batch call returns", () => {
  const body = JSON.stringify({ id: 60, rev: 1, fields: { "System.WorkItemType": "Task", "System.State": "To Do" } });
  post(WRITE, { action: "add_child", parentId: 10, workItemType: "Task" }, [{ type: "text", text: JSON.stringify({ count: 1, value: [{ code: 200, body }] }) }]);
  assert.equal(setState(60, "Done").code, 0);
});

// --- finding the repo ---

test("finds the repo from a subfolder", () => {
  const sub = join(repo, "src", "deep");
  mkdirSync(sub, { recursive: true });
  const r = run({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: 'git commit -m "Fixes AB#1"' }, cwd: sub });
  assert.equal(r.code, 2);
});

test("a session opened in the parent folder is still guarded when the command starts with cd <repo>", () => {
  const parent = mkdtempSync(join(tmpdir(), "guard-parent-"));
  try {
    for (const cd of [`cd ${repo} &&`, `cd "${repo}" &&`, `cd '${repo}';`]) {
      const r = bash(`${cd} git commit -m "Fixes AB#1"`, { dir: parent });
      assert.equal(r.code, 2, cd);
    }
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("the call's folder wins over the session's project folder", () => {
  const parent = mkdtempSync(join(tmpdir(), "guard-parent-"));
  try {
    const r = spawnSync(process.execPath, [GUARD], {
      input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: 'git commit -m "Fixes AB#1"' }, cwd: repo }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: parent, AI_FLOW_GUARD_CACHE: cache },
      encoding: "utf8",
    });
    assert.equal(r.status, 2);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("the test gate works through cd <repo>, for the tests and for the PR", () => {
  const parent = mkdtempSync(join(tmpdir(), "guard-parent-"));
  try {
    writeFileSync(join(repo, ".claude", "ai-flow.json"), JSON.stringify({ ...CONFIG, testCommand: "npm test" }));
    execFileSync("git", ["init", "-q"], { cwd: repo });
    writeFileSync(join(repo, "a.txt"), "1");
    assert.equal(bash(`cd ${repo} && gh pr create --title "AB#1 x"`, { dir: parent }).code, 2);
    run({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: `cd ${repo} && npm test` }, tool_response: { stdout: "ok" } }, { dir: parent });
    assert.equal(bash(`cd ${repo} && gh pr create --title "AB#1 x"`, { dir: parent }).code, 0);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("a folder with no ai-flow repo above it is left alone", () => {
  const other = mkdtempSync(join(tmpdir(), "guard-other-"));
  try {
    assert.equal(bash('git commit -m "Fixes AB#1"', { dir: other }).code, 0);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

// --- the PO's own machine: releasing a story to the devs ---

test("with the PO role, a story can move to ready", () => {
  asRole("po");
  sawItem(31, "Product Backlog Item");
  assert.equal(setState(31, "Ready").code, 0);
  assert.equal(setState(31, "ready").code, 0);
});

test("with the PO role, closing a story is still blocked", () => {
  asRole("po");
  sawItem(31, "Product Backlog Item");
  const r = setState(31, "Done");
  assert.equal(r.code, 2);
  assert.match(r.err, /Only the PO does that, in Azure Boards/);
});

test("with the PO role, a batch that readies one story and closes another is blocked by the second", () => {
  asRole("po");
  sawItem(31, "Product Backlog Item");
  sawItem(32, "Product Backlog Item");
  const r = pre(WRITE, {
    action: "update_batch",
    batchUpdates: [
      { id: 31, updates: [{ op: "add", path: "/fields/System.State", value: "Ready" }] },
      { id: 32, updates: [{ op: "add", path: "/fields/System.State", value: "Done" }] },
    ],
  });
  assert.equal(r.code, 2);
  assert.match(r.err, /"Done"/);
});

test("any other role, no role, or a broken file keeps ready blocked, and says who can", () => {
  sawItem(31, "Product Backlog Item");
  for (const role of ["dev", "lead", "", 7]) {
    asRole(role);
    const r = setState(31, "Ready");
    assert.equal(r.code, 2, String(role));
    assert.match(r.err, /assign/);
  }
  writeFileSync(userFile(), "{ not json");
  assert.equal(setState(31, "Ready").code, 2);
  rmSync(userFile());
  assert.equal(setState(31, "Ready").code, 2);
});
