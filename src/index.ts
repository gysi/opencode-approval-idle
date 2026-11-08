import { Plugin } from "@opencode/plugin";
import { CompositionGate } from "./gate.js";
import { ApprovalIdle, type CompositionUpdate } from "./rpc.js";

export default Plugin.define({
  id: "approval-idle.server",
  async setup(ctx) {
    let notify = (_sessionID: string): void => {};
    const gate = new CompositionGate((sessionID) => notify(sessionID));

    try {
      const rpc = await ctx.rpc.register(ApprovalIdle, {
        update: async (raw) => {
          // OpenCode validates the JSON Schema before calling this handler.
          const input = raw as CompositionUpdate;
          const session = await ctx.session.get({ sessionID: input.sessionID });
          if (
            session.parentID ||
            session.location.directory !== ctx.location.directory
          ) {
            throw new Error(
              "Approval idle requires a root session in this plugin location",
            );
          }
          return gate.update(input);
        },
      });
      notify = (sessionID) => {
        // Notification failure must not resolve the held permission evaluation.
        void rpc.events.emit("held", { sessionID }).catch(() => undefined);
      };

      await ctx.permission.hook("evaluate", async (event) => {
        if (event.effect !== "ask" || !gate.active) return;

        const sessions: string[] = [];
        let sessionID: string | undefined = event.sessionID;
        while (sessionID) {
          if (sessions.includes(sessionID) || sessions.length >= 32) {
            throw new Error("Approval idle could not resolve session ancestry");
          }
          const session = await ctx.session.get({ sessionID });
          // Cross-location children are outside the plugin's supported scope.
          if (session.location.directory !== ctx.location.directory) return;
          sessions.push(sessionID);
          sessionID = session.parentID;
        }

        await gate.wait(sessions);
        // Do not assign event.effect or send a permission reply here.
      });

      return () => gate.dispose();
    } catch (error) {
      gate.dispose();
      throw error;
    }
  },
});
