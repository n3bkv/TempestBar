// Executed in Apple's JavaScriptCore. Only JSON.parse sees network data.
"use strict";
var stations = new Map();
var selected = "";
function resetWeather(sn) {
    selected = typeof sn === "string" ? sn : "";
    stations.clear();
}
function selectSensor(sn) { selected = sn; }
function valid(n, bottom, top) {
    return Number.isFinite(n) && n >= bottom && n <= top;
}
function measurement(value, low, high) {
    return valid(value, low, high) ? value : null;
}
function receive(text, ip, now) {
    let p;
    try { p = JSON.parse(text); } catch (_) { return false; }
    if (!p || typeof p.serial_number !== "string" ||
        !/^ST-[A-Z0-9]{4,20}$/i.test(p.serial_number)) return false;
    const sn = p.serial_number.toUpperCase();
    let report, rapid;
    if (p.type === "obs_st" && Array.isArray(p.obs)) {
        for (const row of p.obs) {
            if (!Array.isArray(row) || row.length < 8 ||
                !valid(row[0], 1, now + 120) || (report && report.time >= row[0])) continue;
            const temp = measurement(row[7], -100, 100);
            const gust = measurement(row[3], 0, 200);
            if (temp === null && gust === null) continue;
            report = {time: row[0], temp, gust, avg: measurement(row[2], 0, 200),
                      interval: measurement(row[17], 1, 60) || 1};
        }
        if (!report) return false;
    } else if (p.type === "rapid_wind" && Array.isArray(p.ob) &&
               valid(p.ob[0], 1, now + 120) && valid(p.ob[1], 0, 200)) {
        rapid = {time: p.ob[0], speed: p.ob[1]};
    } else if (p.type !== "device_status" || !valid(p.timestamp, 1, now + 120)) {
        return false;
    }
    // Bound the discovery list and keep the user's chosen device even when offline.
    if (!stations.has(sn) && stations.size >= 64) {
        let oldest;
        for (const s of stations.values()) {
            if (s.sn !== selected && (!oldest || s.seen < oldest.seen)) oldest = s;
        }
        if (oldest) stations.delete(oldest.sn);
    }
    const s = stations.get(sn) || {sn, hub:"", ip:""};
    if (report && (!s.report || report.time > s.report.time)) s.report = report;
    if (rapid && (!s.rapid || rapid.time > s.rapid.time)) s.rapid = rapid;
    s.seen = now;
    s.ip = ip;
    if (typeof p.hub_sn === "string" && /^HB-[A-Z0-9]{4,20}$/i.test(p.hub_sn))
        s.hub = p.hub_sn.toUpperCase();
    stations.set(sn, s);
    return true;
}
function elapsed(delta) {
    const sec = Math.max(0, Math.floor(delta));
    if (sec < 60) return sec + "s ago";
    if (sec < 3600) return Math.floor(sec/60) + " min ago";
    if (sec < 86400) return Math.floor(sec/3600) + " hr ago";
    return Math.floor(sec/86400) + " d ago";
}
function snapshot(now, opt, networkError = false) {
    const result = readings(now, opt);
    result.logo = opt.showLogo !== false;
    if (opt.showTemp === false && opt.showGust === false) {
        // Keep a small menu target even when all three components are off.
        result.title = result.logo ? "" : "…";
    } else if (networkError) {
        result.title = "UDP error";
    }
    return result;
}
function readings(now, opt) {
    const rows = [];
    const names = opt.names || {};
    for (const s of stations.values()) {
        if (s.sn !== selected && now - s.seen > 1800) continue;
        let label = [names[s.sn], s.sn, s.hub, s.ip].filter(Boolean).join("   ·   ");
        if (now - s.seen > 180) label += "   (" + elapsed(now - s.seen) + ")";
        rows.push({sn:s.sn, label});
    }
    rows.sort((a,b) => a.sn.localeCompare(b.sn));
    const result = {rows, title:"Tempest", info:[], heading:"TempestBar"};
    if (!selected) {
        result.title = rows.length ? "Choose station" : "Tempest";
        result.info.push(rows.length ? "Choose the sensor to display below." : "Listening for Tempest sensors…");
        return result;
    }
    const s = stations.get(selected);
    result.heading = names[selected] ? names[selected] + "   ·   " + selected : selected;
    const r = s && s.report;
    const units = opt.wind === "km/h" ? "km/h" : opt.wind === "m/s" ? "m/s" :
                  opt.wind === "kt" ? "kt" : "mph";
    const factor = {"km/h":3.6, "mph":3600/1609.344, "m/s":1, "kt":3600/1852}[units];
    const speed = v => v === null ? "–" : (v * factor).toFixed(opt.tenths ? 1 : 0);
    const tempUnit = opt.celsius ? "°C" : "°F";
    if (!r) {
        result.title = "Waiting…";
        result.info.push(s ? "Waiting for the first temperature and gust report." : "Waiting for the selected sensor.");
    } else if (now-r.time > Math.max(180, r.interval*150) || r.time-now > 120) {
        result.title = "Stale";
        result.info.push("No fresh report   ·   Last observation " + elapsed(now-r.time));
    } else {
        const t = r.temp === null ? "–" : (opt.celsius ? r.temp : r.temp*1.8+32).toFixed(opt.tenths ? 1 : 0);
        const g = speed(r.gust);
        const parts = [];
        if (opt.showTemp !== false) parts.push(t + (opt.compact ? "°" : tempUnit));
        if (opt.showGust !== false) parts.push(opt.compact ? "G" + g : "G " + g + " " + units);
        result.title = parts.join("  ");
        result.info.push("Temperature   " + (r.temp === null ? "unavailable" : t + tempUnit));
        result.info.push("Gust   " + (r.gust === null ? "unavailable" : g + " " + units) +
                         "   ·   " + r.interval + " min report");
        if (r.avg !== null) result.info.push("Average wind   " + speed(r.avg) + " " + units);
        result.info.push("Observed " + elapsed(now-r.time));
    }
    if (s && s.rapid && now - s.rapid.time <= 15)
        result.info.push("Latest wind sample   " + speed(s.rapid.speed) + " " + units);
    return result;
}
