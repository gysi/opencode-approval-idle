# Defer approvals while drafting — proof of concept

Slug: IDLE
Status: **Complete** — 2026-10-30

## Result

The plugin is built, installed locally, and working in the user's OpenCode 2.1.4 TUI. The user confirmed the basic flow, the selected tinted footer badge, partial versus full draft deletion, manual release with draft preservation, and holding an approval through a roughly forty-second pause without typing. They also supplied a screenshot showing a new draft with the waiting badge after the send-and-type check.

This completes the single-local-TUI proof of concept. It does not claim support for every input method or multiple clients. No demonstrated plugin bug remains to fix before closing this milestone. Further work should wrap up the existing plugin, not treat untested situations as known bugs.

## Scope

Implement a private OpenCode V2 server + TUI plugin targeting the installed **2.1.4** host. Once ordinary composer activity is observed, hold unpublished `ask` evaluations until a subsequent normal Enter submission is admitted, the user clears their input, or the user explicitly releases the hold. No typing-inactivity timer, permission decision changes, separate server, core patch, or native editor replacement.

The user explicitly requested linking the POC into their own installation and performed the behavioral checks. Agent-run checks remain static only; do not create isolated test sessions or interact with live pending permissions. Preserve existing plugins, configuration, and Git work.

## Design

- Use public command reachability and base input mode to scope passive renderer key/paste observation, without inspecting native renderable structure or consuming/replaying input.
- Send only a client identifier, root-session identifier, monotonic sequence, composition generation, and active state through an explicitly location-scoped public RPC.
- Serialize outbound state changes; refresh active holds every five seconds. A thirty-second lease prevents a dead TUI from holding evaluations forever; expiry only permits the original normal `ask` UI to appear.
- Keep composition holds across typing pauses. Capture the generation at standard Enter send intent and release it only on a same-session admitted user event. Further editing after send intent starts a new generation so an older acknowledgment cannot intentionally release the newer draft.
- Clearing the focused input releases an ordinary composition hold silently. Observe public OpenTUI buffer content-change events and read only line count/end position; do not copy draft text, replace host handlers, or mutate the editor. Defer the emptiness check until native editing callbacks finish and suppress it for the automatic clear of the currently submitting generation. Explicit manual holds may remain on initially empty input.
- Acknowledge that single-client admission correlation is a POC heuristic, not exact send identity. Other clients, concurrent sends, custom submission bindings, shell input, and missed events are unsupported.
- Resolve same-location child-session ancestry in the service. Never send permission replies, including for children.
- Add palette commands to hold manually, release held prompts, and inspect status. Starting composition and clearing input stay silent. Actual waiting evaluations show the user-selected noninteractive tinted badge through an additive `prompt.footer.status` contribution, scoped to that composer's session and normal input mode. Show a warning-colored `△ Approval waiting` label on a faint background made by blending warning color into the theme background without mutating tokens, followed by a muted send/clear instruction. Allow the instruction to wrap below the badge on narrow terminals. Hide the hint when its hold ends; do not replace native footer content or add keyboard bindings. Keep connection-error and explicit palette-command toasts. Use the host Solid/OpenTUI runtimes as peers rather than bundling another instance.
- Bound leases and held evaluations. Reject outstanding hook waits on service-plugin unload; do not interpret cleanup as approval. Give connection failures a visible warning and a documented disable path.

## Checklist

- [x] Initialize a separate Git repository on `main`, without commits or remotes.
- [x] Inspect official V2 docs, installed 2.1.4 version and published types, source paths, and live configuration.
- [x] Implement public server/TUI/RPC entrypoints, in-memory gate, commands, and local-directory loaders.
- [x] Install dependencies and pass static type, build, and formatting checks; do not claim runtime acceptance.
- [x] Add only the local plugin directory to the existing global server `plugins` array, after the compiled files exist. Existing service logs show loader activity for the entrypoint; TUI activation and behavior remain user checks.
- [x] Document exact manual checks, known limitations, and removal steps.
- [x] Pass static type/format checks and rebuild the quiet-start/input-clear changes for the already-linked live installation. The new behavior remains a user check; no behavioral test sessions were started.
- [x] Replace the waiting-approval toast with the reactive input-footer hint, pass static type/format checks, and rebuild the linked plugin. Appearance and host interaction remain manual user checks.
- [x] Build the temporary three-style footer comparison and pass static type/format checks. It is rebuilt in the already-linked installation; visual acceptance remains with the user.
- [x] User: view the three styles in the live footer and select option 3, the faint tinted badge.
- [x] Remove the other two candidates and comparison numbers, pass static type/format checks, and rebuild the selected badge in the linked installation.
- [x] User: confirm the plugin loads; the initial typing-start toast was observed in the live TUI.
- [x] User: report successful basic live use after the selected badge was rebuilt ("tested it, worked").
- [x] User: confirm an approval remains hidden through a roughly forty-second pause without typing.
- [x] User: confirm deleting part of a draft keeps the approval hidden, while deleting the entire draft reveals it.
- [x] User: confirm manual release reveals the approval without sending or losing the draft.
- [x] User: provide a screenshot for the send-then-type check showing a new draft alongside the waiting badge.
- [x] User: exit using the command palette while an approval is held, resume the session, and observe the approval again.

## Other observations and unchecked behavior

- On exit and resume, the unfinished draft was gone. The cause was not established; the user did not consider this a significant issue. Do not attribute it to this plugin or OpenCode without investigation.
- Manual hold/status commands, failed sends, native clear as a separate action, multiline deletion, narrow terminal widths, session switching, and subagent-specific behavior were not individually confirmed. These are not reported bugs or blockers to closing the POC.
- Repeated Enter was not demonstrated to be broken. No fix is justified solely by the earlier speculative concern.

## Wrap-up direction

Keep the tested behavior and footer. The first local-version wrap-up was subsequently approved: review source and package metadata for leftover POC details, simplify documentation, run static checks, and make an initial commit. Automated tests, publication, and feature expansion remain outside that work.

## Deferred

Multiple clients, remote use, question forms, additional input methods, further UI customization, package publication, CI, and automated tests remain outside this completed POC. Consider them only when a concrete need arises and the user agrees to the scope. Successful local use does not establish race-free focus handover or compatibility with other host versions.
