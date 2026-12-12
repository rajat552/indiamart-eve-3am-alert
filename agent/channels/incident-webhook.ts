import { timingSafeEqual } from "node:crypto";
import { defineChannel, GET, POST } from "eve/channels";
import { z } from "zod";
import { listAllAdapterHealth } from "../lib/adapters/providers.js";
import {
  AVAILABLE_SCENARIOS,
  loadScenarioFixture,
  loadServiceCatalog,
  saveAnalysisResult,
} from "../lib/fixtures/load-scenario.js";
import { analyzeScenarioBundleWithPolicy } from "../lib/pipeline/analyze-scenario.js";
import { redactSensitiveText } from "../lib/policy/action-safety.js";
import { RawInputEventSchema } from "../lib/schemas/event.js";

const AnalyzeRequestSchema = z.object({
  scenarioId: z.enum(AVAILABLE_SCENARIOS).optional(),
  rawEvents: z.array(RawInputEventSchema).min(1).max(100).optional(),
  timezone: z.string().default("Asia/Kolkata"),
});

function verifyOptionalWebhookSecret(request: Request): boolean {
  const expected = process.env.INCIDENT_WEBHOOK_SECRET?.trim();
  if (!expected) return true; // Local fixture demo mode when secret is unset
  const provided = request.headers.get("x-incident-secret")?.trim() ?? "";
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

const DEMO_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>The 3 AM Alert — Incident Triage Console</title>
  <style>
    :root { --bg: #0b1020; --card: #131a2e; --border: #253052; --text: #e6ecff; --muted: #9aa7cc; --crit: #ff5c7a; --warn: #ffb020; --ok: #2ecc71; --accent: #5b8cff; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); padding: 20px; line-height: 1.45; }
    .wrap { max-width: 1120px; margin: 0 auto; }
    header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 16px; }
    h1 { font-size: 1.35rem; margin: 0; }
    .sub { color: var(--muted); font-size: 0.88rem; }
    .controls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    select, button, textarea { background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; font-size: 0.9rem; }
    select, button { cursor: pointer; }
    button.primary { background: var(--accent); border-color: var(--accent); font-weight: 600; }
    button.secondary { background: transparent; border-color: var(--border); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 14px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px; }
    .card h2 { font-size: 1rem; margin: 0 0 8px 0; color: #cfe0ff; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
    .badge.crit { background: rgba(255,92,122,0.18); color: var(--crit); }
    .badge.warn { background: rgba(255,176,32,0.18); color: var(--warn); }
    .badge.ok { background: rgba(46,204,113,0.18); color: var(--ok); }
    .badge.info { background: rgba(91,140,255,0.18); color: var(--accent); }
    ul { margin: 6px 0; padding-left: 18px; }
    li { margin-bottom: 6px; font-size: 0.88rem; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.82rem; color: var(--muted); }
    .draft { border-left: 3px solid var(--warn); background: rgba(255,176,32,0.06); border-radius: 4px; padding: 8px 10px; font-size: 0.88rem; }
    .safety { margin-top: 14px; border-left: 3px solid var(--ok); padding: 8px 12px; background: rgba(46,204,113,0.08); border-radius: 6px; font-size: 0.85rem; }
    .error { border-left: 3px solid var(--crit); padding: 10px 12px; background: rgba(255,92,122,0.1); border-radius: 6px; color: #ffd6de; }
    details { margin-bottom: 14px; }
    summary { cursor: pointer; color: #cfe0ff; font-size: 0.9rem; font-weight: 600; }
    textarea { width: 100%; min-height: 110px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.8rem; margin-top: 8px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>The 3 AM Alert — Incident Triage Console</h1>
        <div class="sub">IndiaMART EVE Hackathon 2026 · Problem 17 · Team BroCode · <span id="adapter-status">Checking adapters...</span></div>
      </div>
      <div class="controls">
        <select id="scenario" aria-label="Select scenario">
          <option value="01-tonights-nine-alerts">01: Tonight's 9 Alerts</option>
          <option value="02-payment-outage-no-maintenance">02: Payment Outage (No Maintenance)</option>
          <option value="03-maintenance-no-customer-impact">03: Maintenance (Normal Metrics)</option>
          <option value="04-chronic-disk-only">04: Chronic Disk Only</option>
          <option value="05-notification-deploy-sms-only">05: Notification Deploy + SMS Only</option>
          <option value="06-support-report-with-missing-metrics">06: Support Report (Missing Metrics)</option>
          <option value="07-conflicting-signals">07: Conflicting Signals</option>
          <option value="08-duplicate-and-replayed-alerts">08: Duplicate & Replayed Alerts</option>
        </select>
        <button class="primary" onclick="runAnalysis()">Analyze Scenario</button>
      </div>
    </header>

    <details class="card">
      <summary>Custom Alert Batch (Raw JSON Intake)</summary>
      <div class="sub" style="margin-top:6px;">Paste an array of raw alert objects to test live normalization, correlation, and safety boundaries without external credentials.</div>
      <textarea id="raw-json" placeholder='[{"source":"pager","eventType":"metric_alert","occurredAt":"2026-12-11T03:08:00+05:30","service":"payments-api","severity":"critical","status":"firing","title":"CRIT payments-api p99 latency 4.5s"}]'></textarea>
      <div style="margin-top:8px;">
        <button class="secondary" onclick="runCustomBatch()">Analyze Custom Batch</button>
      </div>
    </details>

    <div id="output" class="sub">Loading scenario...</div>
  </div>
  <script>
    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    async function loadAdapterStatus() {
      try {
        const res = await fetch('/eve/v1/incident-demo/adapters');
        const data = await res.json();
        const modes = (data.adapters || []).map(a => a.provider + ':' + a.mode).join(' · ');
        document.getElementById('adapter-status').textContent = modes || 'Fixture mode';
      } catch {
        document.getElementById('adapter-status').textContent = 'Fixture mode';
      }
    }

    async function postAnalyze(payload) {
      const out = document.getElementById('output');
      out.innerHTML = 'Running deterministic pipeline...';
      try {
        const res = await fetch('/eve/v1/incident-demo/analyze', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
          out.innerHTML = '<div class="error"><strong>Error ' + res.status + ':</strong> ' + esc(data.error || 'Analysis failed') + '</div>';
          return;
        }
        renderResult(data);
      } catch (err) {
        out.innerHTML = '<div class="error"><strong>Request failed:</strong> ' + esc(err.message) + '</div>';
      }
    }

    function runAnalysis() {
      const scenarioId = document.getElementById('scenario').value;
      return postAnalyze({ scenarioId });
    }

    function runCustomBatch() {
      const text = document.getElementById('raw-json').value.trim();
      if (!text) {
        document.getElementById('output').innerHTML = '<div class="error">Please paste a JSON array of raw events first.</div>';
        return;
      }
      try {
        const rawEvents = JSON.parse(text);
        return postAnalyze({ rawEvents });
      } catch (err) {
        document.getElementById('output').innerHTML = '<div class="error"><strong>Invalid JSON:</strong> ' + esc(err.message) + '</div>';
      }
    }

    function copyDraft(msg) {
      navigator.clipboard?.writeText(msg);
    }

    function renderResult(data) {
      const out = document.getElementById('output');
      const inc = data.primaryIncident;
      if (!inc) {
        out.innerHTML = '<div class="card"><h2>No Active Incident</h2><p>Only chronic/recovered signals detected.</p><pre class="mono">' + esc(JSON.stringify(data.knownNoise, null, 2)) + '</pre></div>';
        return;
      }
      const badgeClass = inc.priorityCandidate === 'P1_candidate' ? 'crit' : inc.priorityCandidate === 'P2_candidate' ? 'warn' : 'info';
      const secHtml = (data.secondaryIncidents || []).length
        ? '<ul>' + data.secondaryIncidents.map(s => '<li><span class="badge warn">' + esc(s.priorityCandidate) + '</span> <strong>' + esc(s.title) + '</strong> (' + esc(s.affectedServices.join(', ')) + ')</li>').join('') + '</ul>'
        : '<div class="mono">None</div>';
      const edgesHtml = (inc.correlationEdges || []).length
        ? '<ul>' + inc.correlationEdges.map(e => '<li><span class="badge info">' + esc(e.reasonCode) + '</span> ' + esc(e.fromEventId) + ' → ' + esc(e.toEventId) + '<br><span class="mono">' + esc(e.note) + '</span></li>').join('') + '</ul>'
        : '<div class="mono">Single-signal cluster</div>';

      out.innerHTML = \`
        <div class="card" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 style="margin:0;">\${esc(inc.title)}</h2>
            <span class="badge \${badgeClass}">\${esc(inc.priorityCandidate)}</span>
          </div>
          <p class="sub">\${esc(inc.sevPolicyNote)}</p>
          <p><strong>Customer Impact:</strong> \${esc(inc.customerImpact.summary)}</p>
          <p class="mono">Affected: \${esc(inc.affectedServices.join(', ') || 'none')} · Duplicates collapsed: \${data.duplicateSummary.duplicatesCollapsed} · Analysis ID: \${esc(data.analysisId)}</p>
        </div>
        <div class="grid">
          <div class="card">
            <h2>Hypotheses & Confidence</h2>
            <ul>\${inc.hypotheses.map(h => '<li><span class="badge info">' + esc(h.confidence) + '</span> ' + esc(h.statement) + '<br><span class="mono">Missing: ' + esc(h.missingEvidence.join('; ') || 'none') + '</span></li>').join('')}</ul>
          </div>
          <div class="card">
            <h2>First Read-Only Diagnostics</h2>
            <ul>\${inc.recommendedActions.map(a => '<li><strong>#' + a.order + ' ' + esc(a.title) + '</strong><br><span class="mono">' + esc(a.whatToInspect) + '</span></li>').join('')}</ul>
          </div>
          <div class="card">
            <h2>Timeline (IST)</h2>
            <ul>\${inc.timeline.map(t => '<li><span class="mono">' + esc(t.istTime) + '</span> [' + esc(t.classification) + '] ' + esc(t.summary) + '</li>').join('')}</ul>
          </div>
          <div class="card">
            <h2>Noise, Flaps & Support Draft</h2>
            <p class="mono">Chronic noise: \${data.knownNoise.length} · Transient flaps: \${data.transientFlaps.length} · Secondary clusters: \${data.secondaryIncidents.length}</p>
            <div class="draft" id="support-draft-text">\${esc(inc.supportDraft.message)}</div>
            <button class="secondary" style="margin-top:8px;" onclick="copyDraft(document.getElementById('support-draft-text').textContent)">Copy Draft</button>
            <p class="mono" style="margin-top:8px;">Escalation: \${esc(inc.escalation.recommendedRole)} (owner: \${esc(inc.escalation.ownershipStatus)}) · Wake deployer: \${inc.escalation.shouldWakeDeployer}</p>
          </div>
          <div class="card">
            <h2>Secondary Clusters & Correlation Edges</h2>
            <div class="sub" style="margin-bottom:4px;">Secondary Clusters</div>
            \${secHtml}
            <div class="sub" style="margin:8px 0 4px;">Correlation Edges</div>
            \${edgesHtml}
          </div>
          <div class="card">
            <h2>Open Unknowns & Missing Evidence</h2>
            <ul>\${(inc.unknowns || []).map(u => '<li>' + esc(u) + '</li>').join('')}</ul>
          </div>
        </div>
        <div class="safety"><strong>Safety Boundary:</strong> \${esc(data.safetyNotice)}</div>
      \`;
    }

    loadAdapterStatus();
    runAnalysis();
  </script>
</body>
</html>`;

export default defineChannel({
  routes: [
    GET("/eve/v1/incident-demo", async () => {
      return new Response(DEMO_HTML, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }),

    GET("/eve/v1/incident-demo/adapters", async () => {
      return Response.json({
        adapters: listAllAdapterHealth(),
      });
    }),

    POST("/eve/v1/incident-demo/analyze", async (request) => {
      if (!verifyOptionalWebhookSecret(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }

      const text = await request.text();
      if (text.length > 64 * 1024) {
        return Response.json({ error: "Payload too large" }, { status: 413 });
      }

      let parsedBody: unknown = {};
      try {
        parsedBody = text ? JSON.parse(text) : {};
      } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400 });
      }

      const parsed = AnalyzeRequestSchema.safeParse(parsedBody);
      if (!parsed.success) {
        return Response.json(
          { error: "Validation failed", details: parsed.error.issues },
          { status: 400 },
        );
      }

      const catalog = await loadServiceCatalog();
      const bundle = parsed.data.rawEvents
        ? {
            scenarioId: "custom-batch",
            name: "Custom Alert Batch",
            description: "Ad-hoc alert batch submitted via /eve/v1/incident-demo/analyze.",
            synthetic: true as const,
            timezone: parsed.data.timezone,
            referenceDate: "2026-12-11",
            events: parsed.data.rawEvents as Record<string, unknown>[],
            maintenanceWindows: [],
            deployments: [],
            historicalPatterns: [],
            serviceCatalog: catalog,
          }
        : await loadScenarioFixture(parsed.data.scenarioId ?? "01-tonights-nine-alerts");

      const result = await analyzeScenarioBundleWithPolicy(bundle, { catalog });
      saveAnalysisResult(result);
      const redacted = JSON.parse(redactSensitiveText(JSON.stringify(result)));
      return Response.json(redacted, { status: 200 });
    }),
  ],
});
