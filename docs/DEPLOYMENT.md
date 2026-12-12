# Production Deployment Guide

## 1. Vercel EVE Deployment
```sh
eve link --non-interactive --project <project-name>
eve deploy --non-interactive --yes
```

## 2. Docker / Compose
```sh
docker compose up -d --build
```
Health endpoints:
- `GET /healthz` — Liveness probe
- `GET /readyz` — Readiness probe

## 3. Environment Variables (Names Only)
- `AGENT_MODE` (`fixture` | `production`)
- `PORT` (default `3000`)
- `LOG_LEVEL` (`debug` | `info` | `warn` | `error`)
- `WEBHOOK_SECRET` (required in `production`, min 16 chars)
- `REDIS_URL` (optional Redis state store)
- `PAGERDUTY_API_TOKEN`, `SLACK_BOT_TOKEN`, `OBSERVABILITY_API_TOKEN`, `DEPLOYMENT_API_TOKEN`
