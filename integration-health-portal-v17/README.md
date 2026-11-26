# Relay · Integration health

A morning operations dashboard for five HR-platform integrations. The starter repository did not include a request-log fixture or schema, so the current dashboard uses clearly labeled, deterministic synthetic request events. It is a frontend prototype and is not connected to production systems.

## Health policy

The default view evaluates a rolling one-hour window. Operators can switch to six or 24 hours.

- **Healthy:** error rate below 1% and p95 latency below 750 ms.
- **Degraded:** error rate is at least 1% or p95 latency is at least 750 ms.
- **Unhealthy:** error rate is at least 5% or p95 latency is at least 1,500 ms.
- **Overall health:** the highest-severity integration state wins. Error rate and latency are independent signals; either can raise status.
- **Refresh:** the synthetic event set is refreshed every 60 seconds, and the dashboard also has a manual refresh action.

The thresholds are starting points for discussion, not universal SLOs. They should be tuned against each integration's traffic patterns and customer impact before connecting production logs.

## Run locally

```bash
npm install
npm start
```

The Angular development server is available at `http://localhost:4200/`.

## Build and tests

```bash
npm run build
npm test -- --watch=false
```
