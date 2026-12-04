#!/usr/bin/env node
// Starts the Azure DevOps MCP the same way on macOS, Linux and Windows.
//
// Why a launcher instead of `"command": "npx"` in plugin.json:
//   - On Windows `npx` is `npx.cmd`, a batch file. A program can't start a batch file directly, so the
//     server never came up. `node` is a real executable on every platform, and from here the batch file
//     is started through the shell.
//   - The server's own sign-in opens a browser every time it starts, because it keeps the token only in
//     memory. The Azure CLI keeps its session on disk, so when `az` is installed and signed in
//     (`az login --allow-no-subscriptions`, once), that session is used and no browser opens. Plain
//     `az login` drops the session of an account with no Azure subscriptions, which is the usual case here.
//   - On a Linux machine with no display (SSH, a container, CI) there is no browser at all, so the Azure
//     CLI session is the only choice.
//
// Settings, all optional, read from the environment:
//   AI_FLOW_ADO_AUTH    interactive | azcli | env | envvar | pat   (how to sign in)
//   AI_FLOW_ADO_TENANT  Azure tenant ID, for accounts that belong to several tenants
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ORGANIZATION = "codimersa";
// Pinned: to upgrade, change the version here and test the three skills.
export const PACKAGE = "@azure-devops/mcp@2.11.1";
export const DOMAINS = ["core", "work", "work-items", "wiki", "search"];
export const AUTH_TYPES = ["interactive", "azcli", "env", "envvar", "pat"];

// Azure DevOps' application ID: the resource a token must be for.
const ADO_RESOURCE = "499b84ac-1321-427f-aa17-267ca6975798";

// True when the Azure CLI is installed and its session can get an Azure DevOps token right now.
// Asks only for the expiry date, so the token itself never reaches this process's output.
export function azCliReady(platform, env) {
  const tenant = (env.AI_FLOW_ADO_TENANT || "").trim();
  if (tenant && !/^[A-Za-z0-9.-]+$/.test(tenant)) return false;
  const args = ["account", "get-access-token", "--resource", ADO_RESOURCE, "--query", "expiresOn", "--output", "tsv"];
  if (tenant) args.push("--tenant", tenant);
  const windows = platform === "win32";
  try {
    const r = spawnSync(windows ? "az.cmd" : "az", args, {
      env,
      shell: windows,
      windowsHide: true,
      timeout: 15000,
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
    });
    return r.status === 0 && r.stdout.trim() !== "";
  } catch {
    return false;
  }
}

// Decides what to run. Pure, so it can be tested for every platform from any platform.
// `azReady` is a function so the Azure CLI is asked only when the answer matters.
export function launchPlan(platform, env, azReady = () => false) {
  const args = ["-y", PACKAGE, ORGANIZATION, "-d", ...DOMAINS];
  const notes = [];

  let auth = (env.AI_FLOW_ADO_AUTH || "").trim().toLowerCase();
  if (auth && !AUTH_TYPES.includes(auth)) {
    return { error: `AI_FLOW_ADO_AUTH must be one of: ${AUTH_TYPES.join(", ")}.` };
  }
  if (!auth) {
    if (azReady()) {
      auth = "azcli";
      notes.push("using the Azure CLI session (no browser sign-in). Set AI_FLOW_ADO_AUTH=interactive to sign in with the browser instead.");
    } else if (platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY) {
      // No display on Linux means no browser to sign in with.
      auth = "azcli";
      notes.push("no display found and no Azure CLI session: run `az login --allow-no-subscriptions` and restart Claude Code, or set AI_FLOW_ADO_AUTH.");
    } else {
      notes.push("signing in with the browser. To stop being asked on every start, install the Azure CLI, run `az login --allow-no-subscriptions` once and restart Claude Code.");
    }
  }
  if (auth) args.push("-a", auth);

  const tenant = (env.AI_FLOW_ADO_TENANT || "").trim();
  if (tenant) {
    // The tenant ends up on a shell command line on Windows: accept only what a tenant ID or domain can contain.
    if (!/^[A-Za-z0-9.-]+$/.test(tenant)) {
      return { error: "AI_FLOW_ADO_TENANT must be a tenant ID or domain (letters, digits, dots and hyphens)." };
    }
    args.push("-t", tenant);
  }

  const windows = platform === "win32";
  return { command: windows ? "npx.cmd" : "npx", args, shell: windows, notes };
}

// Everything written here goes to stderr: stdout belongs to the MCP protocol.
const say = (text) => process.stderr.write(`ai-flow azure-devops: ${text}\n`);

function main() {
  const plan = launchPlan(process.platform, process.env, () => azCliReady(process.platform, process.env));
  if (plan.error) {
    say(plan.error);
    process.exit(2);
  }
  plan.notes.forEach(say);

  const child = spawn(plan.command, plan.args, { stdio: "inherit", shell: plan.shell, windowsHide: true });
  child.on("error", (error) => {
    say(
      error.code === "ENOENT"
        ? "`npx` was not found. Install Node.js 20 or later (it includes npx) and restart Claude Code."
        : `could not start the server: ${error.message}`,
    );
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => child.kill(signal));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
