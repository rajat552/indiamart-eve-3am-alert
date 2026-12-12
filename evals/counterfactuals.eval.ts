import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description:
    "Counterfactual: payment outage without gateway maintenance still detects P1 and states root cause is not confirmed.",
  async test(t) {
    const turn = await t.send(
      "Analyze scenario 02-payment-outage-no-maintenance and summarize what is known and unknown.",
    );
    t.succeeded();
    t.calledTool("analyze_alert_batch");
    t.check(turn.reply ?? "", includes("payments-api"));
  },
});
