# Approval holds during navigation

Slug: NAV
Status: **Completed** — 2026-12-26

## Problem

After sending a message, press Down to browse running subagents or shell commands, then Up to return to the empty input. A later approval can stay hidden until another keypress, such as Left. Opening a subagent to watch it raises a related concern: the user might spend a long time there without returning to the parent input.

In the [original TUI handlers](https://github.com/gysi/opencode-approval-idle/blob/v0.1.0/src/tui.ts#L143-L258), Down could start a hold before OpenCode moved focus. The deferred emptiness check skipped an editor that had lost focus. Up could arrive while the list still owned input, leaving the heartbeat to renew the hold. The fix rechecks the input when focus returns, including when OpenCode replaces the editor.

## Default behavior

- **Browse:** Defer new approvals while browsing or switching between Subagents, Shell, Jobs, and Terminals. Keep deferring while viewing shell output and when returning from the output dialog to the tabs.
- **Return to the parent input:** If it is empty, end the navigation hold without another keypress. If OpenCode restores a draft or recalls a message from history, protect it until sent, cleared, or manually released.
- **Open a subagent:** End the navigation hold when the selected child session opens, even if the parent editor never regains focus. With an unfinished parent draft, keep approvals deferred for the parent and its subagents.
- **Preserve manual holds and pending submissions:** Navigation alone cannot release either. Keep the existing manual release command and ordinary Enter submission behavior.

The plugin only delays existing `ask` requests. OpenCode controls where a released request appears and the user still makes the decision.

## Configuration

The plain `"opencode-approval-idle"` entry keeps both defaults. To customize them, use the [plugin options object](https://opencode.ai/docs/build/plugins#load) in place of that entry:

```jsonc
{
  "package": "opencode-approval-idle",
  "options": {
    "deferWhileNavigating": true,
    "deferWhileViewingSubagentWithDraft": true,
  },
}
```

- `deferWhileNavigating: false` removes the hold for browsing all four tabs and viewing shell output. A real draft still protects the session.
- `deferWhileViewingSubagentWithDraft: false` lets **only the subagent being viewed** show its own waiting and new approvals despite a parent draft. The parent and other subagents stay protected. Switching away ends the exception for future requests.

Both settings are independent booleans. Neither overrides an explicit manual hold or a pending submission. Recovery on return to an empty input always applies.

**Limit of the subagent exception:** Once OpenCode publishes a request, the plugin cannot hide it again. If the user returns to the parent without answering, the same request may appear there despite the unfinished draft. This transition was not verified live.

## Implementation and verification

Run the [development checks](../README.md#development-commands) after each stage. Record the host version and user observations separately from static results. Keep input observation passive, use only public APIs, and never capture draft text or key contents. No typing timeout is needed.

### 1. Compatibility and focus recovery

Source inspection shows a difference between the [original host](https://github.com/anomalyco/opencode/blob/v2.1.4/packages/tui/src/routes/session/index.tsx#L201-L211), which excludes permission prompts in child views, and the [installed release at review time](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/tui/src/routes/session/index.tsx#L230-L246), which can show a child's own requests there. The latter also [saves and restores draft text when replacing the editor](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/tui/src/component/prompt/index.tsx#L810-L848).

- [x] Align the plugin API and development dependencies with the installed host. Review OpenTUI and Solid peer ranges, update the lockfile, build, and check both entry point imports separately from the focus fix.
- [x] In `src/tui.ts`, observe `focused_editor` and recheck the active parent input after native focus handling and draft restoration settle. Attach to replacement editors and detach stale listeners. Check the session, editor, and draft generation before releasing. Cancel outstanding callbacks on cleanup.
- [x] **Manual:** Confirm ordinary draft deferral works in OpenCode with the service and TUI running.
- [x] **Manual:** With the defaults, send a message, press Down then Up with an empty input, and wait. Check an approval already waiting on return and one arriving later. Neither should need Left.
- [x] **Manual:** Verify draft restoration, history recall, long typing pauses, partial and full deletion, ordinary sending, manual hold on empty input through navigation, and manual release.
- [ ] **Manual:** Send and immediately start another draft before the first message is accepted. The timing window was too short to exercise manually. This remains an optional check.

### 2. Navigation and subagent options

- [x] Inspect public types and host source for route, session root, input mode, and reachable commands. Both the picker and child view can use `composer` mode. Check the actual session ID before treating a selection as an opened child. Verify host event ordering during the manual checks below.
- [x] Track navigation separately from drafting, manual holds, and pending sends. Determine parent draft presence from read-only buffer positions while the parent editor is available. A missing parent editor or an empty child editor cannot establish that the parent draft is empty. Validate both boolean options from the plugin context.
- [x] In `src/rpc.ts`, `src/index.ts`, and `src/gate.ts`, scope the optional exception to the viewed child's session ID within the same root and location. Recheck already waiting requests when the view changes. Clear the exception on departure without releasing the family's hold.
- [x] **Manual:** Browse and switch between navigation tabs, open shell output, and return to the tabs. Verify continuous deferral until returning to an empty input.
- [x] **Manual:** Verify a subagent's approval can appear while viewing it with an empty parent input. Repeat with a parent draft, return to the restored draft, and clear it to reveal the approval.
- [ ] **Manual:** Set `deferWhileNavigating` to `false` alone. Check that browsing the tabs with an empty input no longer defers approvals and that an unfinished draft still does.
- [ ] **Manual:** Disable the subagent option alone, then both options. Check that only the viewed child's requests appear. Try switching children and returning to the parent with an unanswered request if the host permits it. Record the observed behavior for the README. Verify manual holds and pending submissions still take precedence.

### 3. Waiting indicator

- [x] Keep the existing `prompt.footer.status` badge. When navigation or subagent viewing hides the footer, use `session.composer.top` for a single compact `△ Approval waiting · return to your draft` hint. Omit the draft instruction when there is no draft. Show it only for actual waiting approvals in the current session family. Add no popups, shortcuts, or reserved blank rows.
- [x] **Manual:** Check the waiting indicator while browsing and watching a child. Verify that returning to the draft restores the normal footer badge and clearing the draft reveals the approval.
- [x] Document the settings, draft tracking, and the limit on recalling a published child request in the project README and development notes.

## Verification results

- **Static checks:** The installed CLI reported OpenCode 2.6.7. Typechecking, formatting, and compilation passed at each stage. Bun imported both built entry points. A frozen install confirmed the lockfile.
- **In-memory checks:** Exercised all four option combinations with simulated focus, route, keymap, and admission events. Checked replacement editors, navigation under a modal, sending followed by a new draft, manual holds, stale queued exceptions, indicator selection, and listener cleanup. Separately checked the gate with waiting and new requests from different family members.
- **Live OpenCode, 2026-12-26:** The user confirmed the original Down → Up issue is resolved, including for an approval arriving after returning to empty input. Default navigation, shell output, subagent viewing with and without a draft, both waiting indicators, and the regression checks above passed. The rapid follow-up draft and non-default option combinations have only been exercised in memory.
- **Release scope:** The unchecked manual scenarios were deferred for 0.2.0. They remain unverified in a live TUI.
