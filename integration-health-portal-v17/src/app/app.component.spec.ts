import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should default to a one-hour health window', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.selectedWindow).toBe(1);
  });

  it('should summarize all integrations in the status chart', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const app = fixture.componentInstance;

    expect(app.statusBreakdown.reduce((total, item) => total + item.count, 0)).toBe(5);
    expect(app.statusChartGradient).toContain('conic-gradient');
  });

  it('should switch sidebar views and apply the attention filter', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    app.navigateTo('attention');
    expect(app.activeSection).toBe('attention');
    expect(app.showAttentionOnly).toBeTrue();

    app.navigateTo('integrations');
    expect(app.activeSection).toBe('integrations');
    expect(app.showAttentionOnly).toBeFalse();

    app.navigateTo('overview');
    expect(app.activeSection).toBe('overview');
  });

  it('should flag errors and latency independently using the documented thresholds', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    expect(app.classifyHealth(0.5, 500)).toBe('healthy');
    expect(app.classifyHealth(1, 500)).toBe('degraded');
    expect(app.classifyHealth(0.5, 750)).toBe('degraded');
    expect(app.classifyHealth(5, 500)).toBe('unhealthy');
    expect(app.classifyHealth(0.5, 1500)).toBe('unhealthy');
  });

  it('should render the synthetic integration dashboard', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('h1')?.textContent).toContain('Good morning, Jordan');
    expect(compiled.querySelectorAll('tbody tr').length).toBe(5);
    expect(compiled.textContent).toContain('Synthetic request data');
  });
});
