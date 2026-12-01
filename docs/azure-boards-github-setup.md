# Azure Boards and GitHub setup for the AI flow

What to configure so the `ai-flow` plugin works end to end, in order. Everything in Azure DevOps is done in the web UI: the Azure DevOps MCP server can't create projects or edit processes.

The flow in one line: the PO/PM create stories with `/ai-flow:create-epic` → the PO moves them to **Ready** → a dev runs `/ai-flow:take-task <id>` → PR on GitHub → merge → **Pending Acceptance** → the PO validates and **closes**.

---

## Part 0 — Using an existing Scrum project (Transformación Codimersa)

`Transformación Codimersa` uses the **Scrum** process with no changes: Epic → Feature → Product Backlog Item → Task, one team, sprints. The stories are **Product Backlog Items**. Instead of creating a new project, change its process to an inherited one. Its current items (one Epic, one Feature, one Task) are not affected.

1. *Organization settings → Boards → Process → Scrum → ⋯ → Create inherited process* → `Scrum-AIFlow`.
2. **Product Backlog Item → States** (also on **Bug** if bugs live in the backlog):

| State | Category | Action | Flow key | Who moves it there |
|---|---|---|---|---|
| New | Proposed | Exists | `draft` | `create-epic` (BMAD draft) |
| **To Do** | Proposed | Create | `ready` | PO only |
| Approved | Proposed | **Hide** | — | — |
| **In Progress** | In Progress | Create | `inProgress` | Dev (`take-task`) |
| Committed | In Progress | **Hide** | — | — |
| **Blocked** | In Progress | Create | `blocked` | Dev (`take-task`) |
| **Ready for Testing** | Resolved | Create | `pendingAcceptance` | Dev, after the merge |
| Done | Completed | Exists | `closed` | PO only |

3. **Task → States**: To Do, In Progress and Done already exist. Optionally add **Blocked** (In Progress). `take-task` creates one Task per acceptance criterion plus one for the PR, and the dev closes them; no PO rule on Tasks.
   **Bug**: if devs will take bugs with `take-task`, the Bug type needs the same states and rules as Product Backlog Item. Without them, `setup` leaves bugs out of the flow.
4. **Group and rules**: as in steps 3 and 4 below, on *Product Backlog Item*, with `To Do` in place of `Ready` and `Done` in place of `Closed`.
5. **Switch the project**: *Organization settings → Boards → Process → Scrum → Projects* → `Transformación Codimersa` → *Change process* → `Scrum-AIFlow`.
6. **Board** (*Backlogs → Board → Configure → Columns*). The team's board already has the right columns, but they're mapped to Scrum states that can't tell them apart (In Progress and Blocked both map to Approved, and To-Do maps to New, so drafts and ready stories are mixed). After the process change, remap them one to one and add a draft column first:

| Column (today) | Maps to today | Map to after |
|---|---|---|
| *(new)* Draft | — | New |
| To-Do | New | To Do |
| In Progress | Approved | In Progress |
| Ready for testing | Committed | Ready for Testing |
| Blocked | Approved | Blocked |
| Done (DoD) | Done | Done |

   The sprint taskboard isn't customized: To Do → In Progress → Done (add Blocked if you created it on Task).
7. **Features**: optional. If you only want Epic → story → Task, uncheck *Features* in *Team settings → Backlogs*; `create-epic` then hangs stories directly from the epic. Existing Feature 119 stays.
8. **Config** (`.claude/ai-flow.json`): `"project": "Transformación Codimersa"`, `"workItemTypes": {"story": "Product Backlog Item", "task": "Task"}` and the state names in the table. `/ai-flow:setup` detects and confirms them.

Then continue from step 3 (if not done), 6 and Part 2.

---

## Part 1 — Azure Boards

### 1. Inherited process

*Organization settings → Boards → Process → Agile → ⋯ → Create inherited process*

- Suggested name: `Agile-AIFlow`.
- Don't modify the process Setup uses: a process change affects **every** project that uses it.

### 2. User Story states

*Process `Agile-AIFlow` → User Story → States*

| State | Category | Action | Who moves it there |
|---|---|---|---|
| New | Proposed | Exists | `create-epic` (BMAD draft) |
| **Ready** | Proposed | Create | PO only |
| Active | In Progress | Exists | Dev (`take-task`) |
| **Pending Acceptance** | Resolved | Create | Dev (`take-task`, after the merge) |
| Resolved | Resolved | **Hide** | Nobody |
| Closed | Completed | Exists | PO only |

Names must match `.claude/ai-flow.json` exactly. If you rename a state later, update the config too.

### 3. Product Owners group

*Project settings → Permissions → New Group* → `Product Owners`. Add the POs. The rules below depend on it.

### 4. User Story rules

*Process → User Story → Rules → New rule*

| Rule | Condition | Action |
|---|---|---|
| Only the PO marks Ready | *Current user is not member of group* `Product Owners` | *Restrict the transition to state* `Ready` |
| Only the PO closes | *Current user is not member of group* `Product Owners` | *Restrict the transition to state* `Closed` |
| Criteria required to be Ready | *A work item state changes to* `Ready` | *Make required* `Acceptance Criteria` |
| Owner required to start | *A work item state changes to* `Active` | *Make required* `Assigned To` |
| Evidence required to close (optional) | *A work item state changes to* `Closed` | *Make required* a new field `Acceptance Evidence` |

