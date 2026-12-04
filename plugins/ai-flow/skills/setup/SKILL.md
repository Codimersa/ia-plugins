---
name: setup
description: Sets up the AI flow, for the person and for the repo. Asks the role first (PO/PM, dev or tech lead) and checks only what that role needs on this machine, with the next step for each missing piece. For a tech lead it also prepares the repo, creating .claude/ai-flow.json (Azure Boards project, states, dev tool), initializing BMAD, declaring the plugins and adding the GitHub check. Use when someone says "set up the flow", "what do I need to install", "I'm new, get me ready", "switch to spec kit / superpowers", or when create-epic or take-task can't find the configuration.
argument-hint: "[po | dev | lead] [superpowers | spec-kit]"
---

# Set up the AI flow: the person and the repo

Talk to the user in their language (the team works in Spanish). Ask questions with the question tool (AskUserQuestion), in one short batch, not one at a time.

**Azure DevOps tool names.** This plugin ships the Azure DevOps MCP, so its tools are named `mcp__plugin_ai-flow_azure-devops__<tool>`. If the repo also configures it in `.mcp.json`, they appear as `mcp__azure-devops__<tool>`. Below they are written as `mcp__azure-devops__<tool>`: use whichever prefix is available, with the same tool name and parameters.

This plugin is the only interface to the flow: users should never have to run `/bmad setup`, `specify init` or edit config files by hand.

## 0. Who is setting up

There are three roles, and each one needs different things. Asking first keeps a PO from being told to install developer tools, and a dev from being walked through the board's configuration.

| Role | Who | What this skill does for them |
|---|---|---|
| `po` | PO or PM: writes epics and stories, approves and closes them in Boards. | Section "PO or PM" below. Checks their machine; never changes the repo's configuration. |
| `dev` | Implements stories and opens pull requests. | Section "Dev" below. Checks their machine and their access; changes only their personal preference. |
| `lead` | Tech lead: prepares a repo for the team, once. | Steps 1 to 5, everything. |

1. **From the arguments:** `$ARGUMENTS` may carry a role (`po`, `pm` = `po`, `dev`, `lead`) and a tool (`superpowers`, `spec-kit`), in any order.
2. **Saved:** otherwise read `role` from the person's own file, `~/.claude/ai-flow.user.json` (on Windows, `%USERPROFILE%\.claude\ai-flow.user.json`). It's per person and per machine, outside any repo.
3. **Ask:** otherwise ask with the question tool, with the three rows above as options, in plain words. If the person can't be asked, go on as `lead`.

