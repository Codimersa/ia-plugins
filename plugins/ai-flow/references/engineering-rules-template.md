# Engineering rules

<!-- Template from the ai-flow plugin. The team fills it in; the agent never does.
     Replace every TODO. Keep each rule short and checkable: if a reviewer can't
     tell whether a PR follows it, rewrite it. Delete sections that don't apply. -->

These rules apply to everyone who changes this repo, people and agents. They override any tool's habits (Superpowers, Spec Kit, BMAD). The PR reviewer checks them.

## Stack

| | |
|---|---|
| Language and version | TODO (e.g. TypeScript 5, Node 22) |
| Framework | TODO |
| Database | TODO |
| Package manager | TODO |
| How to run the app locally | TODO (command) |

## Commands

The agent runs these before opening a PR; CI runs them too.

| What | Command |
|---|---|
| Install | TODO |
| Unit tests | TODO |
| Integration / end-to-end tests | TODO, or "none" |
| Lint and format | TODO |
| Type check / build | TODO |

## Architecture

- **Layers and folders**: TODO (what goes where; e.g. `src/domain` has no framework imports).
- **Allowed dependencies**: TODO (who may import whom).
- **Decisions**: ADRs live in TODO (e.g. `docs/adr/`). A change that contradicts an ADR needs a new ADR first.
- **Shared code**: TODO (where shared utilities go; when to create one vs. duplicate).

## Tests

- TDD: the test comes first and must fail for the expected reason. A bug starts with a test that reproduces it.
- Each acceptance criterion of the story has at least one automated test that names it (e.g. `AC1 order number shown`).
- Test framework and location: TODO.
- What may be mocked and what may not: TODO (e.g. mock external HTTP services, never the database in integration tests).
- Minimum coverage, if any: TODO, or "no minimum".

## Data and migrations

- Migration tool: TODO.
- Every schema change is a migration in the same PR, reversible when possible.
- Never edit a migration that's already merged; add a new one.
- Destructive changes (drop column/table): TODO (e.g. two steps across two releases, tech lead approval).

## Code style

- Naming: TODO.
- Errors and logging: TODO (how errors are returned and logged; never log personal data or secrets).
- Comments: explain why, not what.

## Security

- Secrets only in TODO (e.g. environment variables / vault). Never in code, tests or commits.
- Input validation: TODO.
- New dependencies: TODO (e.g. ask the tech lead; check license and maintenance).

## Pull requests

- Title and description reference the story as `AB#<id>`, never `Fixes AB#`.
- One story per PR. Small PRs: TODO (e.g. under 400 changed lines, or split).
- Who must review: TODO (e.g. 1 dev; the tech lead for architecture or migration changes, via CODEOWNERS).
