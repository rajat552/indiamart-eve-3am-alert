import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: "0 10 * * *",
  timezone: "Asia/Kolkata",
  content:
    "Load the morning-review skill and run analyze_alert_batch on 01-tonights-nine-alerts in read-only mode to produce an overnight summary of incidents, chronic noise, and alert-tuning recommendations. Do not execute any production or external send actions.",
});
