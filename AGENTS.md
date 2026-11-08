# Agent guidance

This is a private, experimental OpenCode V2 server + TUI plugin. Read `README.md`, `docs/README.md`, and the active `IDLE` plan before changes. Use TypeScript, ESM, Bun, and ordinary async functions. The API target is OpenCode 2.1.4; type compatibility is not proof of real-host behavior.

- Never approve, reject, rewrite permission rules, or change a permission evaluation's effect. Delay only existing `ask` evaluations; native OpenCode still owns the decision.
- Observe keyboard/paste activity passively. Never consume, prevent, replay, log, or send key contents. Send only session IDs over the authenticated public RPC client with an explicit location.
- No private host imports, render-tree manipulation, or core patches. Do not promise race-free focus handover, question-form coverage, remote support, or multi-client safety.
- Keep timing state in memory, bound activity batches, clean up listeners/timers/transports, and reject held hook waits on unload rather than treating cleanup as permission approval.
- Use official V2 docs, matching published types, and isolated host tests. Tests must not mutate the user's projects/configuration, answer real pending permissions, or call external models.
- Each source-changing tool call changes one file, sequentially. Do not bypass this with shell scripts, redirection, bulk formatters, or generated source. Ask before inherently multi-path operations. Commands also run sequentially.
- Do not stage, commit, configure Git identity, add remotes, publish, enable the plugin, or edit live OpenCode configuration without explicit authorization.
- Keep plans honest: automated tests do not count as real-host or user acceptance. Use Conventional Commits with `IDLE` as the scope when proposing commit messages.
- MIT license, copyright gysi. Keep generated output, dependencies, credentials, and personal paths out of Git.
