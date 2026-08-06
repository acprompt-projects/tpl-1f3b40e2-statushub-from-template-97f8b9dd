import {
  ServiceEndpoint, CheckResult, UptimeWindow, MonitorConfig,
  MonitorCallbacks, IncidentPayload, IncidentResolvePayload,
} from "./types";

const DEFAULT_CONFIG: MonitorConfig = {
  apiBaseUrl: "http://localhost:3000/api",
  defaultIntervalSec: 30,
  defaultTimeoutMs: 5000,
  defaultFailureThreshold: 2,
  resultWindowSize: 1440, // ~24h at 1-min intervals
};

export class UptimeMonitor {
  private config: MonitorConfig;
  private callbacks: MonitorCallbacks;
  private services = new Map<string, ServiceEndpoint>();
  private windows = new Map<string, UptimeWindow>();
  private timers = new Map<string, ReturnType<typeof setInterval>>();
  private running = false;

  constructor(config: Partial<MonitorConfig> = {}, callbacks: MonitorCallbacks = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.callbacks = callbacks;
  }

  /* ---- public API ---- */

  register(service: ServiceEndpoint): void {
    if (this.services.has(service.id)) this.unregister(service.id);
    this.services.set(service.id, service);
    this.windows.set(service.id, {
      serviceId: service.id,
      results: [],
      windowSize: this.config.resultWindowSize,
      uptimePercent: 100,
      avgResponseMs: 0,
      consecutiveFailures: 0,
      openIncidentId: null,
    });
    if (this.running) this.schedule(service);
  }

  unregister(serviceId: string): void {
    this.unschedule(serviceId);
    this.services.delete(serviceId);
    this.windows.delete(serviceId);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    for (const svc of this.services.values()) this.schedule(svc);
  }

  stop(): void {
    for (const id of this.timers.keys()) this.unschedule(id);
    this.running = false;
  }

  getStatus(serviceId: string): UptimeWindow | undefined {
    return this.windows.get(serviceId);
  }

  getAllStatuses(): UptimeWindow[] {
    return Array.from(this.windows.values());
  }

  /* ---- scheduling ---- */

  private schedule(svc: ServiceEndpoint): void {
    const intervalMs = svc.intervalSec * 1000;
    // fire first check immediately, then on interval
    this.runCheck(svc.id);
    const timer = setInterval(() => this.runCheck(svc.id), intervalMs);
    this.timers.set(svc.id, timer);
  }

  private unschedule(serviceId: string): void {
    const timer = this.timers.get(serviceId);
    if (timer) { clearInterval(timer); this.timers.delete(serviceId); }
  }

  /* ---- check execution ---- */

  private async runCheck(serviceId: string): Promise<void> {
    const svc = this.services.get(serviceId);
    if (!svc) return;
    let result: CheckResult;
    if (svc.protocol === "http") result = await this.checkHttp(svc);
    else result = await this.checkTcp(svc);
    this.recordResult(result);
    this.callbacks.onCheckComplete?.(result);
  }

  private async checkHttp(svc: ServiceEndpoint): Promise<CheckResult> {
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), svc.timeoutMs);
    try {
      const res = await fetch(svc.target, {
        method: "GET",
        signal: controller.signal,
        headers: svc.headers ?? {},
      });
      clearTimeout(timer);
      const responseTimeMs = Date.now() - start;
      const expected = svc.expectedStatus ?? 200;
      return {
        serviceId: svc.id, timestamp: Date.now(), up: res.status === expected,
        responseTimeMs, statusCode: res.status,
      };
    } catch (err: any) {
      clearTimeout(timer);
      return {
        serviceId: svc.id, timestamp: Date.now(), up: false,
        responseTimeMs: Date.now() - start,
        error: err.name === "AbortError" ? "timeout" : (err.message ?? "unknown"),
      };
    }
  }

  private async checkTcp(svc: ServiceEndpoint): Promise<CheckResult> {
    const start = Date.now();
    const host = svc.target;
    const port = svc.port ?? 80;
    return new Promise<CheckResult>((resolve) => {
      const socket = await import("net");
      const sock = new socket.Socket();
      const onFail = (err: string) => {
        sock.destroy();
        resolve({
          serviceId: svc.id, timestamp: Date.now(), up: false,
          responseTimeMs: Date.now() - start, error: err,
        });
      };
      sock.setTimeout(svc.timeoutMs, () => onFail("timeout"));
      sock.once("error", (e: any) => onFail(e.message ?? "tcp_error"));
      sock.connect(port, host, () => {
        const ms = Date.now() - start;
        sock.destroy();
        resolve({
          serviceId: svc.id, timestamp: Date.now(), up: true, responseTimeMs: ms,
        });
      });
    });
  }

  /* ---- result recording & incident logic ---- */

  private recordResult(result: CheckResult): void {
    const win = this.windows.get(result.serviceId);
    if (!win) return;
    win.results.push(result);
    if (win.results.length > win.windowSize) win.results.splice(0, win.results.length - win.windowSize);

    // compute uptime & avg response
    const total = win.results.length;
    const ups = win.results.filter((r) => r.up).length;
    win.uptimePercent = total > 0 ? Math.round((ups / total) * 10000) / 100 : 0;
    const sumMs = win.results.reduce((a, r) => a + r.responseTimeMs, 0);
    win.avgResponseMs = total > 0 ? Math.round(sumMs / total) : 0;

    // consecutive failure tracking & incident creation
    const svc = this.services.get(result.serviceId)!;
    const threshold = svc.failureThreshold ?? this.config.defaultFailureThreshold;

    if (!result.up) {
      win.consecutiveFailures++;
      if (win.consecutiveFailures === threshold && !win.openIncidentId) {
        this.createIncident(result.serviceId);
      }
    } else {
      if (win.consecutiveFailures >= threshold && win.openIncidentId) {
        this.resolveIncident(result.serviceId, win.openIncidentId);
      }
      win.consecutiveFailures = 0;
    }
  }

  private async createIncident(serviceId: string): Promise<void> {
    const svc = this.services.get(serviceId);
    const win = this.windows.get(serviceId);
    if (!svc || !win) return;
    const payload: IncidentPayload = {
      serviceId,
      serviceName: svc.name,
      title: `${svc.name} is down`,
      description: `${svc.name} has failed ${win.consecutiveFailures} consecutive health checks.`,
      startedAt: Date.now(),
    };
    const id = await this.callbacks.onCreateIncident?.(payload) ?? null;
    win.openIncidentId = id;
    // also POST to backend API
    this.postToApi("/incidents", payload).catch(() => {});
  }

  private async resolveIncident(serviceId: string, incidentId: string): Promise<void> {
    const win = this.windows.get(serviceId);
    if (!win) return;
    const payload: IncidentResolvePayload = { incidentId, resolvedAt: Date.now() };
    await this.callbacks.onResolveIncident?.(payload);
    win.openIncidentId = null;
    this.patchToApi(`/incidents/${incidentId}/resolve`, payload).catch(() => {});
  }

  /* ---- API helpers ---- */

  private async postToApi(path: string, body: any): Promise<void> {
    await fetch(`${this.config.apiBaseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(this.authHeader()) },
      body: JSON.stringify(body),
    });
  }

  private async patchToApi(path: string, body: any): Promise<void> {
    await fetch(`${this.config.apiBaseUrl}${path}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...(this.authHeader()) },
      body: JSON.stringify(body),
    });
  }

  private authHeader(): Record<string, string> {
    return this.config.apiToken ? { Authorization: `Bearer ${this.config.apiToken}` } : {};
  }
}