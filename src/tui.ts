import { Plugin } from "@opencode/plugin/tui";
import type { Context } from "@opencode/plugin/tui/context";
import type { EditBufferRenderable, KeyEvent } from "@opentui/core";
import { createComponent, createSignal, Show } from "solid-js";
import { footerHint } from "./footer.js";
import {
  ApprovalIdle,
  type CompositionStatus,
  type CompositionUpdate,
} from "./rpc.js";

interface Hold {
  sessionID: string;
  location: NonNullable<Context["location"]>;
  generation: number;
  keepWhenEmpty: boolean;
  waiting: boolean;
}

export default Plugin.define({
  id: "approval-idle.tui",
  setup(ctx) {
    const rpc = ctx.client.rpc(ApprovalIdle);
    const clientID = crypto.randomUUID();
    const lifetime = new AbortController();
    const holds = new Map<string, Hold>();
    const sending = new Map<string, number>();
    const [footerVersion, setFooterVersion] = createSignal(0);
    const refreshFooter = () => setFooterVersion((version) => version + 1);
    let generation = 0;
    let sequence = 0;
    let disposed = false;
    let failed = false;
    let transport = Promise.resolve();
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
      };
      let observedFooterVersion = 0;
      const request = transport.then(async () => {
        if (disposed && active) return undefined;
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
          if (active && holds.get(hold.sessionID) === hold) {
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

    function scope():
      | Omit<Hold, "generation" | "keepWhenEmpty" | "waiting">
      | undefined {
      const route = ctx.ui.router.current();
      if (route.type !== "session") return;
      const sessionID = ctx.data.session.root(route.sessionID);
      const session = ctx.data.session.get(sessionID);
      if (!session || session.parentID) return;
      return { sessionID, location: session.location };
    }

    function nativeComposer(): boolean {
      return (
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

    function watchComposer(): void {
      const editor = ctx.renderer.currentFocusedEditor;
      const target = scope();
      if (!editor || !target) return;
      if (
        watched?.editor === editor &&
        watched.sessionID === target.sessionID
      ) {
        watched.check();
        return;
      }
      watched?.stop();

      let pending: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        pending = undefined;
        if (
          disposed ||
          editor.isDestroyed ||
          ctx.renderer.currentFocusedEditor !== editor ||
          !nativeComposer() ||
          scope()?.sessionID !== target.sessionID
        ) {
          return;
        }
        const hold = holds.get(target.sessionID);
        if (!hold) return;
        // Read only buffer positions, never the draft text or selection.
        const empty =
          editor.editBuffer.getLineCount() === 1 &&
          editor.editBuffer.getEOL().offset === 0;
        if (!empty) {
          hold.keepWhenEmpty = false;
          return;
        }
        // OpenCode clears the editor before admission. That is not cancellation.
        if (
          hold.keepWhenEmpty ||
          sending.get(hold.sessionID) === hold.generation
        ) {
          return;
        }
        holds.delete(hold.sessionID);
        sending.delete(hold.sessionID);
        refreshFooter();
        void publish(hold, false);
      };
      const changed = () => {
        if (pending !== undefined) clearTimeout(pending);
        // Let the native edit and its content-change callbacks finish first.
        pending = setTimeout(check, 0);
      };
      editor.editBuffer.on("content-changed", changed);
      watched = {
        editor,
        sessionID: target.sessionID,
        check: changed,
        stop: () => {
          if (pending !== undefined) clearTimeout(pending);
          editor.editBuffer.off("content-changed", changed);
        },
      };
      changed();
    }

    function compose(keepWhenEmpty = false): void {
      const target = scope();
      if (!target) return;
      const current = holds.get(target.sessionID);
      if (current && sending.get(target.sessionID) !== current.generation)
        return;
      const hold: Hold = {
        ...target,
        generation: ++generation,
        keepWhenEmpty,
        waiting: false,
      };
      holds.set(hold.sessionID, hold);
      refreshFooter();
      void publish(hold, true);
    }

    function keypress(event: KeyEvent): void {
      if (disposed || !nativeComposer()) return;
      watchComposer();
      if (
        event.name === "return" &&
        !event.shift &&
        !event.ctrl &&
        !event.meta &&
        !event.option
      ) {
        const target = scope();
        const hold = target && holds.get(target.sessionID);
        if (hold) sending.set(hold.sessionID, hold.generation);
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
      if (!disposed && nativeComposer()) {
        watchComposer();
        compose();
      }
    }

    // Observe before host dispatch, without consuming or replaying input.
    ctx.renderer.keyInput.prependListener("keypress", keypress);
    ctx.renderer.keyInput.prependListener("paste", paste);

    const stopAdmission = ctx.data.on("session.inbox.enqueued", (event) => {
      if (event.data.item.type !== "user") return;
      const sessionID = event.data.sessionID;
      const sent = sending.get(sessionID);
      if (sent === undefined) return;
      sending.delete(sessionID);
      const hold = holds.get(sessionID);
      if (
        !hold ||
        hold.generation !== sent ||
        event.location?.directory !== hold.location.directory
      ) {
        return;
      }
      holds.delete(sessionID);
      refreshFooter();
      void publish(hold, false);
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

    const stopFooter = ctx.ui.slot({
      append: "prompt.footer.status",
      render: (input) =>
        createComponent(Show, {
          keyed: true,
          get when() {
            footerVersion();
            if (!input.sessionID || input.mode !== "normal") return false;
            const rootID = ctx.data.session.root(input.sessionID);
            return holds.get(rootID)?.waiting === true;
          },
          get children() {
            return footerHint(ctx.theme);
          },
        }),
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
            if (!scope()) {
              toast("Open an existing chat session first.", true);
              return;
            }
            compose(true);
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
            sending.clear();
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
      watched?.stop();
      ctx.renderer.keyInput.off("keypress", keypress);
      ctx.renderer.keyInput.off("paste", paste);
      stopAdmission();
      stopHeld();
      stopFooter();
      lifetime.abort();
      const pending = [...holds.values()];
      holds.clear();
      sending.clear();
      for (const hold of pending) await publish(hold, false);
    };
  },
});
