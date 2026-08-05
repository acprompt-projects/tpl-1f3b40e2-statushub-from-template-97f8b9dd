const API_BASE = process.env.NEXT_PUBLIC_STATUSHUB_API || "https://api.statushub.io/v1";

async function request(path, opts = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...opts.headers },
    ...opts,
  });
  if (!res.ok) throw new Error(`StatusHub API ${res.status}: ${res.statusText}`);
  return res.json();
}

export async function fetchStatusData() {
  const [org, services, incidents, uptime] = await Promise.all([
    request("/organization").catch(() => ({ name: "StatusHub", logoUrl: null })),
    request("/services").catch(() => []),
    request("/incidents?active=true").catch(() => []),
    request("/uptime?days=90").catch(() => ({})),
  ]);

  const uptimeHistory = {};
  if (Array.isArray(uptime)) {
    for (const entry of uptime) {
      if (!uptimeHistory[entry.serviceId]) uptimeHistory[entry.serviceId] = [];
      uptimeHistory[entry.serviceId].push({ date: entry.date, uptime: entry.uptimePercent });
    }
  } else if (uptime && typeof uptime === "object") {
    for (const [serviceId, days] of Object.entries(uptime)) {
      uptimeHistory[serviceId] = Array.isArray(days)
        ? days.map((d) => ({ date: d.date, uptime: d.uptimePercent }))
        : [];
    }
  }

  const serviceMap = new Map(services.map((s) => [s.id, s.name]));
  const enrichedIncidents = incidents.map((inc) => ({
    ...inc,
    serviceNames: (inc.affectedServiceIds || []).map((id) => serviceMap.get(id) || id),
  }));

  return { organization: org, services, incidents: enrichedIncidents, uptimeHistory };
}

export async function subscribeEmail(email) {
  return request("/subscribers", { method: "POST", body: JSON.stringify({ email }) });
}