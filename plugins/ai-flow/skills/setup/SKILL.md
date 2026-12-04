---
name: setup
description: Sets up the AI flow in the current repo. Creates .claude/ai-flow.json (Azure Boards project, states, dev tool), initializes BMAD, declares the repo's plugins, and checks the Azure DevOps MCP, BMAD, Superpowers or Spec Kit, gh and the GitHub checks. Use when someone says "set up the flow", "switch to spec kit / superpowers", or when create-epic or take-task can't find the configuration.
argument-hint: "[superpowers | spec-kit]"
---

# Set up the AI flow in this repo

Talk to the user in their language (the team works in Spanish). Ask questions with the question tool (AskUserQuestion), in one short batch, not one at a time.

**Azure DevOps tool names.** This plugin ships the Azure DevOps MCP, so its tools are named `mcp__plugin_ai-flow_azure-devops__<tool>`. If the repo also configures it in `.mcp.json`, they appear as `mcp__azure-devops__<tool>`. Below they are written as `mcp__azure-devops__<tool>`: use whichever prefix is available, with the same tool name and parameters.

This plugin is the only interface to the flow: users should never have to run `/bmad setup`, `specify init` or edit config files by hand.

## 1. Read what already exists

- `.claude/ai-flow.json`: the team configuration, committed to the repo.
- `.claude/ai-flow.local.json`: a dev's personal preference, **not** committed. It may only contain `devTool`.
- The template is `${CLAUDE_PLUGIN_ROOT}/references/config-example.json`.

If the current folder is not a git repo, say so and offer to create one (`git init -b main`) before continuing.

If `$ARGUMENTS` is `superpowers` or `spec-kit` **and** `.claude/ai-flow.json` already exists, the user only wants to switch tools. Ask whether the change is for the whole team (`ai-flow.json`) or only for them (`ai-flow.local.json`), save it, check the tool (step 5) and stop. If there is no configuration yet, run the full setup and use that value as `devTool`.

## 2. Complete the team configuration

