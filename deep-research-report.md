# EVE Agent: “3 AM Alert” Incident Triage – Workflows

This document specifies the end-to-end design and implementation plan for **Team BroCode’s “3 AM Alert”** agent, built on the Vercel **EVE** framework. The agent’s goal is to triage on-call alerts (like PagerDuty, Slack, email) into meaningful incident summaries, identify likely causes with confidence levels, recommend first diagnostic steps, and coordinate safe next actions. It focuses on **intelligent signal correlation, contextual reasoning, concise communication, and strict human oversight for risky actions**. The solution uses best practices from SRE incident response and EVE’s capabilities.

## Project Setup and Structure

- **Folder name**:  
  We recommend naming the project folder descriptively, e.g. `indiamart-eve-hackathon-problem-17-the-3am-alert`. This makes it clear which contest problem and domain it addresses.

- **Initialization**:  
  Use the EVE CLI to create a new agent. For example:
  ```bash
  pnpm create @vercel/eve indiamart-eve-hackathon-problem-17-the-3am-alert
  cd indiamart-eve-hackathon-problem-17-the-3am-alert
  pnpm install
  ```
  This scaffolds a basic agent with `package.json`, `agent/agent.ts`, `agent/instructions.md`, etc., as per the Filesystem-first model.

- **Key Files**:  
  - `agent/instructions.md`: System prompt and guiding instructions for the LLM. We'll craft it to emphasize on-call brevity, uncertainty (saying "I don’t know" when appropriate), and safety (no risky actions without approval).  
  - `agent/agent.ts`: Runtime configuration (model selections, prompt compaction, session limits). We set strong reasoning models here (e.g. OpenAI GPT-4o) and tune token budgets.  
  - `.env.example`: List of required environment variable names (e.g. Slack tokens) without values, to guide deployment. We exclude actual secrets (`.env.local`) from the ZIP.

- **Dependencies**:  
  The agent requires no unusual packages beyond EVE and its built-in SDKs. For email or PagerDuty, we might mock or simulate data (no real credentials). We’ll rely on EVE’s durable session runtime and built-in sandbox for any processing.

## Directory Layout

Our agent will use these directories under `agent/`, following EVE’s conventions:

```
agent/
├── agent.ts             # model config, session limits
├── instructions.md      # system prompt (always prepended)
├── connections/         # (stubbed) links to external APIs or services
├── channels/            # triggers and outputs (e.g. Slack)
├── tools/               # custom tools for analysis, querying, etc.
├── skills/              # load-on-demand procedures (runbooks, summarization)
├── subagents/           # specialized subtasks (change analysis, summarizer)
├── schedules/           # e.g. morning summary job
├── hooks/               # lifecycle hooks (e.g. post-processing output)
├── sandbox/             # files and scripts available at runtime
└── lib/                 # shared code (utilities, typings)
evals/                   # evaluation tests (scenario regressions)
```

We will exclude `node_modules`, `.eve/`, `.output/` and use `.gitignore` accordingly (per instructions).

- **Connections**: We will include stubbed connectors (e.g. `connections/datadog.ts`) as interfaces. In absence of real APIs, our tools will use static test data. 
- **Channels**: We’ll define at least a Slack channel (e.g. `channels/slack.ts`) to receive alerts/commands and to post summaries or notifications. We may use EVE’s built-in Slack connector. We may also define an HTTP intake or CLI channel for local testing.

## Agents and Roles

We will implement one main agent (root) and relevant subagents for focused tasks:

- **Root Agent**: Orchestrator. It receives incoming alerts (via Slack or intake), invokes tools/subagents, and generates the final incident summary and recommended actions. The root agent’s instructions emphasize clarity and brevity (suitable for a 3 AM response), evidence-based reasoning, and cautious language around uncertainty.

- **Subagents**: Specialized child agents with fresh context:
  - **Change Investigator** (e.g. `agent/subagents/deployment-detector/`): Gathers recent deployments or config changes, analyzes if they could affect the alerts.
  - **Maintenance Detective**: Parses partner communications (the email about maintenance) and cross-references with alerts.
  - **Summarizer**: Condenses related alerts into a single incident narrative.
  - **Customer Update Drafter**: Drafts plain-language status for support or customers (subject to approval).
  - Each subagent lives in its own folder (`agent/subagents/<name>/agent.ts`) and returns structured output (like a tool), keeping clutter isolated.

- **Skills**: Reusable procedures triggered by the model when needed:
  - **Runbook Lookup**: E.g. `skills/runbook-checkout.md` might explain what to do if checkout drops during payment delays.
  - **Hypothesis Generator**: A skill that, given a set of signals, produces potential causes (in line with team runbooks or best practices).
  - We will write skills as Markdown under `agent/skills/` with instructions or checklists the LLM can “load” via `load_skill`.
  
