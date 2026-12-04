# Story contract (default version)

This is the version shipped with the plugin. If the repo has its own contract (the `contract` path in `.claude/ai-flow.json`), the repo's version wins.

A story (User Story or Product Backlog Item) is **ready to take** when it meets everything below.

## Required fields in Azure Boards

| Field | Content |
|---|---|
| Title | Verb + outcome for the user. Max 100 characters. |
| Description | The sections below, in Markdown. |
| Acceptance Criteria (`Microsoft.VSTS.Common.AcceptanceCriteria`) | Numbered list of Given / When / Then criteria, in the format below. |
| Parent | The Feature or Epic it belongs to. |
| State | The configured `ready` state, set by the PO: in Boards, or with `/ai-flow:assign` on the PO's machine. Never set by the agent on its own. |

## Description sections

1. **Context**: who it's for, what problem it solves and why now. Two to five sentences.
2. **Scope**: what's in and, explicitly, what's out.
3. **Design**: link to the UI design, or "N/A" if there is no UI.
4. **Architecture**: link to the applicable ADRs or architecture document. If none applies, say so.
5. **Data and migrations**: whether the database schema changes. If not, "No schema change".
6. **Dependencies**: other work items (`AB#123`) or external services it depends on.
7. **Notes for the dev**: known technical constraints. Optional.

## Acceptance criteria format (Given / When / Then)

This is the format BMAD's PO agent (`bmad-agent-po`) writes and `bmad-build` expects: a numbered bold name, the requirement it covers, then **Given**, **When** and **Then** lines in bold. It's plain Markdown, not executable Gherkin: the dev turns each criterion into automated tests with TDD, in the project's usual test framework.

```markdown
1. **Order number shown** (R2)
   **Given** a customer with an item in the cart
   **When** they complete the payment
   **Then** the confirmation page shows the order number
```

- One criterion per behavior. Cover failure paths too (invalid input, a service that doesn't answer), not only the happy path.
- **Given** is the starting state, **When** is a single user action or event, **Then** is the observable result. Add extra lines with **And**.
- In parentheses, the requirement it covers: the epic's `R<n>` or the PRD's `E0X-FR-xx`. Leave it out only for a standalone story with no epic.
- Write the text in the team's language; keep the keywords (**Given**, **When**, **Then**, **And**) in English.
- Behavior that must not change goes in the Scope section ("out"), not as a criterion.

## Acceptance criteria rules

- Each criterion can be checked in the test environment without reading the code.
- Each criterion leads to at least one automated test.
- No vague criteria ("works well", "is fast"): if there's a limit, write the number.
- Between 2 and 8 criteria. If more are needed, the story is too big and must be split.

## Size

A dev finishes a story in three days or less, tests included.

## Bugs

A bug is **ready to take** when it's in the `ready` state (set by the PO) and its description has:

1. **Steps to reproduce**: numbered, starting from a known state. Someone who doesn't know the feature can follow them.
2. **Expected result**: what should happen.
3. **Actual result**: what happens instead, with the error message or a screenshot.
4. **Where**: environment and version (or date) where it was seen, and whether it happens always or sometimes.
5. **Related story**: `AB#<id>` of the story it comes from, if known.

Acceptance criteria are optional for a bug: the expected result is the criterion. The fix starts with an automated test that reproduces the bug. If the "fix" changes what the product should do, it isn't a bug: it's a new story.
