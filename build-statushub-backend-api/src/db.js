const Database = require("better-sqlite3");
const path = require("path");
const db = new Database(path.join(__dirname, "..", "data", "statushub.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  method TEXT DEFAULT 'GET',
  interval_seconds INTEGER DEFAULT 60,
  current_status TEXT DEFAULT 'operational',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES services(id),
  title TEXT NOT NULL,
  status TEXT DEFAULT 'investigating',
  severity TEXT DEFAULT 'minor',
  body TEXT DEFAULT '',
  started_at TEXT DEFAULT (datetime('now')),
  resolved_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id TEXT NOT NULL REFERENCES services(id),
  status TEXT NOT NULL,
  response_time_ms INTEGER,
  checked_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  service_id TEXT REFERENCES services(id),
  url TEXT NOT NULL,
  events TEXT DEFAULT 'incident.created,incident.updated,service.status_change',
  created_at TEXT DEFAULT (datetime('now'))
);
`;

db.exec(SCHEMA);

const stmts = {
  insertService: db.prepare("INSERT INTO services (id,name,url,method,interval_seconds,current_status) VALUES (?,?,?,?,?,?)"),
  getService: db.prepare("SELECT * FROM services WHERE id=?"),
  listServices: db.prepare("SELECT * FROM services ORDER BY created_at DESC"),
  updateService: db.prepare("UPDATE services SET name=COALESCE(?,name),url=COALESCE(?,url),method=COALESCE(?,method),interval_seconds=COALESCE(?,interval_seconds),current_status=COALESCE(?,current_status) WHERE id=?"),
  deleteService: db.prepare("DELETE FROM services WHERE id=?"),
  updateServiceStatus: db.prepare("UPDATE services SET current_status=? WHERE id=?"),
  insertIncident: db.prepare("INSERT INTO incidents (id,service_id,title,status,severity,body) VALUES (?,?,?,?,?,?)"),
  getIncident: db.prepare("SELECT * FROM incidents WHERE id=?"),
  listIncidents: db.prepare("SELECT * FROM incidents WHERE service_id=? ORDER BY created_at DESC"),
  listAllIncidents: db.prepare("SELECT i.*, s.name as service_name FROM incidents i JOIN services s ON i.service_id=s.id ORDER BY i.created_at DESC LIMIT ?"),
  updateIncident: db.prepare("UPDATE incidents SET title=COALESCE(?,title),status=COALESCE(?,status),severity=COALESCE(?,severity),body=COALESCE(?,body),resolved_at=COALESCE(?,resolved_at),updated_at=datetime('now') WHERE id=?"),
  insertHistory: db.prepare("INSERT INTO status_history (service_id,status,response_time_ms) VALUES (?,?,?)"),
  getHistory: db.prepare("SELECT * FROM status_history WHERE service_id=? ORDER BY checked_at DESC LIMIT ?"),
  insertWebhook: db.prepare("INSERT INTO webhooks (id,service_id,url,events) VALUES (?,?,?,?)"),
  listWebhooks: db.prepare("SELECT * FROM webhooks WHERE service_id=?"),
  listAllWebhooks: db.prepare("SELECT * FROM webhooks"),
  deleteWebhook: db.prepare("DELETE FROM webhooks WHERE id=?"),
  getWebhooksForEvent: db.prepare("SELECT * FROM webhooks WHERE events LIKE ? OR service_id IS NULL"),
};

module.exports = { db, stmts };