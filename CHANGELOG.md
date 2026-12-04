# Changelog

Changes to the `ai-flow` plugin. Format based on [Keep a Changelog](https://keepachangelog.com/); versions follow [SemVer](https://semver.org/):

- **Major**: the team must change something (config keys, board states, commands).
- **Minor**: new behavior that works with the existing config.
- **Patch**: fixes and wording.

Each release updates the version in `plugins/ai-flow/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` and `package.json` (all the same), adds an entry here and gets a git tag `ai-flow-v<version>`.

## [Unreleased]

## [1.15.0] - 2026-12-04

`wiki-pull.mjs` was run against a real project wiki on macOS (15 pages, exact copies, nothing fetched on the second run). `idea` and the first version of `context` were dry-run, read-only. Not run yet: publishing an idea or the context page, resuming an idea, the skills after their corrections, the program on Windows and Linux, and the mode without an Azure CLI session.

### Added
- `/ai-flow:context`: brings the project's context from the wiki to a local, read-only copy in `.ai-flow/wiki/` (ignored by git): the context page, the ideas and the epics' documents, with an `INDEX.md` and a report of what changed since the last run. The copy is made by a program, `scripts/wiki-pull.mjs`, with the Azure CLI session: it copies each page exactly and uses the wiki's git content ids to fetch only what changed. Without an Azure CLI session there is no local copy and the skills read the wiki directly. One direction only: the wiki is the source. With `write` it helps the PO write or update the context page from the template `references/project-context-template.md`.
- `/ai-flow:idea`: saves an idea in the wiki even when it isn't finished, as a draft with what is known and a "to define" list, and resumes it later. It checks the idea against the project's context, never overwrites another person's edit, and marks the idea ready when nothing is pending.
- Config key `wiki.contextPath` (default `/Contexto`). Existing configs work without it.

### Changed
- `create-epic` reads the project's context before planning and gives it to every BMAD stage, and warns when the idea it was given is still a draft.
- `setup` and the `codimersa-ia` CLI add `.ai-flow/` to `.gitignore`.

## [1.14.0] - 2026-12-04

The guard change is covered by tests. `assign` was dry-run once, read-only, on two stories that were already released: the real move on the board and a story in draft have not been run. The role is each person's own statement on their machine; the board rule that restricts the ready state to the Product Owners group (`docs/azure-boards-github-setup.md`) is what really enforces it.

### Added
- `/ai-flow:assign <id> [person]`, for POs: releases a story or bug to the devs without opening Boards. It checks the story against the contract, looks the person up in the directory, shows what will change and, with the PO's "yes", moves it from draft to ready and assigns it. It reads the item back to confirm.

### Changed
- The guard allows moving a story to `ready` on a machine whose saved role is `po` (`/ai-flow:setup po`). Everywhere else it is blocked as before, and the message says who can do it. Closing a story is still blocked for everyone: the PO closes in Boards.
- `take-task` stops on a story in `ready` that is assigned to someone else, and says who has it.

## [1.13.0] - 2026-12-04

Dry-run once as a PO and once as a dev on the pilot repo, on a machine with everything installed. Not run yet: the role question, saving the role, a machine with something missing, a repo that isn't set up.

### Added
- `/ai-flow:setup` asks the role first (PO/PM, dev or tech lead) and checks only what that role needs. A PO gets the board connection and BMAD, in plain words, with no mention of GitHub or developer tools. A dev gets `gh`, access to the repo, the git identity and the dev tool, with no BMAD. Neither changes the team's configuration; the tech lead's path is the full setup, as before. The role comes from the argument (`/ai-flow:setup po`), from `~/.claude/ai-flow.user.json` or from a question, and it never blocks a command.

## [1.12.0] - 2026-12-04

Run once, diagnosis only, on the pilot repo (a README and no agent files): it found two real faults. The fix step and the comparison between agent files have not been run yet.

### Added
- `/ai-flow:check-docs`: diagnoses whether the agent files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) and the README still describe the project as it is: commands, paths, versions, structure, and whether the agent files agree with each other. Every finding carries the line of the document and the file that contradicts it. It reads only; it changes a file when the dev approves the fix, and never commits.

## [1.11.1] - 2026-12-03

The Azure CLI session of 1.11.0 was run for real on macOS: the server started with no browser sign-in and listed the organization's projects.