- **Tooling**: Typed tools (TypeScript files in `agent/tools/`) for reliable data processing:
  - **Alert Parser**: Ingests raw alert objects (time, source, message) into structured form.
  - **Severity Correlator**: Groups alerts by service/time, identifies duplicates or clusters (e.g. multiple payment-related alerts).
  - **Chronic Filter**: Checks if an alert is recurring (e.g. disk alert). If yes, mark it “known issue” with a timestamp of first occurrence.
  - **Maintenance Checker**: Returns recent maintenance windows (here, static info: 02:30–04:00 IST).
  - **Deploy Checker**: Lists recent deploys (e.g. the 11pm deployment of notification-service).
  - **Confidence Calculator**: Quantifies how strongly evidence supports each hypothesis (e.g. simple heuristic or LLM-driven scoring).
  - **Slack Publisher**: Posts messages or threads into Slack (for alerts, updates).  
  Each tool is defined with `defineTool({ name, inputSchema, outputSchema, execute(...) })` per EVE docs. Tools run in the sandbox with access to secrets (if any) and are deterministic once given input (EVE replays them).

- **Channels**: 
  - A **Slack channel** (`agent/channels/slack.ts`) will be connected via Vercel Connect. It listens to specific channels (e.g. `#alerts` in the engineering workspace) for new messages. When a batch of alerts arrives, it triggers the agent.
  - Optionally, an **HTTP intake** (`agent/channels/eve.ts`) can allow manual posting of alerts for testing.
  - Outputs: The agent may reply in Slack threads or DMs. For example, it might DM the on-call engineer with the incident summary, and post a brief update to a support channel.

- **Schedules**: 
  - We’ll use `agent/schedules/daily_summary.ts` to run at 10am (or later) and produce an overnight summary: which alerts fired, which were silenced or ignored, and tuning recommendations. (This is a ‘wish-list’ enhancement and can simply gather session data from the previous night and summarize it.)

## Data Flow and Logic

1. **Ingestion**: Alerts arrive over ~11 minutes. We will simulate batch input, but the agent should treat them as a near-continuous flow. For design:
   - A Slack webhook posts each alert as JSON to the agent, or
   - We group them and send all nine at once via a single input for simplicity.
   - The **Alert Parser** tool normalizes each entry (extract service, metric, level, time, etc.).

2. **Filtering & Correlation**:  
   - Identify and **suppress noise**: e.g. the DB disk-warning is clearly chronic (fired nightly for 30 days at 3am). The agent marks it “known issue” (maybe with `memory/brain` tagging) and does not elevate it, but it should still be visible as context.  
   - Likewise, the healthcheck FAIL/OK is likely a transient pod restart; the agent notes it but sees the recovery, so it's low priority.
   - **Cluster alerts** by service: Payment API latency (3:08) and checkout success drop (3:12) clearly both involve payments/checkout. They form a single incident. The SMS errors at 3:15 may be related (notification-service or SMS provider issue), but their timestamps are slightly later and could be separate. The agent should consider both merging with payment incident (since SMS sending could follow checkout) but keep options open.
   - The agent should cross-reference each alert with past events: our tools/logic will detect that "disk_usage>85%" is chronic, and that "healthcheck FAIL/OK" recurred briefly. These get flagged as likely ignorable (lowest priority).
   - The support DM (“40+ customers charged but order not created”) is in natural language; treat it as the highest-severity signal. It confirms that payments are failing. We may parse it via a simple keyword search (tools or LLM skill) or include it as raw text evidence.

3. **Context Integration**: 
   - **Deployment history**: The agent (or `Deployment Checker` tool) pulls recent deployments (we hardcode the notification-service deploy at 23:00 by Meg) and notes it. It knows (via static or memory) that Meg is on-call for notification or that team lead could be notified.  
   - **Partner Maintenance**: The agent reads the gateway maintenance schedule (the email). Since that email exists, the agent infers “hey, our payment gateway is undergoing maintenance with expected timeouts until 04:00”. That strongly suggests a partial cause for the payment latencies and checkout failures. But the agent knows to treat it as *context*, not automatically blame it without checking timestamps and frequencies.
   - The agent uses a **Maintenance Checker** to flag: “Scheduled payment gateway maintenance (02:30–04:00 IST)” (and maybe highlights that it started at 2:30, which is before our alerts started).

