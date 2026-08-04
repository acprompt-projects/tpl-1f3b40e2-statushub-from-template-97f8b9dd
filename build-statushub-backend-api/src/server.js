const express = require("express");
const cors = require("cors");
const { db, stmts } = require("./db");
const crypto = require("crypto");
const { execSync } = require("child_process");

const app = express();
app.use(cors());
app.use(express.json());

const uid = () => crypto.randomUUID();

// --- Services ---
app.get("/api/services", (_q, res) => res.json(stmts.listServices.all()));
app.post("/api/services", (req, res) => {
  const { name, url, method, interval_seconds } = req.body;
  if (!name || !url) return res.status(400).json({ error: "name and url required" });
  const id = uid();
  stmts.insertService.run(id, name, url, method || "GET", interval_seconds || 60, "operational");
  res.status(201).json(stmts.getService.get(id));
});
app.get("/api/services/:id", (req, res) => {
  const s = stmts.getService.get(req.params.id);
  s ? res.json(s) : res.status(404).json({ error: "not found" });
});
app.patch("/api/services/:id", (req, res) => {
  const b = req.body;
  stmts.updateService.run(b.name, b.url, b.method, b.interval_seconds, b.current_status, req.params.id);
  const s = stmts.getService.get(req.params.id);
  s ? res.json(s) : res.status(404).json({ error: "not found" });
});
app.delete("/api/services/:id", (req, res) => {
  stmts.deleteService.run(req.params.id);
  res.status(204).end();
});

// --- Incidents ---
app.get("/api/incidents", (req, res) => res.json(stmts.listAllIncidents.all(req.query.limit || 50)));
app.post("/api/incidents", (req, res) => {
  const { service_id, title, status, severity, body } = req.body;
  if (!service_id || !title) return res.status(400).json({ error: "service_id and title required" });
  const id = uid();
  stmts.insertIncident.run(id, service_id, title, status || "investigating", severity || "minor", body || "");
  const inc = stmts.getIncident.get(id);
  fireWebhooks("incident.created", inc);
  res.status(201).json(inc);
});
app.get("/api/incidents/:id", (req, res) => {
  const i = stmts.getIncident.get(req.params.id);
  i ? res.json(i) : res.status(404).json({ error: "not found" });
});
app.patch("/api/incidents/:id", (req, res) => {
  const b = req.body;
  const resolved_at = b.status === "resolved" ? new Date().toISOString() : null;
  stmts.updateIncident.run(b.title, b.status, b.severity, b.body, resolved_at, req.params.id);
  const i = stmts.getIncident.get(req.params.id);
  fireWebhooks("incident.updated", i);
  res.json(i);
});
app.get("/api/services/:id/incidents", (req, res) => res.json(stmts.listIncidents.all(req.params.id)));

// --- Status History ---
app.get("/api/services/:id/history", (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 100, 1000);
  res.json(stmts.getHistory.all(req.params.id, limit));
});

// --- Webhooks ---
app.post("/api/webhooks", (req, res) => {
  const { service_id, url, events } = req.body;
  if (!url) return res.status(400).json({ error: "url required" });
  const id = uid();
  stmts.insertWebhook.run(id, service_id || null, url, events || "incident.created,incident.updated,service.status_change");
  res.status(201).json({ id, service_id, url });
});
app.get("/api/webhooks", (_q, res) => res.json(stmts.listAllWebhooks.all()));
app.get("/api/services/:id/webhooks", (req, res) => res.json(stmts.listWebhooks.all(req.params.id)));
app.delete("/api/webhooks/:id", (req, res) => { stmts.deleteWebhook.run(req.params.id); res.status(204).end(); });

// --- Health Check Polling ---
async function checkService(svc) {
  const start = Date.now();
  try {
    const resp = await fetch(svc.url, { method: svc.method || "GET", signal: AbortSignal.timeout(10000) });
    const ms = Date.now() - start;
    const status = resp.ok ? "operational" : "degraded";
    stmts.insertHistory.run(svc.id, status, ms);
    if (svc.current_status !== status) {
      stmts.updateServiceStatus.run(status, svc.id);
      fireWebhooks("service.status_change", { service_id: svc.id, previous: svc.current_status, current: status });
    }
    return { service_id: svc.id, status, response_time_ms: ms };
  } catch {
    const ms = Date.now() - start;
    stmts.insertHistory.run(svc.id, "down", ms);
    if (svc.current_status !== "down") {
      stmts.updateServiceStatus.run("down", svc.id);
      fireWebhooks("service.status_change", { service_id: svc.id, previous: svc.current_status, current: "down" });
    }
    return { service_id: svc.id, status: "down", response_time_ms: ms };
  }
}

app.post("/api/poll", async (_q, res) => {
  const services = stmts.listServices.all();
  const results = await Promise.all(services.map(s => checkService(s)));
  res.json({ polled: results.length, results });
});

// --- Webhook Dispatcher ---
async function fireWebhooks(event, payload) {
  const hooks = stmts.listAllWebhooks.all();
  for (const h of hooks) {
    const evts = (h.events || "").split(",");
    if (!evts.includes(event)) continue;
    if (h.service_id && payload.service_id && h.service_id !== payload.service_id) continue;
    try {
      await fetch(h.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, timestamp: new Date().toISOString(), payload }), signal: AbortSignal.timeout(5000) });
    } catch {}
  }
}

// --- Dashboard Aggregate ---
app.get("/api/dashboard", (_q, res) => {
  const services = stmts.listServices.all();
  const summary = { operational: 0, degraded: 0, down: 0 };
  services.forEach(s => { if (summary[s.current_status] !== undefined) summary[s.current_status]++; });
  const incidents = stmts.listAllIncidents.all(10);
  res.json({ total_services: services.length, summary, recent_incidents: incidents });
});

const PORT = process.env.PORT || 3000;
const fs = require("fs");
const dataDir = require("path").join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
require("./db"); // ensure schema
app.listen(PORT, () => console.log(`StatusHub API listening on port ${PORT}`));