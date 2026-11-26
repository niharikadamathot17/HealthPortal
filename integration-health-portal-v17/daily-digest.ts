type HealthStatus = 'healthy' | 'degraded' | 'unhealthy';

interface MockIntegrationStatus {
  name: string;
  status: HealthStatus;
  errorRate: number;
  p95LatencyMs: number;
}

interface DigestConfig {
  apiKey: string;
  fromEmail: string;
  recipients: string[];
}

const TIME_ZONE = 'America/New_York';
const SEND_HOUR = 8;
const RETRY_WINDOW_MINUTES = 15;
const MAX_ATTEMPTS_PER_DAY = 4;
const CHECK_INTERVAL_MS = 30_000;

const MOCK_STATUSES: MockIntegrationStatus[] = [
  { name: 'Payroll', status: 'healthy', errorRate: 0.2, p95LatencyMs: 420 },
  { name: 'E-signature', status: 'degraded', errorRate: 2.2, p95LatencyMs: 920 },
  { name: 'ATS', status: 'unhealthy', errorRate: 7.4, p95LatencyMs: 530 },
  { name: 'Directory sync', status: 'healthy', errorRate: 0.3, p95LatencyMs: 510 },
  { name: 'Notifications', status: 'degraded', errorRate: 0.4, p95LatencyMs: 1280 },
];

let schedulerStarted = false;

function readConfig(): DigestConfig | undefined {
  const apiKey = process.env['SENDGRID_API_KEY'];
  const fromEmail = process.env['SENDGRID_FROM_EMAIL'];
  const recipients = process.env['HEALTH_DIGEST_TO']
    ?.split(',')
    .map((email) => email.trim())
    .filter(Boolean);
  const missing: string[] = [];

  if (!apiKey) missing.push('SENDGRID_API_KEY');
  if (!fromEmail) missing.push('SENDGRID_FROM_EMAIL');
  if (!recipients?.length) missing.push('HEALTH_DIGEST_TO');

  if (missing.length) {
    console.info(`Daily health digest is disabled; configure ${missing.join(', ')}.`);
    return undefined;
  }

  if (!apiKey || !fromEmail || !recipients?.length) return undefined;

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(fromEmail)) {
    throw new Error('SENDGRID_FROM_EMAIL must be a valid email address.');
  }
  if (!recipients.every((email) => emailPattern.test(email))) {
    throw new Error('HEALTH_DIGEST_TO must contain valid email addresses.');
  }

  return { apiKey, fromEmail, recipients };
}

function localClockParts(date: Date): { dateKey: string; minutesAfterMidnight: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value] as const),
  );

  return {
    dateKey: `${parts['year']}-${parts['month']}-${parts['day']}`,
    minutesAfterMidnight: Number(parts['hour']) * 60 + Number(parts['minute']),
  };
}

function buildDigest(date: Date): { subject: string; text: string; html: string } {
  const formattedDate = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeZone: TIME_ZONE,
  }).format(date);
  const needsAttention = MOCK_STATUSES.filter((item) => item.status !== 'healthy');
  const overallStatus: HealthStatus = MOCK_STATUSES.some((item) => item.status === 'unhealthy')
    ? 'unhealthy'
    : needsAttention.length
      ? 'degraded'
      : 'healthy';
  const lines = MOCK_STATUSES.map(
    (item) =>
      `${item.name}: ${item.status} | ${item.errorRate.toFixed(2)}% errors | p95 ${item.p95LatencyMs} ms`,
  );
  const rows = MOCK_STATUSES.map(
    (item) =>
      `<tr><td>${item.name}</td><td>${item.status}</td><td>${item.errorRate.toFixed(2)}%</td><td>${item.p95LatencyMs} ms</td></tr>`,
  ).join('');

  return {
    subject: `[DEMO] Daily integration health — ${formattedDate}`,
    text: [
      `Daily integration health — ${formattedDate}`,
      `Overall status: ${overallStatus}. ${needsAttention.length} of ${MOCK_STATUSES.length} integrations need attention.`,
      '',
      ...lines,
      '',
      'This report uses mock data for testing and does not represent production health.',
    ].join('\n'),
    html: `<div style="font-family:Arial,sans-serif;color:#292b40;max-width:680px">
      <p style="color:#9a6b45;font-weight:bold">DEMO DATA — NOT PRODUCTION HEALTH</p>
      <h1>Daily integration health</h1>
      <p>${formattedDate} · Overall status: <strong>${overallStatus}</strong></p>
      <p>${needsAttention.length} of ${MOCK_STATUSES.length} integrations need attention.</p>
      <table style="border-collapse:collapse;width:100%">
        <thead><tr><th align="left">Integration</th><th align="left">Status</th><th align="left">Errors</th><th align="left">P95 latency</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="color:#77798a;font-size:12px">This report uses mock data for testing and does not represent production health.</p>
    </div>`,
  };
}

async function sendDigest(config: DigestConfig, date: Date): Promise<void> {
  const digest = buildDigest(date);
  const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      personalizations: [{ to: config.recipients.map((email) => ({ email })) }],
      from: { email: config.fromEmail },
      subject: digest.subject,
      content: [
        { type: 'text/plain', value: digest.text },
        { type: 'text/html', value: digest.html },
      ],
    }),
  });

  if (!response.ok) {
    const responseBody = await response.text();
    throw new Error(`SendGrid rejected the daily digest (${response.status}): ${responseBody}`);
  }
}

export function startDailyHealthDigest(): void {
  if (schedulerStarted) return;

  const config = readConfig();
  if (!config) return;

  schedulerStarted = true;
  let sentDateKey: string | undefined;
  let attemptDateKey: string | undefined;
  let attemptsToday = 0;
  let nextAttemptAt = 0;
  let sending = false;

  const checkSchedule = async (): Promise<void> => {
    const now = new Date();
    const { dateKey, minutesAfterMidnight } = localClockParts(now);
    const sendMinute = SEND_HOUR * 60;

    if (
      sentDateKey === dateKey ||
      minutesAfterMidnight < sendMinute ||
      minutesAfterMidnight >= sendMinute + RETRY_WINDOW_MINUTES ||
      sending ||
      Date.now() < nextAttemptAt
    ) {
      return;
    }

    if (attemptDateKey !== dateKey) {
      attemptDateKey = dateKey;
      attemptsToday = 0;
    }
    if (attemptsToday >= MAX_ATTEMPTS_PER_DAY) return;

    attemptsToday += 1;
    sending = true;
    try {
      await sendDigest(config, now);
      sentDateKey = dateKey;
      console.info(`Daily demo health digest sent for ${dateKey} (${TIME_ZONE}).`);
    } catch (error) {
      nextAttemptAt = Date.now() + attemptsToday * 60_000;
      console.error('Failed to send daily demo health digest.', error);
    } finally {
      sending = false;
    }
  };

  const timer = setInterval(() => {
    void checkSchedule();
  }, CHECK_INTERVAL_MS);
  timer.unref();
  void checkSchedule();
  console.info(`Daily demo health digest scheduled for ${SEND_HOUR}:00 ${TIME_ZONE}.`);
}