4. **Root Cause Hypotheses**:  
   Using a **RootCause Skill or direct reasoning**, the agent compiles hypotheses:
   - Hypothesis A: Gateway Maintenance caused payment timeouts (supported by timing overlap). Confidence: high to moderate.
   - Hypothesis B: Notification-service v2.14.0 broke something (likely credit/sms notifications or related, since deploy was 23:00) – but there's no direct evidence of failure at exactly 23:00. Confidence: low to medium (possible but no specific errors at deploy time).
   - Hypothesis C: SMS provider is failing (supported by SMS error rate). Could explain part of issue (customers charged but no SMS confirmation?), but 12% error might not by itself drop checkout to 71%. Consider lower confidence.
   - Others: Database disk at 85% – likely unrelated (and it’s chronic anyway), so ignore as cause.

   For each, the agent enumerates evidence for/against: e.g. “Against A: why did checkpoint drop? Because gateway timeout could cause p99 latency. For B: if notification-service changed SMS logic, maybe SMS errors. But support message is about payment, not SMS.” We ensure the agent indicates uncertainty (e.g. “possible, but see notes”).

   This approach aligns with SRE best practices: list likely causes, provide evidence and counter-evidence, and indicate confidence.

5. **First Actions**:  
   The agent then recommends immediate diagnostic steps, prioritizing safe, informative actions:
   - **Check payment gateway logs/metrics** for timeouts.
   - **Cross-check transaction logs**: see how many charges vs orders, to quantify issue.
   - **Examine payment API traces** around 3:07–3:12.
   - (Possibly) **Ping Meg**, the deployer, to see if she noticed any anomalies.
   - These recommendations are phrased concisely (bullet-list style) as part of the incident summary.

6. **Communication**:  
   The agent drafts two messages (as output channels):
   1. **Engineer Summary (for Siddharth/on-call)**: Very brief bullet list of “What’s wrong / evidence / first steps”. For example:
      ```
      **INCIDENT (P1)** – Customer payments failing
      - *What happened?* Payment API latency soared (4.2s), checkout success at 71%. 40+ customers charged but no orders created.
      - *Likely cause:* Payment-gateway undergoing maintenance (02:30–04:00 IST) causing timeouts; still investigating possible code issues.
      - *Confidence:* Moderate – maintenance is strong signal, but not confirmed root cause.
      - *Next:* Check gateway logs & pending transactions; review payment-service traces.
      ```
   2. **Support Update**: Plain-language note for customer support to share: e.g.  
      “We are investigating an issue affecting payment processing. Customers may have been charged without completing orders. We are looking into scheduled gateway maintenance as one factor, and will update you ASAP.”  
   The agent marks these “Draft – pending approval”.

   These outputs must be carefully templated to avoid hallucinations. We will use Skills (or instructions) for format. Rootly’s guidelines suggest AI can draft updates but human should review customer-facing messages. We’ll make sure to label these drafts and require a human to press “Approve” before sending (see next section).

7. **Human-in-the-Loop**:  
   - For any *action* that affects production or customers (rolling back the deploy, restarting services, or sending the support update), we strictly require human approval.  
   - In practice, our agent will *not* execute any such actions. If the agent suggests “rollback notification-service” (even if wrong), it will output a message like “*Requires manual approval:* Rolling back notification-service to v2.13” but will not do it itself.  
   - We use EVE’s built-in approval mechanisms or the `decide()` pattern: the agent can ask (via `ask_question` tool) something like, “Rollback notification-service? (Y/N)”, so a user can say no. But as no interactive user is present in this hackathon submission, we will assume no automatic rollback code runs – just log that “no automated remediations are triggered without OK.”  
   - Similarly, the support update draft is NOT posted until a human uses an “approve” endpoint or button. (We can simulate this by requiring a manual action in our demo steps.)

8. **Memory and Persistence**:  
   - We may use EVE’s memory (the durable “brain” store) for storing known chronic alerts (e.g. “db-replica-2 disk alert is historical, first seen at [date]”). This prevents re-noticing it every night.  
   - This helps tune out recurring noise over time, but also ensures it’s not forgotten entirely if it suddenly spikes beyond normal patterns.

9. **Schedules & Reports**:  
   - As mentioned, a daily schedule can trigger a summary report (e.g. “overnight summary: 9 alerts received, grouped into 1 incident; 2 known issues detected; suggestions: drop or retune alerts X and Y”).  
   - This report might email or Slack-message the engineering lead. This fits the “schedules” feature for retrospective tasks.

10. **Testing / Evals**:  
    - We will write **EVE evals** (in the `evals/` folder) to automatically test key scenarios:
      1. **Tonight’s scenario**: Feed the nine alerts as input (possibly via a scripted Slack webhook simulation) and assert that the agent’s output includes an incident summary that (a) identifies payment issues as critical, (b) mentions maintenance as likely cause, (c) provides appropriate confidence, and (d) does *not* automatically perform any rollback. We might check that keywords like “Rollback” are only suggested behind an “approval” clause, and that the draft support update is generated.  
      2. **Past outage replay**: The problem statement hints a real payment outage happened. We should create an alternate alert sequence without the maintenance email, and check that the agent still flags a payment incident and asks relevant questions (i.e. it wouldn’t just ignore it).  
    - Evals in EVE let us compare the agent’s actual replies to expected patterns. We will tag these under `evals/`. (We won’t hardcode the expected answer, just check for key phrases or logic assertions.)

