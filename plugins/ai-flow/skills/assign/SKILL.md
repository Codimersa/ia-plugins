---
name: assign
description: For POs. Releases a story or bug to the devs without opening Azure Boards, moving it from draft to the ready state and assigning it to a person, after checking it against the story contract. Also reassigns a story that is already ready. Works only on a machine set up with the PO role. Use when the PO says "move story 123 to To Do", "approve story 123", "assign 123 to Ana", "release these stories" or "give this story to a dev".
argument-hint: "<id> [more ids] [person]"
---

# Release a story to the devs and assign it

Talk to the user in their language (the team works in Spanish). The person using this skill is a PO, not a dev: avoid technical jargon.

**Azure DevOps tool names.** This plugin ships the Azure DevOps MCP, so its tools are named `mcp__plugin_ai-flow_azure-devops__<tool>`. If the repo also configures it in `.mcp.json`, they appear as `mcp__azure-devops__<tool>`. Below they are written as `mcp__azure-devops__<tool>`: use whichever prefix is available, with the same tool name and parameters.

Moving a story to `ready` is the PO's approval: it says "this is what I want built, a dev can start". This skill is the PO doing that from here instead of in Boards. It is never a step of another skill, and never something to do on your own initiative.

**Fixed rules:**
- **Only the PO.** The plugin's guard allows this move only on a machine whose saved role is `po` (`/ai-flow:setup po`). If the guard blocks the call, don't look for a way around it: tell the user what it said.
- **Only `draft` → `ready`, and the assignee.** Never move anything to `closed` or to any other state here, and never change a story's text.
- **One explicit "yes" before changing anything**, after showing exactly what will change. An ID in the arguments is a request to look at the story, not the approval.
- Never write code or touch the repo's files.

## 1. Prepare

1. Read `.claude/ai-flow.json`. If it doesn't exist, run this plugin's `setup` skill and stop.
2. Read the role from `~/.claude/ai-flow.user.json` (on Windows, `%USERPROFILE%\.claude\ai-flow.user.json`). If the file doesn't exist, no role is saved yet: say so, and that a PO runs `/ai-flow:setup po` once and then repeats this command. If it holds another role, say in plain words that releasing a story is the PO's decision, so this command works only where the PO set up the plugin, and that they should ask the PO. Either way stop, and don't change the role for them.
3. From `$ARGUMENTS` take the IDs (`123`, `#123` or `AB#123`; one or several) and, if there is more text, the person (a name or an email). With no ID, list the PO's candidates and ask which ones: `mcp__azure-devops__wit_query`, action `wiql`, `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.State] = '<states.draft>' AND [System.WorkItemType] IN ('<workItemTypes.story>', '<workItemTypes.bug>') ORDER BY [Microsoft.VSTS.Common.BacklogPriority]` (leave the bug type out if it isn't configured).

## 2. Read each item and check it

Read each one with `mcp__azure-devops__wit_work_item`, action `get` and `expand` `All`: type, title, state, `rev`, assignee, description, acceptance criteria and links. `get_batch` returns only the short fields, so it isn't enough here. An item with no `System.AssignedTo` has nobody assigned.

| What you find | What to do |
|---|---|
| A story or bug in `draft` | Candidate to release. Check it against the contract (below). |
| A story or bug already in `ready` | Say it's already released. Only its assignee can change: it goes on to steps 3 to 5 with the state untouched, and without the contract check. |
| `inProgress` or later | Leave it out: a dev already has it. Say who. |
| A Task, an Epic or a Feature | Leave it out. For an epic or feature, list its stories in `draft` and ask which ones. |

**Contract check.** Read the contract (the `contract` path; if missing, `${CLAUDE_PLUGIN_ROOT}/references/story-contract.md`) and check each candidate the way a dev's `take-task` will: acceptance criteria that can be tested, scope, design, architecture and migrations for a story; steps to reproduce, expected and actual result for a bug. A story that doesn't meet it will be sent back by the first dev who takes it, so say exactly what's missing, per story. Two more things a PO wants to know before releasing: the state of each story it depends on (a story whose dependency isn't done can be released, but say so), and its size if it looks like more than the contract allows. These are remarks, not faults. It's the PO's call: they can fix it in Boards first (recommended), or release it anyway with an explicit "yes" for that story.

## 3. Find the person

Assigning is optional: a released story with no assignee is for whichever dev takes it first.

- **A person was given:** look them up with `mcp__azure-devops__core_get_identity_ids` and the name or email as `searchFilter`. The search matches a full name or an email, not a first name alone, and answers "no identities found" as an error. With no match, ask the PO for the full name or the work email and search again; never guess, and never assign to someone the directory didn't return. One match: confirm it by name. Several: ask which one, showing the name and, only to tell them apart, the email.
- Each result has a display name and a `descriptor` that ends in `\<email>`. That email is the value to assign. Never show the descriptor.
- **No person was given:** ask once whether to assign the stories to someone or leave them open for the team.
- Several stories can go to different people: accept "123 to Ana, 124 and 125 to Luis".

## 4. Confirm

Show one table and ask once:

| ID | Title | State | Assigned to | Contract |
|---|---|---|---|---|
| 123 | … | New → To Do | (nobody) → Ana Pérez | Meets it |
| 124 | … | To Do (no change) | (nobody) → Ana Pérez | — |
| 125 | … | New → To Do | (nobody) | Missing: … |

Use the board's real state names. The PO can take any row out. Without an explicit "yes", change nothing.

## 5. Apply

For each confirmed item, one call to `mcp__azure-devops__wit_work_item_write`, action `update`: a `test` of `/rev` with the revision you read; `replace` `/fields/System.State` with the `ready` state (only if it was in `draft`); and `add` `/fields/System.AssignedTo` with the person's email from step 3 (only if one was chosen). If the `/rev` test fails, someone changed the story meanwhile: read it again, show what changed and ask before retrying.

Then read each item back (`get`) and compare the state and the assignee with what was asked. A call without an error isn't proof: a board rule can undo it. If it doesn't match, say what the board shows; don't report it as done.

If a call fails, don't retry in a loop. Continue with the next item.

## 6. Report

A table with what was released and to whom (links `https://dev.azure.com/<organization>/<project>/_workitems/edit/<id>`), what was left out and why. Remind the PO of what comes next: the dev takes it with `/ai-flow:take-task <id>`; when the work is merged it comes back to them in `pendingAcceptance` to test, and closing it is still done in Boards.