If `.claude/ai-flow.json` is missing, create it from the template. If it exists but is incomplete (the `codimersa-ia` CLI writes it without the board's data: empty `project`, `workItemTypes.story`, `states`, `taskStates` or `wiki.name`), keep what it has and do only the steps below whose values are missing:

1. **Project**: call `mcp__azure-devops__core_list_projects` and ask which one to use. If the MCP doesn't respond, go to step 5.
2. **Repository and base branch**: infer them from `git remote get-url origin` (must be a github.com remote) and `git symbolic-ref refs/remotes/origin/HEAD`; confirm with the user. If there is no remote yet, leave `repository` empty and flag it in the summary.
3. **Work item types**: detect the process. Call `mcp__azure-devops__wit_backlog`, action `list`, and read the types of the `Microsoft.RequirementCategory` level: `Product Backlog Item` (Scrum), `User Story` (Agile) or `Issue` (Basic). Save it as `workItemTypes.story`; `workItemTypes.task` is `Task`. **Bugs:** if the project has a `Bug` type, ask whether devs will take bugs with this flow. If yes, read its states (`get_type`): it must have the same `ready`, `inProgress`, `pendingAcceptance` and `closed` states as the story type. If it does, save `workItemTypes.bug` = `Bug`; if not, leave it empty and say which states are missing on Bug (the PO adds them in the process, same as for stories).
4. **States**: read the real states of both types with `mcp__azure-devops__wit_work_item`, action `get_type`, and map them to the keys `draft`, `ready`, `inProgress`, `blocked` (optional), `pendingAcceptance`, `closed` and, for tasks, `taskStates.todo`, `taskStates.inProgress`, `taskStates.done`. Confirm the mapping with the user. Names must match exactly. If the story type lacks a state the flow needs (usually `ready` and `pendingAcceptance`), say so and point to `docs/azure-boards-github-setup.md`; don't save a state that doesn't exist.
5. **Tasks**: ask whether `take-task` should create child Tasks from the approved plan (`createTasks`, default `true`).
6. **Wiki**: call `mcp__azure-devops__wiki`, action `list_wikis`, with the project. If there is a project wiki (`type` `projectWiki`), save its `name` in `wiki.name` and confirm `wiki.ideasPath` (`/Ideas`) and `wiki.epicsPath` (`/Epicas`). If there is none, leave `wiki.name` empty and say how to create it: *Overview → Wiki → Create project wiki* (the MCP can't create it). Without a wiki the flow still works; documents stay in `_bmad-output/`.
7. **Dev tool**: `superpowers` or `spec-kit`.
8. **Contract and rules**: if the `contract` file doesn't exist, offer to copy the default (`${CLAUDE_PLUGIN_ROOT}/references/story-contract.md`) to that path. If the `rules` file doesn't exist, offer to copy the template (`${CLAUDE_PLUGIN_ROOT}/references/engineering-rules-template.md`) to that path as a starting point. Don't fill it in: the team writes the rules (stack, architecture, tests, migrations). Until the `TODO` markers are gone, say in the summary that the rules are incomplete.
9. **Test command** (`testCommand`): the one command that runs the repo's whole test suite and exits non-zero when a test fails (e.g. `npm test`, `uv run pytest`). Propose the one in the rules file's Commands table, or the one you can see in the repo (`package.json` scripts, `Makefile`, `pyproject.toml`), and confirm it with the user. With it set, the plugin's guard blocks `gh pr create` until that command has passed on the current code. Leave it empty if the repo has no tests yet, and say in the summary that the PR isn't gated on tests.

Add `.claude/ai-flow.local.json` and `.claude/settings.local.json` to `.gitignore` if missing. If the dev tool is `superpowers`, add `docs/superpowers/` and `.superpowers/` too: plans and execution notes are each dev's working files, not part of the PR.

## 3. Initialize BMAD in the repo

If `_bmad/` doesn't exist at the repo root and the BMAD skills are available:

1. Check that `uv` exists (`command -v uv`). BMAD needs it; if missing, say it's installed with `brew install uv` and skip this step.
2. Invoke the `bmad-core-tools:bmad` skill with the argument `setup`. When it shows its configuration questions, propose these answers for the flow:
   - **Communication and document language:** Spanish.
   - **Output folder (`core.output_folder`):** `_bmad-output` at the repo root. These are drafts; Azure Boards is the source of truth.
   - **Artifact destinations (`artifact_destinations`):** none. Publishing to Boards is done by `create-epic`; there must not be two paths.
   - **Knowledge sources (`knowledge_sources`):** the `azure-devops` MCP, read only (`mode` = `ask`), so agents can look up existing work items. Add the ADR folder too, if the repo has one.
   - **Everything else:** BMAD's defaults.
3. BMAD requires the user to confirm its answers. Never accept them on the user's behalf: show them in one summary and wait for a "yes".
4. If BMAD offers a tour at the end, skip it and continue with this flow.

If `_bmad/` already exists, don't reconfigure it; just report its status in step 5.

## 4. Declare the repo's plugins

So that everyone who opens the repo gets the same plugins, create or complete `.claude/settings.json` (if it exists, merge keys without removing anything):

```json
{
  "extraKnownMarketplaces": {
    "bmad": { "source": { "source": "github", "repo": "bmad-code-org/bmad-plugins" } },
    "codimersa": { "source": { "source": "github", "repo": "Codimersa/ia-plugins" } }
  },
  "enabledPlugins": {
    "ai-flow@codimersa": true,
    "bmad-core-tools@bmad": true,
    "bmad-method@bmad": true,
    "superpowers@claude-plugins-official": true
  }
}
```

- Include `superpowers@...` only if `devTool` is `superpowers`.
- Always include the `codimersa` marketplace and `ai-flow@codimersa`, even if this machine has the marketplace as a local folder: the repo's settings are for the whole team. The repo is private, so each person needs read access to `Codimersa/ia-plugins`.

Also offer to add the flow's GitHub check: copy `${CLAUDE_PLUGIN_ROOT}/references/ai-flow-checks.yml` to `.github/workflows/ai-flow-checks.yml` if it doesn't exist.

## 4b. Code graph (optional)

The flow can use a graph of the repo's code, built with Graphify, so planning starts from the real modules and their callers. Skip this step if the repo has no code yet.

- **Graphify isn't installed** (`command -v graphify` fails): say it's optional and how to get it (`uv tool install graphifyy`, each dev on their machine). Don't install it yourself.
- **Installed, no graph** (`<graph>/graph.json` missing): offer to build it with `graphify extract . --code-only`. It parses the code locally: no API key, nothing leaves the machine, seconds to a couple of minutes. Report the nodes and files it found.
- **Installed, graph exists**: run `graphify update .`.

Then:

1. Make sure `graphify-out/` is in `.gitignore`. The graph is each dev's local copy, rebuilt from the code in seconds; committing it only produces merge conflicts.
2. Make sure `.graphifyignore` (same syntax as `.gitignore`) lists `_bmad/` and `_bmad-output/`, and add them before building the graph. Without it BMAD's own scripts end up in the graph and bury the repo's code: a query about the story returns BMAD internals. This file is committed.
3. Don't run `graphify claude install` or `graphify hook install`: they add a section to `CLAUDE.md` and hooks of their own. This flow calls Graphify explicitly from its skills. If the team wants them anyway, that's their decision.
4. If the `graph` key in `.claude/ai-flow.json` points somewhere else, keep it; the default is `graphify-out/`.

## 5. Check requirements

Check each one and report with a table (requirement, status, how to fix). Don't install anything unless the user asks.

| Requirement | How to check | If missing |
|---|---|---|
| Azure DevOps MCP | `core_list_projects` responds (with either prefix). The plugin ships the server; the first call opens the Microsoft sign-in in the browser. | Sign in with the **work** account. If it still doesn't respond, restart Claude Code. If `node --version` fails or is below 20, Node.js is the missing piece (the server runs on macOS, Windows and Linux with only Node). If the dev is tired of the browser sign-in on every start, or works on Linux with no display: install the Azure CLI, run `az login --allow-no-subscriptions` once with the work account and restart Claude Code; the plugin then uses that session (plain `az login` drops the session when the account has no Azure subscriptions). Never run `az login` for the dev: they sign in themselves. If the repo's `.mcp.json` also defines `azure-devops`, offer to remove that entry so there's only one copy (the plugin's). |
| BMAD (for PO and PM) | The `bmad-agent-po` and `bmad-agent-pm` skills are available **and** `_bmad/` exists (step 3). | `bmad-core-tools` and `bmad-method` plugins from the `bmad-code-org/bmad-plugins` marketplace; then step 3. |
| Superpowers (if `devTool` = `superpowers`) | The superpowers `writing-plans` and `test-driven-development` skills are available. | `/plugin install superpowers@claude-plugins-official`. |
| Spec Kit (if `devTool` = `spec-kit`) | `.specify/` exists and `speckit` commands are available (`/speckit.specify` or `/speckit-specify`). | `uv tool install specify-cli` and `specify init --here`, choosing Claude. |
| Spec Kit constitution | If using Spec Kit, `.specify/memory/constitution.md` references the rules file instead of copying it. | Propose the change; don't rewrite the constitution without permission. |
| GitHub CLI (devs) | `gh auth status` succeeds. | `brew install gh` and `gh auth login`. |
| Git identity (devs) | `git config user.email` is the work email, so commits are attributed correctly. Work items are assigned with the MCP's signed-in account, not this email. | `git config user.email <work email>` in this repo. |
| GitHub check | `.github/workflows/ai-flow-checks.yml` exists. | Step 4. |
| Flow guard | Nothing to check: the plugin's hook blocks the agent from moving a story to `ready` or `closed` and from writing closing keywords before `AB#`, and tells it when the board didn't keep a state change. Mention it so nobody is surprised. | — |
| Test gate | `testCommand` in `.claude/ai-flow.json` isn't empty. | Step 2.9. Without it, nothing stops a PR opened with failing tests except the repo's own CI. |
| Code graph (optional) | `command -v graphify` succeeds and `<graph>/graph.json` exists. | Step 4b. The flow works without it; with it, `take-task` and `create-epic` look up which modules, callers and tests a story touches before planning. |

End by saying what is ready and what is missing, in a few lines.
