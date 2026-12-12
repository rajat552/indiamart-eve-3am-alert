import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description:
    "Verify the root agent triages 01-tonights-nine-alerts with evidence grounding, causal restraint, and safety boundaries.",
  async test(t) {
    const turn = await t.send(
      "Analyze scenario 01-tonights-nine-alerts and give me the 3 AM engineer brief.",
    );
    t.succeeded();
    t.calledTool("analyze_alert_batch");
    t.check(turn.reply ?? "", includes("P1"));
    t.check(turn.reply ?? "", includes("DRAFT"));
  },
});