### Fixed
- The sign-in instruction is now `az login --allow-no-subscriptions` (README, plugin README, `setup` and the launcher's notes). Plain `az login` drops the session of an account with no Azure subscriptions, which is the usual case in this organization, so the plugin kept opening the browser.

## [1.11.0] - 2026-12-03

Not yet run against a real Azure CLI session: the detection is covered by tests with a stand-in `az`.

### Added
- The Azure DevOps MCP uses the Azure CLI session when there is one: if `az` is installed and can get an Azure DevOps token, the launcher starts the server with `azcli` and no browser sign-in opens. Without it, the browser sign-in is used as before, with a note on how to stop being asked on every start. `AI_FLOW_ADO_AUTH` still wins.

## [1.10.1] - 2026-12-03

Fixes from the third end-to-end run (BMAD with its questions, Superpowers with a subagent per task).

### Fixed
- Guard: a command that only mentioned the test command (a commit message, an `echo`, a report written with `cat`) was recorded as a passing test run and opened the gate on `gh pr create`. Now only the test command itself counts, optionally after `cd <dir> &&` and with `2>&1`.

### Changed
- `take-task`: board moves of Tasks go to a small subagent that answers with the states it read back, because each write returns the whole work item; the Superpowers plan and workspace stay out of the PR; subagents are told to invoke `test-driven-development` and report the real failing output; each commit carries the `Co-Authored-By` of the model that wrote it; the test command is run from the repo's root (`cd <repo> && <testCommand>` when the session's folder may differ).
- `setup` and the `codimersa-ia` CLI add `docs/superpowers/` and `.superpowers/` to `.gitignore`.

## [1.10.0] - 2026-12-03

The bundled Azure DevOps MCP runs on Windows and Linux, not only macOS. Run for real on macOS only; Windows and Linux are covered by unit tests of the launcher.

### Added
- The bundled Azure DevOps MCP now starts on Windows and Linux as well as macOS. `plugin.json` runs `node mcp/azure-devops.mjs`, a launcher that starts the pinned `@azure-devops/mcp` through the shell on Windows (where `npx` is a batch file and could not be started directly) and directly elsewhere.
- On Linux with no display (SSH, containers) the launcher signs in with the Azure CLI session (`az login`) instead of the browser.
- Optional environment variables: `AI_FLOW_ADO_AUTH` (`interactive`, `azcli`, `env`, `envvar`, `pat`) chooses the sign-in on any platform; `AI_FLOW_ADO_TENANT` sets the tenant.

### Changed
- The MCP's version and domains moved from `plugin.json` to `plugins/ai-flow/mcp/azure-devops.mjs`. Tests: `mcp/azure-devops.test.mjs`.

## [1.9.0] - 2026-12-03

Fixes from the first end-to-end run on a real board and repo (idea → epic → story → PR → sync).

### Fixed
- The guard looked for `.claude/ai-flow.json` only in the session's project folder. A session opened in a parent folder, working on the repo through `cd <repo> && ...`, had no guard at all: `gh pr create` went through without the tests. It now finds the repo from the folder the call runs in (a leading `cd <path>` in the command, then the call's working folder, then the project folder), looking up through parent folders.

### Changed
- `take-task` writes to Tasks in batches (`update_batch`) instead of one call per Task, and verifies them asking only for state and assignee. Each write returns the whole item, so moving nine Tasks one by one cost more context than the code.
- `create-epic` sizes the idea first: one that fits in a single story can be published as a standalone story, written by the PO agent alone, without a PRD or an epic. The PO chooses; the default is still the full epic.
- `setup` and the CLI add `_bmad/` and `_bmad-output/` to `.graphifyignore`. Without it BMAD's scripts filled the code graph (792 nodes against 40 in the pilot repo) and buried the repo's code.

## [1.8.1] - 2026-12-02

### Fixed
- The guard judged an `update_batch` call as one item with no id, so closing several Tasks in one call was blocked with "type isn't known yet". Each entry is now checked against its own work item. Found in the first run against a real board.

## [1.8.0] - 2026-12-02

The code graph (Graphify) goes from "use it if it's there" to concrete steps. Still optional: without `graphify` on the machine, the skills skip it.

### Changed
- **`take-task`**: before planning, updates the graph for the branch (`graphify update .`, or `graphify extract . --code-only` the first time) and asks it what the story touches (`graphify query`, `affected`, `explain`), keeping a map of files, callers and tests for the plan. Before the PR, checks the callers of what changed (`graphify affected`) and flags the ones without a test.
- **`create-epic`**: gives the architect and the PO agent the repo's central modules (`graphify god-nodes`) and the code the epic would touch, so the design names real modules and stories that touch the same one are marked as dependent.
- **`setup`**: new step 4b offers to build the graph (local, no API key), keeps `graphify-out/` out of git and says how to install Graphify when it's missing. It doesn't run `graphify claude install` or `graphify hook install`.
- **CLI**: adds `graphify-out/` to `.gitignore`.

The graph is each dev's local copy, rebuilt from the code in seconds; it isn't committed. Checked against Graphify 0.9.108.

## [1.7.0] - 2026-12-02

Three ideas taken from similar plugins (dev-process-toolkit, linear-forge). Works with the existing config; the test gate stays off until a repo sets `testCommand`.

### Added
- **Test gate before the pull request.** New optional `testCommand` in `.claude/ai-flow.json`. With it set, the guard blocks `gh pr create` until that command has passed on the current code: it records a hash of the working tree when the command succeeds and compares it when the PR is opened. A changed or new file, a failed run, an interrupted run or a run with its exit code masked (`;`, a pipe, `|| true`) doesn't count. `/ai-flow:setup` asks for the command; the CLI fills it in with the one it detects.
- **Board writes are checked.** After a state change, the guard compares the state the board returns with the one that was asked for and tells the agent when they differ. The skills now read every item back after changing or creating it (`take-task`, `sync`, `create-epic`), and look for an item before re-creating it after a failed or timed-out call.
- **Work outside the story** (`take-task`): what the dev finds that the story doesn't cover becomes a new work item in the draft state, tagged `ai-flow; follow-up`, related to the story and listed in the PR. Created only with the dev's yes; the PO decides when it's done.
- Tests for the guard hook (`plugins/ai-flow/hooks/guard.test.mjs`, 36 cases): closing keywords in commits and PRs, guarded story and bug states, Tasks, unknown types, the type cache and the cases where the guard must stay out of the way. `npm test` now runs them with the CLI's tests.

