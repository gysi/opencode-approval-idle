# opencode-approval-idle

Keep OpenCode approval prompts from interrupting a message you're writing. New prompts wait until you send the message, clear the draft, or release them manually. Pausing your typing does not end the hold.

Local, private plugin for one OpenCode terminal UI (TUI) on Linux.

## How it works

- Start typing or paste into an existing chat session before an approval arrives.
- When an approval is waiting, the input footer shows a tinted **△ Approval waiting** badge and **send or clear your draft**. No popup or focus change is needed.
- Send with ordinary Enter: once OpenCode accepts the message, the held approval can appear. Starting another draft keeps a hold for that new draft.
- Delete only part of the draft: keep waiting. Delete everything: show the approval without sending a message.
- To review approvals while keeping your draft, use **Approval idle: release held prompts** in the command palette.

The plugin only delays showing approvals. You still choose Allow or Deny using OpenCode's normal controls. It does not change permission rules, log or transmit your draft text, or save drafts across exits. No separate server is needed.

## Install locally

From this checkout:

```sh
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

Preserve your other plugins and settings. One entry loads both the service and terminal components; no npm linking or separate TUI entry is needed. Configuration changes reload automatically; use `/reload` if needed.

To disable the plugin, remove only its entry and reload. Leave your permission rules unchanged.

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

This plugin is not a guarantee against accidental approval. See [development notes](docs/README.md) for architecture, checks, and detailed limitations.

## License

MIT © 2026 gysi.
