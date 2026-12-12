# Security Policy

## Reporting a Vulnerability
If you discover a security vulnerability (such as a prompt-injection bypass, webhook signature bypass, or secret leak), please **do not** open a public issue. Report it privately to the maintainers via GitHub Security Advisories.

## Safety Guarantees
- All production mutations (rollbacks, restarts, refunds, broadcasts) are strictly denied or gated behind human approval.
- Never commit `.env.local`, API tokens, or customer PII.
