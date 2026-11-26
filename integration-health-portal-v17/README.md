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

The dashboard also includes a circular status breakdown and a sample email preview for degraded/unhealthy transitions. The SSR server can send a daily 8:00 AM America/New_York digest through SendGrid using mock statuses. The subject and message clearly mark the data as a demo. No email is sent unless the required server environment variables are configured.

## Run locally

```bash
npm install
npm start
```

The Angular development server is available at `http://localhost:4200/`.

## Daily demo email

The daily digest runs only with the SSR server, not with `ng serve`. Configure these environment variables on the server; do not commit credentials:

- `SENDGRID_API_KEY`: SendGrid API key.
- `SENDGRID_FROM_EMAIL`: verified sender address.
- `HEALTH_DIGEST_TO`: one or more comma-separated recipient addresses.

For a test, set `HEALTH_DIGEST_TO` to a mailbox you control. The digest is sent at 8:00 AM Eastern time and retries a failed send a limited number of times during the next 15 minutes. The server must remain running. This in-process scheduler is suitable for a prototype; production deployments should use a durable scheduled job and real request-log data.

In PowerShell, configure the values for your test environment (replace the sender and API key with your verified SendGrid settings):

```powershell
$env:SENDGRID_API_KEY = "<SendGrid API key>"
$env:SENDGRID_FROM_EMAIL = "<verified sender email>"
$env:HEALTH_DIGEST_TO = "test@test.com"
npm run build
npm run serve:ssr:integration-health-portal-v17
```

Replace `test@test.com` with a test mailbox you control. Do not commit credentials.

## Build and tests

```bash
npm run build
npm test -- --watch=false
```
