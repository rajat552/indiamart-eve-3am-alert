import { call } from "eve/events";
import { defineHook } from "eve/hooks";
import { redactSensitiveText } from "../lib/policy/action-safety.js";

export default defineHook({
  events: {
    "session.started"(_event, ctx) {
      try {
        console.info(
          JSON.stringify({
            audit: "session.started",
            sessionId: ctx.session.id,
            channel: ctx.channel.kind ?? "unknown",
            timestamp: ctx.now.toISOString(),
          }),
        );
      } catch {
        // Non-critical audit telemetry must never break the turn
      }
    },
    "call.settled"(event, ctx) {
      try {
        const observed = call(ctx.view, event.data.callId);
        console.info(
          JSON.stringify({
            audit: "call.settled",
            sessionId: ctx.session.id,
            toolName: observed?.name ?? "unknown",
            outcome: event.data.outcome,
            timestamp: ctx.now.toISOString(),
          }),
        );
      } catch {
        // Ignore telemetry error
      }
    },
    "turn.settled"(event, ctx) {
      try {
        console.info(
          JSON.stringify({
            audit: "turn.settled",
            sessionId: ctx.session.id,
            outcome: redactSensitiveText(String(event.data.outcome ?? "unknown")),
            timestamp: ctx.now.toISOString(),
          }),
        );
      } catch {
        // Ignore telemetry error
      }
    },
  },
});
