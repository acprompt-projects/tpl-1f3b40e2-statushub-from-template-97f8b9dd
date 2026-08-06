export type ServiceProtocol = "http" | "tcp";

export interface ServiceEndpoint {
  id: string;
  name: string;
  protocol: ServiceProtocol;
  target: string;          // URL for http, host for tcp
  port?: number;           // port for tcp
  intervalSec: number;
  timeoutMs: number;
  expectedStatus?: number; // HTTP only – default 200
  headers?: Record<string, string>;
  failureThreshold?: number; // consecutive failures before incident (default 2)
}

export interface CheckResult {
  serviceId: string;
  timestamp: number;
  up: boolean;
  responseTimeMs: number;
  statusCode?: number;
  error?: string;
}

export interface UptimeWindow {
  serviceId: string;
  results: CheckResult[];
  windowSize: number;        // max results to keep
  uptimePercent: number;
  avgResponseMs: number;
  consecutiveFailures: number;
  openIncidentId: string | null;
}

export interface IncidentPayload {
  serviceId: string;
  serviceName: string;
  title: string;
  description: string;
  startedAt: number;
}

export interface IncidentResolvePayload {
  incidentId: string;
  resolvedAt: number;
}

export interface MonitorConfig {
  apiBaseUrl: string;
  apiToken?: string;
  defaultIntervalSec: number;
  defaultTimeoutMs: number;
  defaultFailureThreshold: number;
  resultWindowSize: number;
}

export interface MonitorCallbacks {
  onCheckComplete?: (result: CheckResult) => void;
  onCreateIncident?: (payload: IncidentPayload) => Promise<string | null>; // returns incident id
  onResolveIncident?: (payload: IncidentResolvePayload) => Promise<void>;
}