For the last one, create the field under *User Story → New field* (rich text), so the PO leaves the evidence in the work item instead of scattering it in comments.

### 5. Project and board

1. *Organization settings → Projects → New project*, using `Agile-AIFlow`.
2. *Board → Configure → Columns*: **New** (BMAD drafts) → **Ready** → **Active** (WIP limit: 1–2 per dev) → **Pending Acceptance** → **Closed**. Put a summary of the story contract in the *Definition of done* of the Ready column.
3. *Team settings → Working with bugs*: decide whether bugs live in the backlog with stories. If they do, apply the same states and rules to the Bug type.

### 6. Shared queries and notifications

- *Shared Queries*:
  - **Ready to take**: State = Ready.
  - **Pending acceptance**: State = Pending Acceptance.
  - **Sent back to dev**: State changed from Pending Acceptance to Active.
- *Project settings → Notifications*:
  - Notify the PO when a story moves to Pending Acceptance.
  - Notify the assignee when it goes back to Active.

---

## Part 2 — GitHub

### 7. Connect GitHub to Azure Boards

*Project settings → Boards → GitHub connections → Connect your GitHub account*

- Install the **Azure Boards** app in the GitHub organization, selecting **only the pilot repos** (not "All repositories"). A GitHub org owner must approve it, plus a project administrator in Azure DevOps.
- A repo can be connected to **one** Azure DevOps project at a time. Connecting a repo that's already linked to Setup moves it out of Setup.
- What it does:
  - `AB#123` in a commit, PR or branch name links the work item; it shows in the story's *Development* section. `take-task` relies on this to link the PR.
  - `Fix AB#123`, `Fixes AB#123`, `Fixed AB#123` in a **merged** PR try to move the story to its closing state. The "Only the PO closes" rule blocks it, because the app isn't in `Product Owners`. The GitHub check (step 9) prevents it from being attempted at all.

### 8. Protect `main`

*Repo → Settings → Rules → Rulesets → New branch ruleset*, targeting `main`:

| Rule | Why |
|---|---|
| Require a pull request before merging | Nothing goes in without a PR. |
| Required approvals: 1+ | The human PR approval (one of the flow's seven). |
| Dismiss stale approvals on new commits | If the code changes, it needs approval again. |
| Require status checks to pass | `ai-flow-checks`, tests, architecture rules and migrations. |
| Block force pushes | Protects history, including the TDD evidence in commits. |
| CODEOWNERS (optional) | The tech lead reviews architecture or migration changes. |

### 9. GitHub Actions checks

- **`ai-flow-checks`** (provided by the plugin: `/ai-flow:setup` copies it to `.github/workflows/ai-flow-checks.yml`): fails the PR if the title/description has no `AB#<id>`, or if closing keywords appear before `AB#` in the title, description or any commit.
- **Tests, architecture rules and migrations**: depend on the stack; define them before the pilot. Without the architecture check, that rule is only documented.
- **Test environment for the PO**: auto-deploy after merging to `main`, and post the URL to test on the PR or the work item.

Mark all of them as required status checks in the ruleset (step 8).

---

## Part 3 — Each person's machine

| Who | Needs |
|---|---|
| Everyone | Claude Code (desktop app or terminal) and the `ai-flow` plugin, which ships the Azure DevOps MCP. Sign in with the **work** account the first time it's used. |
| PO / PM | BMAD (`bmad-core-tools`, `bmad-method`). Declared in the repo's `.claude/settings.json`, so Claude Code offers it on opening the repo. |
| Devs | Superpowers or Spec Kit, `gh` authenticated (`gh auth login`), and `git config user.email` equal to their Azure DevOps account (`take-task` uses it to assign the story). |

Finally, point the repo at the new project: in `.claude/ai-flow.json`, set `"project"` to the new project's name.

---

## Considerations

- **Bypass rules permission.** Rules don't apply to anyone with *Bypass rules on work item updates* (usually administrators) or to API calls with `bypassRules`. The agent acts with the dev's identity through the MCP, so **no dev or PO should have that permission**. Check the project administrators group.
- **The MCP doesn't bypass rules.** If `take-task` tried to close a story, Boards would reject it. That's the real guarantee that only the PO closes; the plugin's instructions are the first layer.
- **Licenses.** POs can use the free *Stakeholder* license (create and edit stories, change states). Devs need *Basic*. Confirm a Stakeholder can use the MCP with their account before assigning licenses.
- **Entra accounts.** The MCP's interactive sign-in works with Entra work accounts; personal Microsoft accounts (MSA) may fail.
- **Epics and Features don't change.** The new states are only for User Story (and Bug, if you decide so).
- **PR links come from the GitHub app, not the MCP.** The MCP's PR-linking tools only work with Azure Repos. If the Azure Boards app isn't installed on a repo, its PRs won't show on the story.
- **Test it before the pilot.** With an account outside `Product Owners`, try to close a story and to move one to Ready: both must fail. Open a PR with `Fixes AB#<id>`: `ai-flow-checks` must fail.
- **Renaming states later** breaks the flow until `.claude/ai-flow.json` is updated. Decide the names once.
