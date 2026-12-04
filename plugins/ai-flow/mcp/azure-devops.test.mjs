import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { launchPlan, azCliReady, PACKAGE, ORGANIZATION, DOMAINS } from "./azure-devops.mjs";

const base = ["-y", PACKAGE, ORGANIZATION, "-d", ...DOMAINS];

const plan = (...a) => {
  const { notes, ...rest } = launchPlan(...a);
  return rest;
};

test("on macOS it runs npx directly, with the browser sign-in", () => {
  assert.deepEqual(plan("darwin", {}), { command: "npx", args: base, shell: false });
});

test("on Windows it runs npx.cmd through the shell", () => {
  assert.deepEqual(plan("win32", {}), { command: "npx.cmd", args: base, shell: true });
});

test("on Linux with a display it runs npx directly, with the browser sign-in", () => {
  assert.deepEqual(plan("linux", { DISPLAY: ":0" }), { command: "npx", args: base, shell: false });
  assert.deepEqual(launchPlan("linux", { WAYLAND_DISPLAY: "wayland-0" }).args, base);
});

test("the browser sign-in says how to stop being asked on every start", () => {
  assert.match(launchPlan("darwin", {}).notes[0], /az login --allow-no-subscriptions/);
});

test("with an Azure CLI session it uses that session on every platform, and says so", () => {
  for (const platform of ["darwin", "win32", "linux"]) {
    const p = launchPlan(platform, { DISPLAY: ":0" }, () => true);
    assert.deepEqual(p.args, [...base, "-a", "azcli"], platform);
    assert.match(p.notes[0], /Azure CLI session/);
  }
});

test("AI_FLOW_ADO_AUTH wins over the Azure CLI session, and the CLI isn't even asked", () => {
  let asked = 0;
  const p = launchPlan("darwin", { AI_FLOW_ADO_AUTH: "interactive" }, () => (asked++, true));
  assert.deepEqual(p.args, [...base, "-a", "interactive"]);
  assert.equal(asked, 0);
});

// A stand-in for the Azure CLI on PATH. Skipped on Windows, where it would have to be a batch file.
const fakeAz = (script) => {
  const dir = mkdtempSync(join(tmpdir(), "ai-flow-az-"));
  writeFileSync(join(dir, "az"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(dir, "az"), 0o755);
  return { PATH: dir + delimiter + process.env.PATH };
};
const unix = { skip: process.platform === "win32" };

test("azCliReady is true when az can get an Azure DevOps token", unix, () => {
  const env = fakeAz('[ "$1 $2 $3 $4" = "account get-access-token --resource 499b84ac-1321-427f-aa17-267ca6975798" ] && echo 2026-12-04');
  assert.equal(azCliReady(process.platform, env), true);
});

test("azCliReady is false when az has no session, prints nothing, or isn't installed", unix, () => {
  assert.equal(azCliReady(process.platform, fakeAz("echo 'Please run az login' >&2; exit 1")), false);
  assert.equal(azCliReady(process.platform, fakeAz("exit 0")), false);
  assert.equal(azCliReady(process.platform, { PATH: mkdtempSync(join(tmpdir(), "ai-flow-empty-")) }), false);
});

test("azCliReady asks for the tenant in AI_FLOW_ADO_TENANT", unix, () => {
  const env = fakeAz('case "$*" in *"--tenant contoso.com"*) echo 2026-12-04;; *) exit 1;; esac');
  assert.equal(azCliReady(process.platform, { ...env, AI_FLOW_ADO_TENANT: "contoso.com" }), true);
  assert.equal(azCliReady(process.platform, env), false);
});

test("on Linux without a display it signs in with the Azure CLI and says so", () => {
  const headless = launchPlan("linux", {});
  assert.deepEqual(headless.args, [...base, "-a", "azcli"]);
  assert.match(headless.notes[0], /az login --allow-no-subscriptions/);
});

test("AI_FLOW_ADO_AUTH chooses the sign-in on any platform, and wins over the Linux default", () => {
  assert.deepEqual(launchPlan("win32", { AI_FLOW_ADO_AUTH: "azcli" }).args, [...base, "-a", "azcli"]);
  assert.deepEqual(launchPlan("darwin", { AI_FLOW_ADO_AUTH: " PAT " }).args, [...base, "-a", "pat"]);
  const headless = launchPlan("linux", { AI_FLOW_ADO_AUTH: "interactive" });
  assert.deepEqual(headless.args, [...base, "-a", "interactive"]);
  assert.deepEqual(headless.notes, []);
});

test("an unknown AI_FLOW_ADO_AUTH is an error that names the variable", () => {
  assert.match(launchPlan("linux", { AI_FLOW_ADO_AUTH: "browser" }).error, /AI_FLOW_ADO_AUTH/);
});

test("AI_FLOW_ADO_TENANT is passed on, and rejected if it could break a command line", () => {
  assert.deepEqual(launchPlan("darwin", { AI_FLOW_ADO_TENANT: "contoso.onmicrosoft.com" }).args, [
    ...base,
    "-t",
    "contoso.onmicrosoft.com",
  ]);
  assert.match(launchPlan("win32", { AI_FLOW_ADO_TENANT: "x & calc" }).error, /AI_FLOW_ADO_TENANT/);
});

test("no argument needs quoting when it goes through the Windows shell", () => {
  for (const arg of launchPlan("win32", { AI_FLOW_ADO_AUTH: "azcli", AI_FLOW_ADO_TENANT: "a-b.c" }).args) {
    assert.match(arg, /^[A-Za-z0-9@./-]+$/);
  }
});

test("plugin.json starts the server with node and this launcher", () => {
  const plugin = JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8"));
  assert.deepEqual(plugin.mcpServers["azure-devops"], {
    command: "node",
    args: ["${CLAUDE_PLUGIN_ROOT}/mcp/azure-devops.mjs"],
  });
});
