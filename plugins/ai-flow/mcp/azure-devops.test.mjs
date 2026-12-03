import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchPlan, PACKAGE, ORGANIZATION, DOMAINS } from "./azure-devops.mjs";

const base = ["-y", PACKAGE, ORGANIZATION, "-d", ...DOMAINS];

test("on macOS it runs npx directly, with the browser sign-in", () => {
  assert.deepEqual(launchPlan("darwin", {}), { command: "npx", args: base, shell: false, notes: [] });
});

test("on Windows it runs npx.cmd through the shell", () => {
  assert.deepEqual(launchPlan("win32", {}), { command: "npx.cmd", args: base, shell: true, notes: [] });
});

test("on Linux with a display it runs npx directly, with the browser sign-in", () => {
  assert.deepEqual(launchPlan("linux", { DISPLAY: ":0" }), { command: "npx", args: base, shell: false, notes: [] });
  assert.deepEqual(launchPlan("linux", { WAYLAND_DISPLAY: "wayland-0" }).args, base);
});

test("on Linux without a display it signs in with the Azure CLI and says so", () => {
  const plan = launchPlan("linux", {});
  assert.deepEqual(plan.args, [...base, "-a", "azcli"]);
  assert.match(plan.notes[0], /az login/);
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
