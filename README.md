# opencode-approval-idle

Keep OpenCode approval prompts from interrupting a message you're writing. New prompts wait until you send the message, clear the draft, or release them manually. Pausing your typing does not end the hold.

OpenCode V2 plugin for one local terminal UI (TUI) on Linux.

## How it works

- Start typing or paste into an existing chat session before an approval arrives.
- When an approval is waiting, the input footer shows a tinted **△ Approval waiting** badge and **send or clear your draft**. No popup or focus change is needed.
- Send with ordinary Enter: once OpenCode accepts the message, the held approval can appear. Starting another draft keeps a hold for that new draft.
- Delete only part of the draft: keep waiting. Delete everything: show the approval without sending a message.
- To review approvals while keeping your draft, use **Approval idle: release held prompts** in the command palette.

The plugin only delays showing approvals. You still choose Allow or Deny using OpenCode's normal controls. It does not change permission rules, log or transmit your draft text, or save drafts across exits. No separate server is needed.

## Install

```sh
opencode plugin add opencode-approval-idle
```

Alternatively, add `"opencode-approval-idle"` to the existing `plugins` array in your global `opencode.jsonc`. One entry loads both the service and terminal components. Keep your other plugins and permission rules unchanged.

If you already use a local checkout, remove its path entry before adding the npm package so the plugin is not loaded twice. Configuration changes reload automatically; use `/reload` if needed.

To uninstall, run `opencode plugin remove opencode-approval-idle`, or remove the entry you added manually and reload.

### From source

Clone the repository and build it:

```sh
git clone https://github.com/gysi/opencode-approval-idle.git
cd opencode-approval-idle
bun install --frozen-lockfile --ignore-scripts
bun run build
```

Add the checkout's absolute directory path to the existing `plugins` array in your global OpenCode `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-approval-idle"],
}
```

No npm linking or separate TUI entry is needed. To disable a source installation, remove only its path entry and reload.

## Navigation and options

By default, approvals wait while you browse **Subagents**, **Shell**, **Jobs**, or **Terminals**, including while you view shell output. Returning to an empty input or opening a subagent with no parent draft ends that hold. You don't need to press another key.

With an unfinished parent draft, approvals stay deferred even when you open a subagent. When the input footer is hidden, **△ Approval waiting** appears above the tabs for a waiting request. **Return to your draft** appears alongside it if you have one.

Both settings default to `true`. To change them, replace your existing plugin entry with one object, keeping the same package name or checkout path:

```jsonc
{
  "package": "/absolute/path/to/opencode-approval-idle",
  "options": {
    "deferWhileNavigating": true,
    "deferWhileViewingSubagentWithDraft": true,
  },
}
```

- `deferWhileNavigating: false` lets approvals appear while browsing when there is no draft.
- `deferWhileViewingSubagentWithDraft: false` lets the subagent you're watching show its own approvals despite a parent draft. Parent and sibling requests still wait. **An unanswered request may follow you back to the parent.** Once OpenCode displays it, the plugin cannot hide it again.

Neither option overrides a manual hold or a pending submission.

## Commands

Open the command palette and search for **Approval idle**:

| Command                          | Action                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| **hold prompts while composing** | Manually hold new approvals for the current chat, including before typing.             |
| **release held prompts**         | Release all holds owned by this TUI, without sending a message or answering approvals. |
| **status**                       | Show the number of draft holds and approvals waiting.                                  |

A manual hold on an empty field stays until you release it, or type and then clear the draft. Starting to type and clearing input are silent; command results and connection errors can show toasts.

## Supported scope and limits

- **One local TUI, existing chat sessions, ordinary Enter submission.** Multiple clients, remote use, and overlapping submissions are not supported.
- **New permission prompts only.** Already visible approvals and question forms are not covered. An approval arriving at the exact moment you start typing may appear before the plugin can hold it.
- **Normal chat input.** Home-screen input, shell mode, external editors, alternate send shortcuts, and drafts already present when the plugin loads are not reliably detected. Manual hold/release can help where automatic detection is unavailable.
- If the terminal stops communicating with the service, held approvals can appear after about thirty seconds. A pause in typing does not cause this: the plugin keeps the hold alive automatically.
- If an approval remains hidden after sending, use the release command. Reloading or disabling the plugin can interrupt held operations.

In these cases a prompt can still appear while you're typing, and a keypress could answer it by accident.

For architecture and development checks, see the [development notes](https://github.com/gysi/opencode-approval-idle/blob/main/docs/README.md).

## License

MIT © 2026 gysi.
