# Changelog

Changes to the `ai-flow` plugin. Format based on [Keep a Changelog](https://keepachangelog.com/); versions follow [SemVer](https://semver.org/):

- **Major**: the team must change something (config keys, board states, commands).
- **Minor**: new behavior that works with the existing config.
- **Patch**: fixes and wording.

Each release updates the version in `plugins/ai-flow/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` (both the same), adds an entry here and gets a git tag `ai-flow-v<version>`.

## [Unreleased]

### Changed
- READMEs: the marketplace repo is `codimersa/ia-plugins` on GitHub.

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
