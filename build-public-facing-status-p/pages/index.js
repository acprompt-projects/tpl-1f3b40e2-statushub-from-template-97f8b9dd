import { useState, useEffect } from "react";
import { fetchStatusData } from "../lib/api";

const STATUS_CFG = {
  operational: { label: "Operational", color: "#22c55e", bg: "#f0fdf4" },
  degraded: { label: "Degraded Performance", color: "#f59e0b", bg: "#fffbeb" },
  partial_outage: { label: "Partial Outage", color: "#f97316", bg: "#fff7ed" },
  major_outage: { label: "Major Outage", color: "#ef4444", bg: "#fef2f2" },
  maintenance: { label: "Maintenance", color: "#6366f1", bg: "#eef2ff" },
};

const INCIDENT_SEVERITY = { minor: "#f59e0b", major: "#f97316", critical: "#ef4444" };

function overallStatus(services) {
  if (!services.length) return "operational";
  const weights = { operational: 0, degraded: 1, partial_outage: 2, major_outage: 3, maintenance: 1 };
  const max = Math.max(...services.map((s) => weights[s.status] || 0));
  return Object.entries(weights).find(([, w]) => w === max)?.[0] || "operational";
}

export default function StatusPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [expandedIncident, setExpandedIncident] = useState(null);

  useEffect(() => {
    fetchStatusData()
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
    const id = setInterval(() => fetchStatusData().then(setData).catch(() => {}), 30000);
    return () => clearInterval(id);
  }, []);

  const brand = data?.organization || { name: "StatusHub", logoUrl: null };
  const services = data?.services || [];
  const incidents = data?.incidents || [];
  const uptimeHistory = data?.uptimeHistory || {};
  const overall = overallStatus(services);
  const cfg = STATUS_CFG[overall] || STATUS_CFG.operational;

  if (loading) return <div style={s.center}><div style={s.spinner}/></div>;

  return (
    <div style={s.page}>
      <header style={s.header}>
        <div style={s.headerInner}>
          <div style={s.brand}>
            {brand.logoUrl && <img src={brand.logoUrl} alt="" style={s.logo}/>}
            <h1 style={s.title}>{brand.name} Status</h1>
          </div>
          <span style={s.lastUpdated}>Updated {new Date().toLocaleTimeString()}</span>
        </div>
      </header>

      <main style={s.main}>
        <div style={{ ...s.banner, background: cfg.bg, borderColor: cfg.color }}>
          <span style={{ ...s.bannerDot, background: cfg.color }}/>
          <span style={{ ...s.bannerText, color: cfg.color }}>
            All Systems {cfg.label}
          </span>
        </div>

        {incidents.length > 0 && (
          <section style={s.section}>
            <h2 style={s.sectionTitle}>Active Incidents</h2>
            {incidents.map((inc) => (
              <div key={inc.id} style={s.incidentCard}>
                <div style={s.incidentHeader} onClick={() => setExpandedIncident(expandedIncident === inc.id ? null : inc.id)}>
                  <span style={{ ...s.severityDot, background: INCIDENT_SEVERITY[inc.severity] || "#999" }}/>
                  <div style={s.incidentInfo}>
                    <strong>{inc.title}</strong>
                    <span style={s.incidentMeta}>{inc.serviceNames?.join(", ")} · {inc.startedAt ? new Date(inc.startedAt).toLocaleString() : "Ongoing"}</span>
                  </div>
                  <span style={s.chevron}>{expandedIncident === inc.id ? "▲" : "▼"}</span>
                </div>
                {expandedIncident === inc.id && inc.updates?.length > 0 && (
                  <div style={s.incidentUpdates}>
                    {inc.updates.map((u, i) => (
                      <div key={i} style={s.updateRow}>
                        <span style={s.updateTime}>{new Date(u.timestamp).toLocaleString()}</span>
                        <span style={s.updateBody}>{u.body}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        <section style={s.section}>
          <h2 style={s.sectionTitle}>Services</h2>
          {services.map((svc) => {
            const sc = STATUS_CFG[svc.status] || STATUS_CFG.operational;
            const history = uptimeHistory[svc.id] || [];
            return (
              <div key={svc.id} style={s.serviceRow}>
                <div style={s.serviceInfo}>
                  <span style={{ ...s.statusDot, background: sc.color }}/>
                  <span style={s.serviceName}>{svc.name}</span>
                  <span style={{ ...s.statusLabel, color: sc.color }}>{sc.label}</span>
                </div>
                <div style={s.uptimeBar}>
                  {history.map((day, i) => (
                    <div key={i} title={`${day.date}: ${day.uptime}%`} style={{
                      ...s.uptimeDay,
                      background: day.uptime >= 99.5 ? "#22c55e" : day.uptime >= 95 ? "#f59e0b" : "#ef4444",
                    }}/>
                  ))}
                  {history.length === 0 && <span style={s.noHistory}>No uptime data</span>}
                </div>
              </div>
            );
          })}
        </section>

        <section style={{ ...s.section, textAlign: "center" }}>
          <h2 style={s.sectionTitle}>Subscribe to Updates</h2>
          <p style={s.subText}>Get notified when incidents occur or resolve.</p>
          {subscribed ? (
            <p style={s.subSuccess}>✓ Subscribed! You&apos;ll receive email updates.</p>
          ) : (
            <form style={s.subForm} onSubmit={(e) => { e.preventDefault(); if (email) setSubscribed(true); }}>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" style={s.emailInput}/>
              <button type="submit" style={s.subBtn}>Subscribe</button>
            </form>
          )}
        </section>
      </main>

      <footer style={s.footer}>
        <span>Powered by <strong>StatusHub</strong></span>
        <span>·</span>
        <span>{new Date().getFullYear()}</span>
      </footer>
    </div>
  );
}

const s = {
  page: { fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif", minHeight: "100vh", background: "#f8fafc", color: "#1e293b", margin: 0 },
  center: { display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh" },
  spinner: { width: 40, height: 40, border: "4px solid #e2e8f0", borderTopColor: "#6366f1", borderRadius: "50%", animation: "spin 1s linear infinite" },
  header: { background: "#fff", borderBottom: "1px solid #e2e8f0", padding: "0 16px" },
  headerInner: { maxWidth: 800, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 0", flexWrap: "wrap", gap: 8 },
  brand: { display: "flex", alignItems: "center", gap: 12 },
  logo: { height: 32, width: 32, borderRadius: 6 },
  title: { fontSize: 20, fontWeight: 700, margin: 0 },
  lastUpdated: { fontSize: 12, color: "#94a3b8" },
  main: { maxWidth: 800, margin: "0 auto", padding: "24px 16px" },
  banner: { display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderRadius: 10, border: "1px solid", marginBottom: 24 },
  bannerDot: { width: 12, height: 12, borderRadius: "50%", flexShrink: 0 },
  bannerText: { fontWeight: 600, fontSize: 15 },
  section: { marginBottom: 28 },
  sectionTitle: { fontSize: 15, fontWeight: 600, margin: "0 0 12px", color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em" },
  incidentCard: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, marginBottom: 8, overflow: "hidden" },
  incidentHeader: { display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", cursor: "pointer" },
  severityDot: { width: 10, height: 10, borderRadius: "50%", flexShrink: 0 },
  incidentInfo: { flex: 1, display: "flex", flexDirection: "column", gap: 2 },
  incidentMeta: { fontSize: 12, color: "#94a3b8" },
  chevron: { fontSize: 12, color: "#94a3b8" },
  incidentUpdates: { borderTop: "1px solid #f1f5f9", padding: "8px 16px 12px", background: "#f8fafc" },
  updateRow: { display: "flex", gap: 12, padding: "6px 0", fontSize: 13 },
  updateTime: { color: "#94a3b8", whiteSpace: "nowrap", minWidth: 150 },
  updateBody: { color: "#475569" },
  serviceRow: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: "12px 16px", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  serviceInfo: { display: "flex", alignItems: "center", gap: 10, flex: "1 1 auto" },
  statusDot: { width: 10, height: 10, borderRadius: "50%", flexShrink: 0 },
  serviceName: { fontWeight: 500, fontSize: 14 },
  statusLabel: { fontSize: 12, fontWeight: 500 },
  uptimeBar: { display: "flex", gap: 2, flex: "0 1 280px", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" },
  uptimeDay: { width: 6, height: 20, borderRadius: 2 },
  noHistory: { fontSize: 11, color: "#cbd5e1" },
  subText: { fontSize: 14, color: "#64748b", margin: "0 0 12px" },
  subSuccess: { color: "#22c55e", fontWeight: 500, fontSize: 14 },
  subForm: { display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" },
  emailInput: { padding: "10px 14px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: 14, width: 260, outline: "none" },
  subBtn: { padding: "10px 20px", background: "#6366f1", color: "#fff", border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" },
  footer: { textAlign: "center", padding: "24px 16px", fontSize: 13, color: "#94a3b8", display: "flex", justifyContent: "center", gap: 8 },
};