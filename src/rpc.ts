import { Rpc } from "@opencode/plugin/rpc";

export interface CompositionUpdate {
  clientID: string;
  sessionID: string;
  sequence: number;
  generation: number;
  active: boolean;
  exceptChildID?: string;
}

export interface CompositionStatus {
  holding: boolean;
  waiting: number;
}

export const ApprovalIdle = Rpc.define({
  id: "approval-idle",
  methods: {
    update: {
      input: {
        type: "object",
        properties: {
          clientID: { type: "string", minLength: 1, maxLength: 80 },
          sessionID: { type: "string", minLength: 1, maxLength: 160 },
          sequence: { type: "integer", minimum: 1 },
          generation: { type: "integer", minimum: 1 },
          active: { type: "boolean" },
          exceptChildID: { type: "string", minLength: 1, maxLength: 160 },
        },
        required: ["clientID", "sessionID", "sequence", "generation", "active"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          holding: { type: "boolean" },
          waiting: { type: "integer", minimum: 0 },
        },
        required: ["holding", "waiting"],
        additionalProperties: false,
      },
    },
  },
  events: {
    held: {
      schema: {
        type: "object",
        properties: { sessionID: { type: "string" } },
        required: ["sessionID"],
        additionalProperties: false,
      },
    },
  },
});
