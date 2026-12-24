# Agent guidance

Read [README.md](README.md) and [docs/README.md](docs/README.md) before changes. Read an active plan when it covers the requested task. Consult completed plans only when historical context helps. Unchecked items do not authorize unrelated work.

- The plugin may delay an existing `ask` request. It must never answer a request or change permission rules or decisions.
- Observe keyboard/paste activity passively. Never consume, prevent, replay, log, or send key contents. Send only session IDs over the authenticated public RPC client with an explicit location.
- Use public OpenCode and OpenTUI APIs. Match official OpenCode documentation and published types to the `@opencode/plugin` version in [package.json](package.json). Flag discrepancies if the online docs cover a newer release.
- Isolate host tests from the user's projects and configuration. Never answer real pending permissions or call external models in tests.
- Do not stage, commit, configure Git identity, add remotes, publish, enable the plugin, or edit live OpenCode configuration without explicit authorization.
- Follow the [plan conventions](docs/README.md#plan-conventions) and keep the relevant plan and index in sync. Use the plan slug as the [commit scope](docs/README.md#commit-messages) or omit it for unrelated changes.
- MIT license, copyright gysi. Keep generated output, dependencies, credentials, and personal paths out of Git.