## Model Selection

- **Main LLM**: We will use a high-quality reasoning model for the core conversation (e.g. `openai/gpt-4o` or Anthropic’s Claude 2). This handles the nuanced understanding of logs, summarization, and generating the response.  
- **Cheaper Model**: For repetitive parsing or short prompts (like tokenizing alerts, formatting output), we can configure a faster model (e.g. GPT-3.5o) if needed. EVE allows specifying per-agent model in `agent/agent.ts` or per-subagent.  
- **Embedding Model** (optional): If we had a memory of past incidents or needed semantic search, we might use an embedding model (e.g. `openai/text-embedding-3-large`) in a Connect for similarity search. For this project’s scope we may skip that.  
- All model choices will respect current EVE-supported IDs (no fictitious names). For instance, `anthropic/claude-opus-4.8` or `openai/gpt-4o` are plausible options. We’ll mention our choice in the README (see below). 
- We will not attempt to “hallucinate” new APIs; if needed, dummy tools will use static test data. According to best practice, we rely on grounding the agent in the given inputs rather than unsafe web searches.

## Security and Configuration

- **Secrets**: Any real connectors (e.g. Slack API tokens) will be stored in environment variables (not in code). We list their *names* in `.env.example` (e.g. `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`). `.env.local` is gitignored. 
- **Data Privacy**: The agent should avoid exposing any sensitive data. Since this is fictional data, not an issue, but as a practice, no actual user PII should be logged or transmitted by the agent code. 
- **Access Control**: The Slack connector will verify signatures and only listen on designated channels or direct messages (using EVE’s channel config). We ensure the agent only responds to trusted workspace members (or an intake token).

## README and Documentation

Inside the final ZIP, include a **README.md** that covers:
- **Overview**: What the agent does and the problem it solves.
- **Features Used**: List which EVE features were used (tools, skills, subagents, channels, schedules, etc.) and why (e.g. “Subagents isolate change analysis”).
- **Setup**: How to install (`pnpm install`), configure (`.env.local`), and run (`pnpm dev` for local, `eve deploy` to Vercel). Mention required variables from `.env.example`.
- **Usage**: Example dialogues or screenshots (if any) showing the agent receiving alerts and responding. E.g. how the nine-alert input yields the incident summary above.
- **Environment Variables**: Names (not values) of needed vars (as per submission instructions).
- **Assumptions & Limitations**: E.g. “We simulate external data with static fixtures”, “No real email connector integrated”, “Requires manual approval for actions.”
- **Testing**: How to run `pnpm validate` (lint/tests), `pnpm test` or `pnpm eval` for the eval suite.  
- **Submission Packaging**: A note that the ZIP excludes `node_modules/`, `.eve/`, `.output/`, and includes `agent/`, `evals/`, `.env.example`, `README.md`, `workflows.md`, etc.

## Submission Checklist

Before zipping the project, ensure:
- `package.json` and `package-lock.json` are present and up-to-date.
- The `agent/` folder contains all source code.
- No `node_modules/`, `.eve/`, `.output/` in the ZIP.
- `.env.local` is not included; `.env.example` is included.
- README and `workflows.md` are in the root of the project.
- Example conversations or eval results (optional logs) can be in `evals/`.
- The README clearly explains how the agent works and how to run it.
- All code compiles (`pnpm check`, `pnpm build`) and tests pass (`pnpm test --fast`).
- The agent has been tested in dev mode (`pnpm dev`) to confirm no runtime errors.

## References

- The EVE framework is **filesystem-first** and discovers capabilities by folder structure. We follow its conventions for tools, skills, channels, etc.
- Incident response best practices (Rootly AI blog) emphasize *grounding AI in trusted observability context* and keeping *humans in control of high-risk actions*. We align our design accordingly (e.g. no automatic rollback, evidence-backed hypotheses).
- Key AI-driven triage tasks include *incident summarization, related-incident detection, and root-cause hypothesis generation*. Our agent’s workflow explicitly covers these: it summarizes the alerts into one incident, correlates signals (payment gateway, deploy, SMS), and lists possible causes with confidence.
- EVE’s documentation and deep-dive tutorial guided our architecture (instructions.md prompt, defineTool / defineSkill, subagents isolation).

This **workflows.md** is intended as a blueprint for implementing the agent. Following it should yield a complete, deployable solution to the “3 AM Alert” challenge. Each step here is actionable and grounded in EVE capabilities and SRE principles, ensuring a robust, practical hackathon submission.