# Development

Approval prompts are deferred while a message is being drafted. A TUI component detects composition, and a service component delays new approval prompts. Both are part of one package and communicate through OpenCode's authenticated, location-scoped RPC. No OpenCode source changes or separate server process are required.

The [project README](../README.md) and source describe current behavior. [Active plans](#active-plans) describe intended changes. [Completed plans](#completed-plans) preserve earlier decisions and verification results.

## Development commands

```sh
bun install --frozen-lockfile --ignore-scripts
bun run typecheck
bun run format:check
bun run build
```

The checks validate types, formatting, and compilation. They do not start OpenCode, call models, or exercise permissions. No automated behavioral suite is included. Compiled output and dependencies are ignored by Git. npm includes the compiled files through the package's `files` allowlist; building or packing does not publish anything.

## Packaging and releases

`prepack` rebuilds `dist/` before npm packs or publishes the project. The release contains compiled JavaScript, declarations, root entry files, README, license, and package metadata. Source, development notes, dependencies, and local settings are not included. Registry installations use the prebuilt files and do not run the compilation step.

Use `npm pack --dry-run` to inspect the package contents before releasing. Publish the checked package to npm, and keep the corresponding source commit and version tag on GitHub. Generated output and package archives stay out of Git; no release artifact needs to be committed or uploaded to GitHub.

The npm package is the normal installation channel. Keep local-directory installation for development. `prepack` can also run for Git dependencies, so installing directly from GitHub may require build tools and should not be treated as equivalent to the prebuilt npm release.

## Architecture

- `src/index.ts`: service plugin, RPC registration, permission hook, session ancestry, lifecycle.
- `src/gate.ts`: in-memory draft holds and permission-hook waits.
- `src/rpc.ts`: shared public RPC contract; no key or draft payloads.
- `src/tui.ts`: passive activity and buffer-emptiness detection, serialized RPC, heartbeat, admission-event handling, palette commands, and a reactive `prompt.footer.status` contribution for actual held approvals. Routine hold start and input clearing stay silent; only connection failures and explicit palette-command results use toasts.
- `src/footer.ts`: tinted waiting badge and muted send/clear instruction. It uses theme tokens, allows the instruction to wrap below the badge on narrow terminals, and owns no input handlers.
- Root `index.js` and `tui.js`: local-directory loaders for `dist`.

The service waits inside the public `permission.evaluate` hook, only for existing `ask` evaluations. It does not change their effect or send permission replies. Same-location child-session ancestry is checked so a parent's draft can hold a child's approval.

The footer is appended through `prompt.footer.status`, without replacing native content or adding input handlers. Solid signals keep it reactive. OpenTUI and Solid remain host-runtime imports rather than being bundled into another UI runtime; dependency versions are defined in `package.json`.

## Composition and submission

Editing and paste are observed without consuming or replaying input. Detection runs in an existing chat when the native submit command is reachable in base input mode. RPC updates contain client/session identifiers, sequence and composition counters, and an active flag; no draft or key contents are sent.

Ordinary Enter records the current composition counter. The hold is released when a same-session `session.inbox.enqueued` event reports an accepted user message. Editing after Enter starts a new composition so that the earlier message does not release the new draft's hold. This is session-based tracking, not exact identification of which client sent a message; multiple clients and overlapping submissions are outside the supported scope.

Empty input is detected through read-only OpenTUI buffer positions (`getLineCount()` and `getEOL()`), after native editing callbacks finish. OpenCode clears submitted input before accepting the message, so that automatic clear is ignored while submission is pending. A manual hold can remain on initially empty input. Manual release clears every hold owned by the TUI.

The TUI refreshes active holds every five seconds. A hold expires after thirty seconds without an update, preventing a dead terminal from hiding prompts indefinitely. Typing pauses do not stop these updates. Unloading the service component rejects its pending hook waits; TUI cleanup attempts to release its holds. Neither path answers an approval.

## Detailed limitations

- Existing visible approvals and question forms cannot be deferred. A hold sent at the same moment an approval arrives may reach the service too late.
- Home-screen composition, shell mode, external-editor edits, alternate submission bindings, and drafts present before plugin load are not reliably detected.
- Navigation in a nonempty editor may conservatively establish a hold. Only the focused composer is checked for clearing; clearing an unfocused editor can require manual release.
- If the accepted-message event is not received, the hold may remain until input is cleared or the release command is used.
- Session switching, narrow terminals, attachments-only drafts, stashing, failed sends, and subagent-specific behavior have not been individually verified. Child-session support is limited to the same location. Remote and multi-client use are unsupported.
- Draft persistence belongs to OpenCode; this plugin neither copies nor saves draft text.

## References

- [V2 server plugins and permission hook](https://opencode.ai/v2/docs/build/plugins), [TUI plugins](https://opencode.ai/v2/docs/build/plugins/cli), and [RPC](https://opencode.ai/v2/docs/build/plugins/rpc).
- [OpenCode source baseline](https://github.com/anomalyco/opencode/tree/68bc26b7da1990ce10ffecfbc1e09eb13aa5d824): native composer clearing and permission presentation behavior.
- [Issue #56156](https://github.com/anomalyco/opencode/issues/56156) discusses typing during permission/form prompts. Saved drafts are distinct from preserving subsequent input ownership.

## Active plans

- `NAV`: [Approval holds during navigation](plans/2026-12-23-NAV-approval-holds-during-navigation.md) — **Planned**. Check host compatibility and fix focus recovery, make deferral configurable across navigation tabs and subagent views, and show waiting approvals when the input footer is hidden.

## Completed plans

- `IDLE`: [Defer approvals while drafting](plans/2026-10-27-IDLE-hold-until-send.md) — **Completed**. Initial proof of concept and manual results for draft detection, approval deferral, and the footer badge.

## Plan conventions

Create a plan for a substantial feature or a fix that needs investigation or design decisions. Small, straightforward changes can skip the plan.

1. **Create and index.** Use `docs/plans/YYYY-MM-DD-SLUG-descriptive-name.md` with the creation date and a short, stable uppercase slug. Start with a letter and use only letters and digits. Keep slugs unique across all plans, including dropped work. Link the file under Active plans with status **Planned**.
2. **Describe the work.** Include a title, `Slug:`, `Status:`, the problem, intended behavior, scope, key decisions, and implementation and verification checklists. An issue link is optional. Include enough context to understand the plan on its own.
3. **Track progress.** Mark the plan **In progress** when work begins. Keep the plan and index in sync as decisions change. Check off verified work only. Record static checks, host tests, and user observations separately. Leave manual checks open until the user performs them.
4. **Close the plan.** Mark it **Completed** and move its index entry to Completed plans. For abandoned work, mark it **Dropped**, record why, and add a Dropped plans section when needed. Keep the original file path in both cases. Give later work its own plan when warranted.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with the relevant plan slug as the scope, for example `fix(NAV): recheck empty input when focus returns`. Omit the scope for unrelated changes, such as `docs: correct an installation link`. To find commits for a plan, use `git log --fixed-strings --grep='(NAV):'` with its slug.
