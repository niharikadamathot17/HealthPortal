import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, Inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { FormsModule } from '@angular/forms';

type HealthStatus = 'healthy' | 'degraded' | 'unhealthy';
type TimeWindow = 1 | 6 | 24;
type NavigationSection = 'overview' | 'integrations' | 'attention';

interface IntegrationDefinition {
  id: string;
  name: string;
  category: string;
  initials: string;
  color: string;
  baseLatencyMs: number;
  p95LatencyMs: number;
  errorRate: number;
  salt: number;
}

interface RequestLog {
  integrationId: string;
  timestamp: number;
  statusCode: number;
  latencyMs: number;
}

interface IntegrationHealth {
  definition: IntegrationDefinition;
  status: HealthStatus;
  requestCount: number;
  errorCount: number;
  errorRate: number;
  p95LatencyMs: number;
  latestRequestAt: number;
}

interface StatusCount {
  status: HealthStatus;
  label: string;
  count: number;
}

const INTEGRATIONS: IntegrationDefinition[] = [
  {
    id: 'payroll',
    name: 'Payroll',
    category: 'Payroll & benefits',
    initials: 'P',
    color: 'violet',
    baseLatencyMs: 180,
    p95LatencyMs: 420,
    errorRate: 0.002,
    salt: 13,
  },
  {
    id: 'esign',
    name: 'E-signature',
    category: 'Document management',
    initials: 'E',
    color: 'blue',
    baseLatencyMs: 390,
    p95LatencyMs: 920,
    errorRate: 0.022,
    salt: 29,
  },
  {
    id: 'ats',
    name: 'ATS',
    category: 'Applicant tracking',
    initials: 'A',
    color: 'orange',
    baseLatencyMs: 220,
    p95LatencyMs: 530,
    errorRate: 0.074,
    salt: 47,
  },
  {
    id: 'directory',
    name: 'Directory sync',
    category: 'Identity & access',
    initials: 'D',
    color: 'teal',
    baseLatencyMs: 210,
    p95LatencyMs: 510,
    errorRate: 0.003,
    salt: 61,
  },
  {
    id: 'notifications',
    name: 'Notifications',
    category: 'Messaging',
    initials: 'N',
    color: 'pink',
    baseLatencyMs: 360,
    p95LatencyMs: 1280,
    errorRate: 0.004,
    salt: 83,
  },
];

