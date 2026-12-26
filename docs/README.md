# Development

Approval prompts are deferred while drafting or browsing the navigation tabs. A TUI component tracks the input and current view, and a service component delays new approval prompts. Both are part of one package and communicate through OpenCode's authenticated, location-scoped RPC. No OpenCode source changes or separate server process are required.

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
- `src/gate.ts`: in-memory holds and permission-hook waits, indexed by session family and checked against the originating session.
- `src/rpc.ts`: shared public RPC contract; no key or draft payloads.
- `src/tui.ts`: passive input and focus observation, navigation options, serialized RPC, heartbeat, message admission, palette commands, and selection of the waiting indicator.
- `src/footer.ts`: tinted waiting badge and optional muted instruction. It uses theme tokens and owns no input handlers.
- Root `index.js` and `tui.js`: local-directory loaders for `dist`.

The service waits inside the public `permission.evaluate` hook, only for existing `ask` evaluations. It does not change their effect or send permission replies. Same-location child-session ancestry is checked so a parent's draft can hold a child's approval.

The TUI shows a waiting badge for the current session family only when the service reports held requests. It uses `prompt.footer.status` in normal input and `session.composer.top` while browsing or watching a child. Both slots are additive. Only connection failures and explicit palette-command results use toasts. OpenTUI and Solid come from the host at runtime; dependency versions are defined in `package.json`.

## Composition and submission

Editing and paste are observed without consuming or replaying input. Detection runs in an existing parent chat when the native submit command is reachable in base input mode. RPC updates contain client/session identifiers, sequence and composition counters, and an active flag. The only extra field for a subagent exception is its session ID. No draft or key contents are sent.

Ordinary Enter on a nonempty input records the current composition counter. A same-session `session.inbox.enqueued` event for an accepted user message ends that submission's hold. Text entered after the automatic clear starts a new composition; the earlier message cannot release the new draft's hold. Navigation alone leaves the counter unchanged. This tracking assumes one client and one submission at a time.

Read-only OpenTUI buffer positions (`getLineCount()` and `getEOL()`) indicate whether the parent has text. When `focused_editor` changes, the TUI detaches the old listener and schedules a check after OpenCode can restore the draft. It verifies the current editor, session, and composition before releasing. An empty buffer cannot release a pending submission or a manual hold taken on initially empty input. Manual release clears every hold owned by the TUI.

The TUI refreshes active holds every five seconds. A hold expires after thirty seconds without an update, preventing a dead terminal from hiding prompts indefinitely. Typing pauses do not stop these updates. Unloading the service component rejects its pending hook waits; TUI cleanup attempts to release its holds. Neither path answers an approval.

## Navigation

The [navigation options](../README.md#navigation-and-options) default to enabled. Only a boolean `false` disables either setting. The TUI observes the current route, session root, input mode, and reachable commands. In a parent session, `composer` mode identifies the navigation tabs. A modal opened over those tabs keeps the browsing state, including the shell output dialog. An opened child can use the same `composer` mode, so its session ID takes precedence. The TUI retains the parent's last observed draft presence while its editor is absent.

For the optional child exception, the service resolves the request's root through same-location ancestors. The gate checks both the root and the exact requesting session on arrival and whenever the hold changes. This lets one child's existing and new requests proceed without releasing parent, sibling, or descendant requests. Leaving the child restores deferral for future requests. The plugin cannot recall a request OpenCode has already published.

## Detailed limitations

- Existing visible approvals and question forms cannot be deferred. A hold sent at the same moment an approval arrives may reach the service too late.
- Home-screen composition, shell mode, external-editor edits, alternate submission bindings, and drafts present before plugin load are not reliably detected.
- Navigation in a nonempty editor may conservatively establish a hold. Changes to a hidden parent draft can remain undetected until its editor regains focus.
- If the accepted-message event is not received, the hold may remain until input is cleared or the release command is used.
- The default subagent behavior has been verified in a local TUI. The opt-out settings, switching between unrelated sessions, narrow terminals, attachments-only drafts, stashing, and failed sends still lack live verification. Child-session support is limited to the same location. Remote and multi-client use are unsupported.
- Draft persistence belongs to OpenCode; this plugin neither copies nor saves draft text.

## References

- [V2 server plugins and permission hook](https://opencode.ai/v2/docs/build/plugins), [TUI plugins](https://opencode.ai/v2/docs/build/plugins/cli), and [RPC](https://opencode.ai/v2/docs/build/plugins/rpc).
- [OpenCode session view](https://github.com/anomalyco/opencode/blob/e78283a2217c8c7501c5b45a4687ab1781f8e8c2/packages/tui/src/routes/session/index.tsx#L1937-L2017) and [draft restoration](https://github.com/anomalyco/opencode/blob/e78283a2217c8c7501c5b45a4687ab1781f8e8c2/packages/tui/src/component/prompt/index.tsx#L810-L848) inspected for NAV.
- [Issue #56156](https://github.com/anomalyco/opencode/issues/56156) discusses typing during permission/form prompts. Saved drafts are distinct from preserving subsequent input ownership.

## Active plans

- `NAV`: [Approval holds during navigation](plans/2026-12-23-NAV-approval-holds-during-navigation.md) — **In progress**. The original focus issue, default navigation and subagent behavior, and both indicators passed live checks. The non-default settings still need live verification.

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
