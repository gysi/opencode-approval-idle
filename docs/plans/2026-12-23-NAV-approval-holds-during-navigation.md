# Approval holds during navigation

Slug: NAV
Status: **Planned**

## Problem

After sending a message, press Down to browse running subagents or shell commands, then Up to return to the empty input. A later approval can stay hidden until another keypress, such as Left. Opening a subagent to watch it raises a related concern: the user might spend a long time there without returning to the parent input.

The likely cause is in [the TUI key and buffer handlers](../../src/tui.ts). Down can start a hold before OpenCode moves focus. The deferred emptiness check skips an editor that has lost focus. Up can arrive while the list still owns input, so it schedules no new check. The heartbeat then keeps the hold alive. This explains the reported sequence; the exact host event order still needs verification.

## Default behavior

- **Browse:** Defer new approvals while browsing or switching between Subagents, Shell, Jobs, and Terminals. Keep deferring while viewing shell output and when returning from the output dialog to the tabs.
- **Return to the parent input:** If it is empty, end the navigation hold without another keypress. If OpenCode restores a draft or recalls a message from history, protect it until sent, cleared, or manually released.
- **Open a subagent:** End the navigation hold when the selected child session opens, even if the parent editor never regains focus. With an unfinished parent draft, keep approvals deferred for the parent and its subagents.
- **Preserve manual holds and pending submissions:** Navigation alone cannot release either. Keep the existing manual release command and ordinary Enter submission behavior.

The plugin only delays existing `ask` requests. OpenCode controls where a released request appears and the user still makes the decision.

## Configuration

The plain `"opencode-approval-idle"` entry will keep both defaults. To customize them, use the [plugin options object](https://opencode.ai/docs/build/plugins#load) in place of that entry:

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

**Limit of the subagent exception:** Once OpenCode publishes a request, the plugin cannot hide it again. If the user returns to the parent without answering, the same request may appear there despite the unfinished draft. Verify whether the host allows that transition and document the observed behavior.

## Implementation and verification

Run the [development checks](../README.md#development-commands) after each stage. Record the host version and user observations separately from static results. Keep input observation passive, use only public APIs, and never capture draft text or key contents. No typing timeout is needed.

### 1. Compatibility and focus recovery

Source inspection shows a difference between the [original host](https://github.com/anomalyco/opencode/blob/v2.1.4/packages/tui/src/routes/session/index.tsx#L201-L211), which excludes permission prompts in child views, and the [installed release at review time](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/tui/src/routes/session/index.tsx#L230-L246), which can show a child's own requests there. The latter also [saves and restores draft text when replacing the editor](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/tui/src/component/prompt/index.tsx#L810-L848).

- [ ] First align the plugin API and development dependencies with the installed host. Review OpenTUI and Solid peer ranges and update the lockfile. Check the build and basic plugin loading separately from the focus fix. Record compatibility only for versions verified.
- [ ] In `src/tui.ts`, observe `focused_editor` and recheck the active parent input after native focus handling and draft restoration settle. Attach to replacement editors and detach stale listeners. Check the session, editor, and draft generation before releasing. Cancel outstanding callbacks on cleanup.
- [ ] **Manual:** With the plain plugin entry, send a message, press Down then Up with an empty input, and wait. Check an approval already waiting on return and one arriving later. Neither should need Left.
- [ ] **Manual:** Verify draft restoration, history recall, long typing pauses, partial and full deletion, manual hold and release, and sending followed immediately by a new draft.

### 2. Navigation and subagent options

- [ ] Verify how the current route, session root, input mode, and reachable commands change across tabs, the shell output dialog, and a selected subagent. Both the picker and child view can use `composer` mode. Check the actual session ID before treating a selection as an opened child. If public signals are insufficient, record the limitation before offering the affected option.
- [ ] Track navigation separately from drafting, manual holds, and pending sends. Determine parent draft presence from read-only buffer positions while the parent editor is available. A missing parent editor or an empty child editor cannot establish that the parent draft is empty. Validate both boolean options from the plugin context.
- [ ] In `src/rpc.ts`, `src/index.ts`, and `src/gate.ts`, scope the optional exception to the viewed child's session ID within the same root and location. Recheck already waiting requests when the view changes. Clear the exception on departure without releasing the family's hold.
- [ ] **Manual:** Browse all four tabs, switch between them, open shell output, and return to the tabs. Verify continuous deferral until returning to an empty input. Repeat with `deferWhileNavigating` disabled.
- [ ] **Manual:** Open a subagent with an empty parent input. Check a waiting child approval and a new one without returning to the parent. Repeat with a parent draft and verify both wait until the draft is sent, cleared, or manually released.
- [ ] **Manual:** Disable the subagent option alone, then both options. Check that only the viewed child's requests appear. Try switching children and returning to the parent with an unanswered request if the host permits it. Verify manual holds and pending submissions still take precedence.

### 3. Waiting indicator

- [ ] Keep the existing `prompt.footer.status` badge. When navigation or subagent viewing hides the footer, use `session.composer.top` for a single compact `△ Approval waiting · return to your draft` hint. Omit the draft instruction when there is no draft. Show it only for actual waiting approvals in the current session family. Add no popups, shortcuts, or reserved blank rows.
- [ ] **Manual:** Check the indicator with and without a waiting approval while browsing and watching a child. Verify that returning to the input restores the normal badge without duplication, and that releasing the last waiting approval removes the hint.
- [ ] Update the project README and development notes with verified settings, behavior, and host limitations, including what happens to an unanswered child request.