Save the role in that file (`{ "role": "<role>" }`, keeping any other key; create the `.claude` folder if it isn't there) when it came from the arguments or from the question, and say in one line which role you're using and that `/ai-flow:setup <role>` changes it.

The role only chooses what this skill checks and explains. It never blocks a command: a dev who also writes epics can run `create-epic` without changing anything.

**If the repo isn't set up** (`.claude/ai-flow.json` is missing or incomplete) and the role is `po` or `dev`: check their machine anyway, then say the repo still needs its one-time setup by the tech lead. If the person says they are the one preparing this repo, continue with steps 1 to 5 as `lead` for this run, without changing the saved role.

### PO or PM

Talk without technical words: no "MCP", "CLI" or "hook" unless you explain it in the same sentence; call things by what they do ("the connection to Azure Boards"). Commands and the board's state names stay as they are written. Skip the actions of steps 1 to 4b, but read `.claude/ai-flow.json`. A tool in the arguments (`superpowers`, `spec-kit`) means nothing for this role: ignore it. Don't create or change `.claude/ai-flow.json`, `.claude/settings.json`, the contract, the rules or the GitHub check.

Check only this, and report it as a short list of "ready" and "what you need to do" (a list, not step 5's table), one concrete step per missing item. This list and the ending below are the whole report:

1. **Connection to Azure Boards**: `core_list_projects` responds and the configured `project` is in the list. If it doesn't respond, the step is "sign in with your work account when the browser opens, then restart Claude Code"; if it still fails, check `node --version` (20 or later) and say Node.js is what's missing. Leave out the rest of that row of step 5; mention the Azure CLI only if they complain about signing in every time.
2. **BMAD**: the "BMAD" row of step 5. If the plugins are there but `_bmad/` isn't, do step 3 with them (it's where they answer BMAD's questions).
3. **The project's board and wiki**, read from `.claude/ai-flow.json`: tell them the project name, and where ideas are written (`wiki.ideasPath`) if there is a wiki. With no wiki (`wiki.name` empty), say ideas are given as text to `create-epic`.

Don't check or mention `gh`, GitHub accounts, the git identity, Superpowers, Spec Kit, the test command, the GitHub check or the code graph. A PO doesn't need a GitHub account to use this flow.

End with what is theirs:

- `/ai-flow:context`: brings what the project already knows (its context page, ideas and epics) from the wiki, to start from there.
- `/ai-flow:idea [title]`: saves an idea in the wiki even if it isn't finished, and continues it later.
- `/ai-flow:create-epic <idea or wiki page>`: from a finished idea to stories in Boards, with their approval at each stage.
- `/ai-flow:assign <id> [person]`: releases a story to the devs (moves it to `ready`) and assigns it, without opening Boards. It works because this machine has the PO role.
- Only they do it: move a story to `ready` when a dev should take it (in Boards or with the command above), and to `closed` after testing it (in Boards). Use the board's real state names from the configuration.

### Dev

Read `.claude/ai-flow.json` and `.claude/ai-flow.local.json`, then skip steps 2, 3, 4 and 4b, except what's named here. Don't change any file the team commits (`.claude/ai-flow.json`, `.claude/settings.json`, `.mcp.json`, `.gitignore`, `.graphifyignore`): if one of them needs a change, say so for the tech lead.

Check only these rows of step 5: Azure DevOps MCP (check Node only if it doesn't respond); GitHub CLI; Git identity; Superpowers or Spec Kit (the one in `devTool`, taking `.claude/ai-flow.local.json` first; with Spec Kit, its constitution row too); Test gate; Code graph. And two things of their own, as two more rows of the same table:

1. **Access to the repo on GitHub**: `gh repo view <repository> --json viewerPermission` shows `WRITE` or more. This is what tells whether the active `gh` account is the right one: `gh auth status` succeeds with any account. If the permission is lower or the repo isn't found and `gh auth status` lists another account, the step is `gh auth switch --user <the other account>`; they run it. With a single account, they ask for access to the repo.
2. **The team's rules**: the `rules` file exists; tell them to read it before the first story. If it still has `TODO` markers, say the tech lead hasn't finished it.

If the arguments carry a tool, treat it as their personal preference: save it in `.claude/ai-flow.local.json` and check that tool. If `graphify` is installed: run `graphify update .` when the graph exists, offer to build it when it doesn't (step 4b's commands; the graph is local to their machine). Leave the rest of step 4b to the tech lead.

Don't check or mention BMAD: a dev doesn't need it to take stories.

The report is: the line with the role, the table, and then what is theirs: `/ai-flow:take-task <id>`, `/ai-flow:sync` after a merge, and `/ai-flow:check-docs`; and the two things the plugin won't let the agent do (move a story to `ready` or `closed`, with the board's real state names, and write `Fixes AB#`).

### Tech lead

Steps 1 to 5 below, all of them.

## 1. Read what already exists

- `.claude/ai-flow.json`: the team configuration, committed to the repo.
- `.claude/ai-flow.local.json`: a dev's personal preference, **not** committed. It may only contain `devTool`.
- The template is `${CLAUDE_PLUGIN_ROOT}/references/config-example.json`.

If the current folder is not a git repo, say so and offer to create one (`git init -b main`) before continuing.

If `$ARGUMENTS` carries `superpowers` or `spec-kit` and no role, **and** `.claude/ai-flow.json` already exists, the user only wants to switch tools. For a saved role of `dev`, it's their personal preference (section "Dev"). Otherwise ask whether the change is for the whole team (`ai-flow.json`) or only for them (`ai-flow.local.json`), save it, check the tool (step 5) and stop. If there is no configuration yet, run the full setup and use that value as `devTool`.

## 2. Complete the team configuration

If `.claude/ai-flow.json` is missing, create it from the template. If it exists but is incomplete (the `codimersa-ia` CLI writes it without the board's data: empty `project`, `workItemTypes.story`, `states`, `taskStates` or `wiki.name`), keep what it has and do only the steps below whose values are missing:

1. **Project**: call `mcp__azure-devops__core_list_projects` and ask which one to use. If the MCP doesn't respond, go to step 5.
2. **Repository and base branch**: infer them from `git remote get-url origin` (must be a github.com remote) and `git symbolic-ref refs/remotes/origin/HEAD`; confirm with the user. If there is no remote yet, leave `repository` empty and flag it in the summary.
3. **Work item types**: detect the process. Call `mcp__azure-devops__wit_backlog`, action `list`, and read the types of the `Microsoft.RequirementCategory` level: `Product Backlog Item` (Scrum), `User Story` (Agile) or `Issue` (Basic). Save it as `workItemTypes.story`; `workItemTypes.task` is `Task`. **Bugs:** if the project has a `Bug` type, ask whether devs will take bugs with this flow. If yes, read its states (`get_type`): it must have the same `ready`, `inProgress`, `pendingAcceptance` and `closed` states as the story type. If it does, save `workItemTypes.bug` = `Bug`; if not, leave it empty and say which states are missing on Bug (the PO adds them in the process, same as for stories).
4. **States**: read the real states of both types with `mcp__azure-devops__wit_work_item`, action `get_type`, and map them to the keys `draft`, `ready`, `inProgress`, `blocked` (optional), `pendingAcceptance`, `closed` and, for tasks, `taskStates.todo`, `taskStates.inProgress`, `taskStates.done`. Confirm the mapping with the user. Names must match exactly. If the story type lacks a state the flow needs (usually `ready` and `pendingAcceptance`), say so and point to `docs/azure-boards-github-setup.md`; don't save a state that doesn't exist.
5. **Tasks**: ask whether `take-task` should create child Tasks from the approved plan (`createTasks`, default `true`).
6. **Wiki**: call `mcp__azure-devops__wiki`, action `list_wikis`, with the project. If there is a project wiki (`type` `projectWiki`), save its `name` in `wiki.name` and confirm `wiki.contextPath` (`/Contexto`), `wiki.ideasPath` (`/Ideas`) and `wiki.epicsPath` (`/Epicas`). If there is none, leave `wiki.name` empty and say how to create it: *Overview → Wiki → Create project wiki* (the MCP can't create it). Without a wiki the flow still works; documents stay in `_bmad-output/`.
7. **Dev tool**: `superpowers` or `spec-kit`.
8. **Contract and rules**: if the `contract` file doesn't exist, offer to copy the default (`${CLAUDE_PLUGIN_ROOT}/references/story-contract.md`) to that path. If the `rules` file doesn't exist, offer to copy the template (`${CLAUDE_PLUGIN_ROOT}/references/engineering-rules-template.md`) to that path as a starting point. Don't fill it in: the team writes the rules (stack, architecture, tests, migrations). Until the `TODO` markers are gone, say in the summary that the rules are incomplete.
9. **Test command** (`testCommand`): the one command that runs the repo's whole test suite and exits non-zero when a test fails (e.g. `npm test`, `uv run pytest`). Propose the one in the rules file's Commands table, or the one you can see in the repo (`package.json` scripts, `Makefile`, `pyproject.toml`), and confirm it with the user. With it set, the plugin's guard blocks `gh pr create` until that command has passed on the current code. Leave it empty if the repo has no tests yet, and say in the summary that the PR isn't gated on tests.

Add `.claude/ai-flow.local.json`, `.claude/settings.local.json` and `.ai-flow/` (the local copy of the wiki that `/ai-flow:context` brings) to `.gitignore` if missing. If the dev tool is `superpowers`, add `docs/superpowers/` and `.superpowers/` too: plans and execution notes are each dev's working files, not part of the PR.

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

Check each one and report with a table (requirement, status, how to fix). Don't install anything unless the user asks. For `po` and `dev`, check only the rows their section in step 0 names, and leave the others out of the report: a row that isn't theirs is noise, not information.

| Requirement | How to check | If missing |
|---|---|---|
| Azure DevOps MCP | `core_list_projects` responds (with either prefix). The plugin ships the server; the first call opens the Microsoft sign-in in the browser. | Sign in with the **work** account. If it still doesn't respond, restart Claude Code. If `node --version` fails or is below 20, Node.js is the missing piece (the server runs on macOS, Windows and Linux with only Node). If the dev is tired of the browser sign-in on every start, or works on Linux with no display: install the Azure CLI, run `az login --allow-no-subscriptions` once with the work account and restart Claude Code; the plugin then uses that session (plain `az login` drops the session when the account has no Azure subscriptions). Never run `az login` for the dev: they sign in themselves. If the repo's `.mcp.json` also defines `azure-devops`, offer to remove that entry so there's only one copy (the plugin's). |
| BMAD (for PO and PM) | The `bmad-agent-po` and `bmad-agent-pm` skills are available **and** `_bmad/` exists (step 3). | `bmad-core-tools` and `bmad-method` plugins from the `bmad-code-org/bmad-plugins` marketplace; then step 3. |
| Superpowers (if `devTool` = `superpowers`) | The superpowers `writing-plans` and `test-driven-development` skills are available. | `/plugin install superpowers@claude-plugins-official`. |
| Spec Kit (if `devTool` = `spec-kit`) | `.specify/` exists and `speckit` commands are available (`/speckit.specify` or `/speckit-specify`). | `uv tool install specify-cli` and `specify init --here`, choosing Claude. |
| Spec Kit constitution | If using Spec Kit, `.specify/memory/constitution.md` references the rules file instead of copying it. | Propose the change; don't rewrite the constitution without permission. |
| GitHub CLI (devs) | `gh auth status` succeeds. | `brew install gh` and `gh auth login`. |
| Git identity (devs) | `git config user.email` is the work email (ask the dev if you can't tell; a personal address such as a Gmail one isn't), so commits are attributed correctly. Don't print the address in the report. Work items are assigned with the MCP's signed-in account, not this email. | `git config user.email <work email>` in this repo. |
| GitHub check | `.github/workflows/ai-flow-checks.yml` exists. | Step 4. |
| Flow guard | Nothing to check: the plugin's hook blocks the agent from moving a story to `ready` (except on a machine with the PO role, for `/ai-flow:assign`) or `closed`, and from writing closing keywords before `AB#`, and tells it when the board didn't keep a state change. Mention it so nobody is surprised. | — |
| Test gate | `testCommand` in `.claude/ai-flow.json` isn't empty. | Step 2.9. Without it, nothing stops a PR opened with failing tests except the repo's own CI. |
| Code graph (optional) | `command -v graphify` succeeds and `<graph>/graph.json` exists. | Step 4b. The flow works without it; with it, `take-task` and `create-epic` look up which modules, callers and tests a story touches before planning. |

End by saying what is ready and what is missing, in a few lines.
