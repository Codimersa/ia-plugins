---
name: sync
description: For devs. Finds your stories and bugs that are still in progress in Azure Boards but whose GitHub pull request is already merged, and moves them to pending acceptance with a comment for the PO, all at once. Use after merging PRs, or when someone says "sync my stories", "update the board", "what did I forget to move" or "move my merged stories".
---

# Sync your merged work with Azure Boards

Talk to the user in their language (the team works in Spanish).

**Azure DevOps tool names.** This plugin ships the Azure DevOps MCP, so its tools are named `mcp__plugin_ai-flow_azure-devops__<tool>`. If the repo also configures it in `.mcp.json`, they appear as `mcp__azure-devops__<tool>`. Below they are written as `mcp__azure-devops__<tool>`: use whichever prefix is available, with the same tool name and parameters.

**Fixed rules:**
- Only touch work items assigned to the signed-in account.
- The only story transition this skill makes is `inProgress` → `pendingAcceptance`. Never move anything to `closed`: only the PO does that.
- Never write code, merge a PR or change a branch here.
- One confirmation from the dev before changing anything in Boards.

## 1. Prepare

1. Read `.claude/ai-flow.json`. If it doesn't exist, run this plugin's `setup` skill and stop.
2. Check `gh auth status`. If it fails, ask the dev to run `gh auth login` and stop.

## 2. Find your work in progress

Run `mcp__azure-devops__wit_query`, action `wiql`, in the configured `project`:

```
SELECT [System.Id] FROM WorkItems
WHERE [System.TeamProject] = @project
  AND [System.AssignedTo] = @Me
  AND [System.State] = '<states.inProgress>'
  AND [System.WorkItemType] IN ('<workItemTypes.story>', '<workItemTypes.bug>')
```

Leave the bug type out if `workItemTypes.bug` is empty. Read the items with `wit_work_item`, action `get_batch` (title, state, rev, and relations to find the child Tasks). If there are none, say so and stop.

## 3. Find each one's pull request

For each work item, in the configured `repository`:

```
gh pr list --repo <repository> --state all --search "AB#<id> in:title,body" --json number,title,url,state,mergedAt,headRefName,baseRefName
```

If nothing is found, look for a branch that contains `AB<id>` (`gh pr list --state all --head <branch>`). Count only PRs whose base is `baseBranch`. Classify:

| Situation | Result |
|---|---|
| At least one PR merged and none open | **Ready to move** |
| A PR is open (even if another is merged) | Waiting for review: don't move it |
| Every PR was closed without merging | Don't move it; say so |
| No PR | Still in development: don't move it |

## 4. Show and confirm

Show one table with every item: ID, type, title, PR (number and state) and what you'll do. Then ask once whether to move the "ready to move" ones. The dev can exclude any of them.

## 5. Apply

For each confirmed item:

1. Read its child Tasks (`get_batch`) and move the ones still open to `taskStates.done`: their work is in the merged PR. If a Task clearly isn't in the PR (the dev says so), leave it open and don't move the story.
2. Move the item to `pendingAcceptance` with `mcp__azure-devops__wit_work_item_write`, action `update`: a `test` of `/rev` with the revision you read, then `replace` `/fields/System.State`. If the `/rev` test fails, someone changed it meanwhile: skip it and say so.
3. Read the item back (`wit_work_item`, action `get`) and check its state is `pendingAcceptance`. A call without an error isn't proof: a board rule can undo it. If it isn't, report it under "failed" with the state the board shows, and don't post the comment.
4. Add a comment for the PO with `mcp__azure-devops__wit_work_item_comment_write`: the merged PR link, what was delivered (from the PR description), where to test it and the acceptance criteria to validate.

If a call fails, don't retry in a loop. Continue with the next item.

## 6. Report

End with a table: moved (with links `https://dev.azure.com/<organization>/<project>/_workitems/edit/<id>`), waiting for review, still in development, and failed. Remind the dev that the PO tests and closes each story.