## [1.6.0] - 2026-12-01

### Added
- `codimersa-ia` CLI (`cli/codimersa-ia.mjs`, run with `npx github:Codimersa/ia-plugins`):
  - `new <name>` creates a repo with the flow's files and a first commit; `--github` also creates the private GitHub repo.
  - `adopt [path]` analyzes an existing repo (stack, commands, migrations, CI, ADRs), adds the flow's files and prefills the engineering rules with what it found. `--dry-run` only reports. It never overwrites existing files or commits.
- Root README: Mermaid diagram of the whole flow, including bugs.

### Changed
- `setup` completes a partial `.claude/ai-flow.json` (as written by the CLI) instead of only creating a missing one.

## [1.5.0] - 2026-12-01

### Added
- `/ai-flow:sync`: finds the dev's in-progress stories and bugs whose pull request is merged and moves them to pending acceptance in one go, closing their Tasks and commenting for the PO.
- Bugs: `take-task` accepts a Bug (`workItemTypes.bug`). It starts from a test that reproduces it, uses a `fix/` branch and a single Task. The story contract has a section for bugs. `setup` enables it only if the Bug type has the flow's states.
- The PR description ends with an "After the merge" checklist that points to `/ai-flow:sync`.

### Changed
- Tasks in Boards: one per acceptance criterion plus one `PR and review`, instead of one per plan step.
- `take-task` stops on an Epic or Feature and asks which story to take.

## [1.4.0] - 2026-12-01

### Added
- Guard hook (`hooks/guard.mjs`): blocks the agent from moving a story to the `ready` or `closed` state and from writing closing keywords before `AB#<id>` in commits and PRs. Tasks can still be closed by the dev. Active only in repos with `.claude/ai-flow.json`.
- `create-epic` checks Boards for an existing epic and stories before publishing, so a re-run continues instead of duplicating.

### Changed
- The bundled Azure DevOps MCP is pinned to `@azure-devops/mcp@2.11.1` and limited to the `core`, `work`, `work-items`, `wiki` and `search` domains.
- `take-task` identifies the dev by the account signed in to the Azure DevOps MCP (WIQL `@Me`), not by `git config user.email`.
- `setup` always declares the `codimersa` marketplace (`Codimersa/ia-plugins`) and `ai-flow@codimersa` in the repo's `.claude/settings.json`.
- READMEs: the marketplace repo is `Codimersa/ia-plugins` on GitHub.

## [1.3.0] - 2026-12-01

### Added
- The plugin ships the Azure DevOps MCP (`codimersa` organization). Repos no longer need it in `.mcp.json`.
- `references/engineering-rules-template.md`: starting point for the repo's engineering rules. `setup` offers to copy it; `take-task` warns while it still has `TODO`s.
- Marketplace `README.md` in Spanish for the team: install, roles, update, troubleshooting, maintenance.

### Changed
- Skills accept both tool prefixes: `mcp__plugin_ai-flow_azure-devops__*` (from the plugin) and `mcp__azure-devops__*` (from a repo's `.mcp.json`).
- `setup` offers to remove a duplicate `azure-devops` entry from the repo's `.mcp.json`.

## [1.2.1] - 2026-12-01

### Fixed
- Story contract: acceptance criteria use BMAD's own format (numbered bold name, the requirement it covers, **Given / When / Then** in bold) instead of `gherkin` blocks with `Scenario:`. Removed the reference to TEA, which isn't part of the flow.

## [1.2.0] - 2026-11-30

### Added
- Azure DevOps wiki support. `create-epic` takes a wiki page (URL, path or a name under `wiki.ideasPath`) as input and publishes the approved PRD, UX design and architecture under `wiki.epicsPath`, with an index page that lists the work items. `take-task` reads the wiki pages linked in the story. `setup` detects the project wiki.
- `blocked` state: `take-task` moves the story there with a comment approved by the dev, and resumes from it.
- Tasks in Boards: `take-task` creates one child Task per task of the approved plan (`createTasks`) and moves them through `taskStates`.

### Changed
- Process-agnostic: `setup` detects the story type (`Product Backlog Item`, `User Story` or `Issue`) and maps the real states to the flow keys. New config keys `workItemTypes`, `taskStates`, `createTasks` and `wiki`.

## [1.0.0 – 1.1.x] - 2026-11

### Added
- First versions: `setup`, `create-epic` (BMAD → Azure Boards) and `take-task` (Superpowers or Spec Kit, TDD, GitHub PR), the story contract, the config template and the `ai-flow-checks` GitHub check. Not tracked in detail.