const REFRESH_INTERVAL_MS = 60_000;
const LOG_RETENTION_HOURS = 24;
const REQUESTS_PER_MINUTE = 8;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements OnInit, OnDestroy {
  readonly integrations = INTEGRATIONS;
  readonly timeWindows: TimeWindow[] = [1, 6, 24];
  readonly refreshIntervalSeconds = REFRESH_INTERVAL_MS / 1000;
  readonly errorThresholds = { degraded: 1, unhealthy: 5 };
  readonly latencyThresholds = { degraded: 750, unhealthy: 1500 };

  selectedWindow: TimeWindow = 1;
  activeSection: NavigationSection = 'overview';
  searchTerm = '';
  showAttentionOnly = false;
  isRefreshing = false;
  lastUpdated = Date.now();
  logs: RequestLog[] = [];
  healthRows: IntegrationHealth[] = [];

  private refreshTimer: ReturnType<typeof setInterval> | undefined;

  constructor(@Inject(PLATFORM_ID) private readonly platformId: object) {}

  ngOnInit(): void {
    this.logs = this.createSyntheticLogs(this.lastUpdated);
    this.updateHealthRows();
    if (isPlatformBrowser(this.platformId)) {
      this.refreshTimer = setInterval(() => this.refresh(), REFRESH_INTERVAL_MS);
    }
  }

  ngOnDestroy(): void {
    if (this.refreshTimer !== undefined) {
      clearInterval(this.refreshTimer);
    }
  }

  get displayDate(): string {
    return new Intl.DateTimeFormat('en', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(this.lastUpdated).toUpperCase();
  }

  private updateHealthRows(): void {
    const cutoff = this.lastUpdated - this.selectedWindow * 60 * 60 * 1000;
    this.healthRows = this.integrations.map((definition) => {
      const requests = this.logs.filter(
        (log) => log.integrationId === definition.id && log.timestamp >= cutoff,
      );
      const latencies = requests.map((log) => log.latencyMs).sort((a, b) => a - b);
      const errorCount = requests.filter((log) => log.statusCode >= 400).length;
      const errorRate = requests.length ? (errorCount / requests.length) * 100 : 0;
      const p95Index = latencies.length
        ? Math.ceil(latencies.length * 0.95) - 1
        : -1;

      return {
        definition,
        status: this.classifyHealth(errorRate, p95Index >= 0 ? latencies[p95Index] : 0),
        requestCount: requests.length,
        errorCount,
        errorRate,
        p95LatencyMs: p95Index >= 0 ? latencies[p95Index] : 0,
        latestRequestAt: requests.reduce(
          (latest, request) => Math.max(latest, request.timestamp),
          0,
        ),
      };
    });
  }

  get filteredRows(): IntegrationHealth[] {
    const query = this.searchTerm.trim().toLowerCase();
    return this.healthRows.filter((row) => {
      const matchesSearch =
        !query ||
        row.definition.name.toLowerCase().includes(query) ||
        row.definition.category.toLowerCase().includes(query);
      const matchesStatus = !this.showAttentionOnly || row.status !== 'healthy';
      return matchesSearch && matchesStatus;
    });
  }

  get overallStatus(): HealthStatus {
    if (this.healthRows.some((row) => row.status === 'unhealthy')) return 'unhealthy';
    if (this.healthRows.some((row) => row.status === 'degraded')) return 'degraded';
    return 'healthy';
  }

  get attentionCount(): number {
    return this.healthRows.filter((row) => row.status !== 'healthy').length;
  }

  get attentionRows(): IntegrationHealth[] {
    return this.healthRows.filter((row) => row.status !== 'healthy');
  }

  get statusBreakdown(): StatusCount[] {
    return [
      {
        status: 'healthy',
        label: 'Healthy',
        count: this.healthRows.filter((row) => row.status === 'healthy').length,
      },
      {
        status: 'degraded',
        label: 'Degraded',
        count: this.healthRows.filter((row) => row.status === 'degraded').length,
      },
      {
        status: 'unhealthy',
        label: 'Unhealthy',
        count: this.healthRows.filter((row) => row.status === 'unhealthy').length,
      },
    ];
  }

  get statusChartGradient(): string {
    const total = this.healthRows.length;
    if (!total) return 'conic-gradient(#eceef2 0deg 360deg)';

    const [healthy, degraded] = this.statusBreakdown.map((item) => item.count);
    const healthyEnd = (healthy / total) * 100;
    const degradedEnd = ((healthy + degraded) / total) * 100;

    return `conic-gradient(#4dae82 0% ${healthyEnd}%, #e5ae59 ${healthyEnd}% ${degradedEnd}%, #e4766f ${degradedEnd}% 100%)`;
  }

  get statusChartLabel(): string {
    return this.statusBreakdown.map(({ label, count }) => `${count} ${label.toLowerCase()}`).join(', ');
  }

  get topPriority(): IntegrationHealth | undefined {
    return this.healthRows.find((row) => row.status === 'unhealthy');
  }

  get totalRequests(): number {
    return this.healthRows.reduce((total, row) => total + row.requestCount, 0);
  }

  get overallSuccessRate(): number {
    const totalErrors = this.healthRows.reduce((total, row) => total + row.errorCount, 0);
    return this.totalRequests ? ((this.totalRequests - totalErrors) / this.totalRequests) * 100 : 100;
  }

  classifyHealth(errorRate: number, p95LatencyMs: number): HealthStatus {
    if (errorRate >= this.errorThresholds.unhealthy || p95LatencyMs >= this.latencyThresholds.unhealthy) {
      return 'unhealthy';
    }
    if (errorRate >= this.errorThresholds.degraded || p95LatencyMs >= this.latencyThresholds.degraded) {
      return 'degraded';
    }
    return 'healthy';
  }

  setWindow(window: TimeWindow): void {
    this.selectedWindow = window;
    this.updateHealthRows();
  }

  toggleAttentionOnly(): void {
    this.navigateTo(this.showAttentionOnly ? 'integrations' : 'attention');
  }

  navigateTo(section: NavigationSection): void {
    this.activeSection = section;
    this.showAttentionOnly = section === 'attention';

    if (isPlatformBrowser(this.platformId)) {
      const targetId = section === 'overview' ? 'overview' : 'integrations';
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  refresh(): void {
    if (this.isRefreshing) return;
    this.isRefreshing = true;
    this.lastUpdated = Date.now();
    this.logs = this.createSyntheticLogs(this.lastUpdated);
    this.updateHealthRows();
    setTimeout(() => {
      this.isRefreshing = false;
    }, 350);
  }

  formatTime(timestamp: number): string {
    return timestamp
      ? new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(timestamp)
      : 'No recent requests';
  }

  private createSyntheticLogs(now: number): RequestLog[] {
    const logs: RequestLog[] = [];
    const totalMinutes = LOG_RETENTION_HOURS * 60;

    for (const integration of this.integrations) {
      for (let minute = 0; minute < totalMinutes; minute += 1) {
        for (let request = 0; request < REQUESTS_PER_MINUTE; request += 1) {
          const sequence = minute * REQUESTS_PER_MINUTE + request;
          const errorSample = (sequence * 7919 + integration.salt * 104729) % 10_000;
          const isError = errorSample < integration.errorRate * 10_000;
          const isTailLatency = (sequence * 37 + integration.salt) % 16 === 0;
          const normalVariation = (sequence * 53 + integration.salt * 7) % 100;

          logs.push({
            integrationId: integration.id,
            timestamp:
              now -
              minute * 60_000 -
              Math.floor((request * 60_000) / REQUESTS_PER_MINUTE),
            statusCode: isError ? (sequence % 2 ? 502 : 503) : 200,
            latencyMs: isTailLatency
              ? integration.p95LatencyMs
              : integration.baseLatencyMs + normalVariation,
          });
        }
      }
    }

    return logs;
  }
}
