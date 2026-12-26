import { Plugin } from "@opencode/plugin/tui";
import type { Context, SlotMap } from "@opencode/plugin/tui/context";
import {
  CliRenderEvents,
  type EditBufferRenderable,
  type KeyEvent,
} from "@opentui/core";
import {
  createComponent,
  createEffect,
  createRoot,
  createSignal,
  Show,
} from "solid-js";
import { footerHint } from "./footer.js";
import {
  ApprovalIdle,
  type CompositionStatus,
  type CompositionUpdate,
} from "./rpc.js";

interface Target {
  sessionID: string;
  location: NonNullable<Context["location"]>;
}

interface Hold extends Target {
  generation: number;
  submitted?: number;
  draft: boolean;
  manual: boolean;
  exceptChildID?: string;
  waiting: boolean;
}

export default Plugin.define({
  id: "approval-idle.tui",
  setup(ctx) {
    const rpc = ctx.client.rpc(ApprovalIdle);
    const clientID = crypto.randomUUID();
    const lifetime = new AbortController();
    const holds = new Map<string, Hold>();
    // Only an explicit boolean false opts out of either protection.
    const deferNavigation = ctx.options.deferWhileNavigating !== false;
    const deferChild = ctx.options.deferWhileViewingSubagentWithDraft !== false;
    let browsing: string | undefined;
    const [footerVersion, setFooterVersion] = createSignal(0);
    const refreshFooter = () => setFooterVersion((version) => version + 1);
    let generation = 0;
    let sequence = 0;
    let disposed = false;
    let failed = false;
    let transport = Promise.resolve();
    let viewTimer: ReturnType<typeof setTimeout> | undefined;
    let watched:
      | {
          editor: EditBufferRenderable;
          sessionID: string;
          check: () => void;
          stop: () => void;
        }
      | undefined;

    function toast(message: string, warning = false): void {
      if (disposed) return;
      ctx.ui.toast.show({
        title: "Approval idle",
        message,
        variant: warning ? "warning" : "info",
        duration: 3500,
      });
    }

    function waiting(hold: Hold, value = true): void {
      if (holds.get(hold.sessionID) !== hold || hold.waiting === value) return;
      hold.waiting = value;
      refreshFooter();
    }

    function publish(
      hold: Hold,
      active: boolean,
    ): Promise<CompositionStatus | undefined> {
      const input: CompositionUpdate = {
        clientID,
        sessionID: hold.sessionID,
        sequence: ++sequence,
        generation: hold.generation,
        active,
        ...(active && hold.exceptChildID
          ? { exceptChildID: hold.exceptChildID }
          : {}),
      };
      let observedFooterVersion = 0;
      const request = transport.then(async () => {
        if (disposed && active) return undefined;
        // A queued exception could otherwise release a request permanently
        // after the user has left the child or taken a manual hold.
        if (
          input.exceptChildID &&
          (holds.get(hold.sessionID) !== hold ||
            input.exceptChildID !== hold.exceptChildID ||
            input.exceptChildID !== view()?.childID)
        ) {
          delete input.exceptChildID;
        }
        const signal = disposed
          ? AbortSignal.timeout(2000)
          : AbortSignal.any([lifetime.signal, AbortSignal.timeout(5000)]);
        observedFooterVersion = footerVersion();
        const result = await rpc.update(input, {
          location: hold.location,
          signal,
        });
        return result as CompositionStatus;
      });
      // One ordered stream prevents a queued heartbeat overtaking a release.
      transport = request.then(
        () => undefined,
        () => undefined,
      );
      return request.then(
        (status) => {
          if (!status) return undefined;
          failed = false;
          if (
            active &&
            holds.get(hold.sessionID) === hold &&
            input.exceptChildID === hold.exceptChildID
          ) {
            // Do not erase a newer held event with an older zero-count snapshot.
            if (
              status.waiting > 0 ||
              observedFooterVersion === footerVersion()
            ) {
              waiting(hold, status.waiting > 0);
            }
          }
          return status;
        },
        () => {
          if (!failed) {
            toast(
              active
                ? "Hold connection failed; do not rely on deferral. Check /plugins."
                : "Release unconfirmed; held prompts may take 30 seconds to appear.",
              true,
            );
          }
          failed = true;
          return undefined;
        },
      );
    }

    function view() {
      const route = ctx.ui.router.current();
      if (route.type !== "session") return;
      const sessionID = ctx.data.session.root(route.sessionID);
      const session = ctx.data.session.get(sessionID);
      if (!session || session.parentID) return;
      return {
        target: { sessionID, location: session.location },
        childID: route.sessionID !== sessionID ? route.sessionID : undefined,
      };
    }

    function nativeComposer(): boolean {
      const current = view();
      return (
        current !== undefined &&
        !current.childID &&
        ctx.keymap.mode.current() === "base" &&
        ctx.renderer.currentFocusedEditor != null &&
        ctx.keymap.commands().some((command) => {
          if (command.id !== "prompt.submit" || command.enabled === false) {
            return false;
          }
          return typeof command.enabled !== "function" || command.enabled();
        })
      );
    }

    function begin(target: Target): Hold {
      const current = holds.get(target.sessionID);
      if (current) return current;
      const hold: Hold = {
        ...target,
        generation: ++generation,
        draft: false,
        manual: false,
        waiting: false,
      };
      holds.set(hold.sessionID, hold);
      void publish(hold, true);
      return hold;
    }

    function navigationRoot() {
      const current = view();
      if (!current || current.childID) return;
      const mode = ctx.keymap.mode.current();
      // Shell output temporarily covers the parent's tabs with a modal layer.
      if (
        mode === "composer" ||
        (mode === "modal" && browsing === current.target.sessionID)
      ) {
        return current.target;
      }
    }

    function reconcile(hold: Hold): void {
      const navigating =
        deferNavigation && navigationRoot()?.sessionID === hold.sessionID;
      const protectedHold = hold.manual || hold.submitted !== undefined;
      if (!hold.draft && !protectedHold && !navigating) {
        holds.delete(hold.sessionID);
        refreshFooter();
        void publish(hold, false);
        return;
      }

      const current = view();
      const exceptChildID =
        !deferChild &&
        !protectedHold &&
        hold.draft &&
        current?.target.sessionID === hold.sessionID
          ? current.childID
          : undefined;
      if (hold.exceptChildID !== exceptChildID) {
        hold.exceptChildID = exceptChildID;
        void publish(hold, true);
      }
    }

    // Save only the presence of a draft while its parent editor is available.
    function observeBuffer(hold: Hold, editor: EditBufferRenderable): void {
      const draft =
        editor.editBuffer.getLineCount() !== 1 ||
        editor.editBuffer.getEOL().offset !== 0;
      if (draft === hold.draft) return;
      if (draft && hold.submitted === hold.generation) {
        // Text after the submit clear belongs to the next draft. Navigation
        // during submission must not advance the generation on its own.
        hold.generation = ++generation;
      }
      if (!draft) hold.manual = false;
      hold.draft = draft;
      refreshFooter();
    }

    function watchComposer(): void {
      const editor = ctx.renderer.currentFocusedEditor;
      const target = view()?.target;
      if (!editor || editor.isDestroyed || !target) return;
      if (
        watched?.editor === editor &&
        watched.sessionID === target.sessionID
      ) {
        watched.check();
        return;
      }
      watched?.stop();

      let pending: ReturnType<typeof setTimeout> | undefined;
      const current = () =>
        !disposed &&
        !editor.isDestroyed &&
        ctx.renderer.currentFocusedEditor === editor &&
        nativeComposer() &&
        view()?.target.sessionID === target.sessionID;
      const check = () => {
        if (pending !== undefined) clearTimeout(pending);
        const hold = holds.get(target.sessionID);
        if (!hold) return;
        const expected = hold.generation;
        // Release only after the native edit and its callbacks finish.
        pending = setTimeout(() => {
          pending = undefined;
          if (
            holds.get(target.sessionID) !== hold ||
            hold.generation !== expected ||
            !current()
          ) {
            return;
          }
          observeBuffer(hold, editor);
          reconcile(hold);
        }, 0);
      };
      const changed = () => {
        const hold = holds.get(target.sessionID);
        if (hold && current()) observeBuffer(hold, editor);
        check();
      };
      editor.editBuffer.on("content-changed", changed);
      watched = {
        editor,
        sessionID: target.sessionID,
        check,
        stop: () => {
          if (pending !== undefined) clearTimeout(pending);
          editor.editBuffer.off("content-changed", changed);
        },
      };
      check();
    }

    function syncView(): void {
      viewTimer = undefined;
      if (disposed) return;
      const current = view();
      const navigation = navigationRoot();
      if (browsing !== navigation?.sessionID) {
        browsing = navigation?.sessionID;
        if (navigation && deferNavigation) begin(navigation);
        refreshFooter();
      }

      const parentFocused = nativeComposer();
      if (parentFocused) watchComposer();
      for (const hold of holds.values()) {
        // A newly mounted parent needs its own post-restoration buffer check.
        if (
          parentFocused &&
          hold.sessionID === current?.target.sessionID &&
          !hold.exceptChildID
        ) {
          continue;
        }
        reconcile(hold);
      }
    }

    function scheduleView(): void {
      if (viewTimer === undefined) viewTimer = setTimeout(syncView, 0);
    }

    function focusChanged(): void {
      watched?.stop();
      watched = undefined;
      scheduleView();
    }

    function compose(): void {
      const target = view()?.target;
      const editor = ctx.renderer.currentFocusedEditor;
      if (!target || !editor || editor.isDestroyed) return;
      observeBuffer(begin(target), editor);
      watchComposer();
    }

    function keypress(event: KeyEvent): void {
      if (disposed || !nativeComposer()) return;
      if (
        event.name === "return" &&
        !event.shift &&
        !event.ctrl &&
        !event.meta &&
        !event.option
      ) {
        const target = view()?.target;
        const hold = target && holds.get(target.sessionID);
        const editor = ctx.renderer.currentFocusedEditor;
        if (hold && editor && !editor.isDestroyed) {
          observeBuffer(hold, editor);
          // Blank Enter need not enqueue a user message.
          if (hold.draft) hold.submitted = hold.generation;
          watchComposer();
        }
        return;
      }
      if (event.name === "escape" || event.super || event.hyper) return;
      // Conservative editing detection; do not retain or transmit the event.
      if (event.ctrl || event.meta || event.option) {
        const edit = ["v", "c", "u", "k", "w", "d", "backspace", "delete"];
        if (!edit.includes(event.name)) return;
      }
      compose();
    }

    function paste(): void {
      if (!disposed && nativeComposer()) compose();
    }

    // Observe before host dispatch, without consuming or replaying input.
    ctx.renderer.keyInput.prependListener("keypress", keypress);
    ctx.renderer.keyInput.prependListener("paste", paste);
    ctx.renderer.on(CliRenderEvents.FOCUSED_EDITOR, focusChanged);

    // A route change may leave both focus and input mode unchanged.
    const stopView = createRoot((dispose) => {
      createEffect(() => {
        view();
        ctx.keymap.mode.current();
        ctx.keymap.commands();
        scheduleView();
      });
      return dispose;
    });

    const stopAdmission = ctx.data.on("session.inbox.enqueued", (event) => {
      if (event.data.item.type !== "user") return;
      const sessionID = event.data.sessionID;
      const hold = holds.get(sessionID);
      if (
        !hold ||
        hold.submitted === undefined ||
        event.location?.directory !== hold.location.directory
      ) {
        return;
      }
      if (hold.generation === hold.submitted) {
        hold.draft = false;
        hold.manual = false;
      }
      hold.submitted = undefined;
      refreshFooter();
      reconcile(hold);
    });
    const stopHeld = rpc.events.on("held", (event) => {
      const sessionID = event.data.sessionID;
      if (typeof sessionID !== "string") return;
      const hold = holds.get(sessionID);
      if (hold && event.location.directory === hold.location.directory) {
        waiting(hold);
      }
    });

    const heartbeat = setInterval(() => {
      for (const hold of holds.values()) void publish(hold, true);
    }, 5000);

    function indicator(
      input: SlotMap["prompt.footer.status"] | SlotMap["session.composer.top"],
      aboveTabs: boolean,
    ) {
      const placement = () => {
        footerVersion();
        const route = ctx.ui.router.current();
        if (
          route.type !== "session" ||
          input.sessionID !== route.sessionID ||
          ("mode" in input && input.mode === "shell")
        ) {
          return;
        }
        const rootID = ctx.data.session.root(route.sessionID);
        const hold = holds.get(rootID);
        if (!hold?.waiting) return;
        const away = route.sessionID !== rootID || browsing === rootID;
        if (away !== aboveTabs) return;
        if (!away) return "footer";
        return hold.draft ? "navigationWithDraft" : "navigation";
      };
      return createComponent(Show, {
        keyed: true,
        get when() {
          return placement();
        },
        get children() {
          return footerHint(ctx.theme, placement());
        },
      });
    }

    const stopFooter = ctx.ui.slot({
      append: "prompt.footer.status",
      render: (input) => indicator(input, false),
    });
    const stopAboveTabs = ctx.ui.slot({
      append: "session.composer.top",
      render: (input) => indicator(input, true),
    });

    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "approval-idle.hold",
          title: "Approval idle: hold prompts while composing",
          group: "Approval idle",
          palette: true,
          run: () => {
            const target = view()?.target;
            if (!target) {
              toast("Open an existing chat session first.", true);
              return;
            }
            const hold = begin(target);
            if (hold.submitted === hold.generation) {
              hold.generation = ++generation;
            }
            hold.manual = true;
            reconcile(hold);
          },
        },
        {
          id: "approval-idle.release",
          title: "Approval idle: release held prompts",
          group: "Approval idle",
          palette: true,
          run: async () => {
            const pending = [...holds.values()];
            holds.clear();
            refreshFooter();
            if (pending.length === 0) {
              toast("This TUI has no composition holds.");
              return;
            }
            for (const hold of pending) {
              const result = await publish(hold, false);
              if (result && !result.holding) {
                toast("Draft hold released. No approval was answered.");
              }
            }
          },
        },
        {
          id: "approval-idle.status",
          title: "Approval idle: status",
          group: "Approval idle",
          palette: true,
          run: async () => {
            const pending = [...holds.values()];
            let waiting = 0;
            for (const hold of pending) {
              waiting += (await publish(hold, true))?.waiting ?? 0;
            }
            toast(
              `${pending.length} draft hold(s); ${waiting} approval(s) waiting.`,
            );
          },
        },
      ],
    }));

    return async () => {
      disposed = true;
      clearInterval(heartbeat);
      stopView();
      ctx.renderer.off(CliRenderEvents.FOCUSED_EDITOR, focusChanged);
      if (viewTimer !== undefined) clearTimeout(viewTimer);
      watched?.stop();
      ctx.renderer.keyInput.off("keypress", keypress);
      ctx.renderer.keyInput.off("paste", paste);
      stopAdmission();
      stopHeld();
      stopFooter();
      stopAboveTabs();
      lifetime.abort();
      const pending = [...holds.values()];
      holds.clear();
      for (const hold of pending) await publish(hold, false);
    };
  },
});
