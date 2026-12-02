export const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
export const todayIso = () => new Date().toISOString().slice(0, 10);

export function fmtDate(iso, withWeekday = false) {
	if (!iso) return "no date";
	return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", weekday: withWeekday ? "short" : undefined, timeZone: "UTC" });
}
export function fmtRange(a, b) {
	return a === b ? fmtDate(a) : `${fmtDate(a)} → ${fmtDate(b)}`;
}

/** every located item in itinerary order (days, then depth-first), numbered by day, for the map and routes */
export function collectStops(dayNodes) {
	const out = [];
	const walk = (list, dayNo) => {
		for (const n of list) {
			if (n.lat !== null && n.lat !== undefined && n.lng !== null && n.lng !== undefined) {
				out.push({
					id: n.id, title: n.title, kind: n.kind, day: dayNo,
					lat: Number(n.lat), lng: Number(n.lng),
					mode: n.travel_mode || "drive", leg_key: n.leg_key || null, status: n.status || "pending",
					leg_distance_m: n.leg_distance_m, leg_duration_s: n.leg_duration_s,
				});
			}
			walk(n.children, dayNo);
		}
	};
	dayNodes.forEach((d, i) => walk(d.children, i + 1));
	return out;
}

export function descendantCount(node) {
	return node.children.reduce((n, c) => n + 1 + descendantCount(c), 0);
}

/**
 * Total distance and time for the whole trip: every saved leg between stops, plus the travel you
 * entered between days (stays have no distance). `covered` is how much of the legs is already done —
 * a leg counts once the stop it leads to is ticked off.
 */
export function distanceTotals(stops, dayNodes) {
	let legM = 0, legS = 0, coveredM = 0;
	stops.forEach((s, i) => {
		if (i === 0 || s.leg_distance_m === null || s.leg_distance_m === undefined) return;
		const m = Number(s.leg_distance_m);
		legM += m;
		legS += Number(s.leg_duration_s || 0);
		if (s.status === "done") coveredM += m;
	});
	let linkM = 0, linkS = 0;
	for (const d of dayNodes) {
		if (d.link_type !== "travel") continue;
		linkM += Number(d.link_distance_m || 0);
		linkS += Number(d.link_duration_s || 0);
	}
	return { legM, legS, linkM, linkS, totalM: legM + linkM, totalS: legS + linkS, coveredM };
}

const pad2 = (n) => String(n).padStart(2, "0");
/** ISO time -> the value a <input type="datetime-local"> wants (in the viewer's own time zone) */
export function toLocalInput(iso) {
	if (!iso) return "";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function fromLocalInput(v) {
	if (!v) return null;
	const d = new Date(v);
	return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
export function fmtDateTime(iso) {
	if (!iso) return "";
	return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}

/** today's date as YYYY-MM-DD in the viewer's own time zone */
export function localToday() {
	const d = new Date();
	return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** how many items are done / skipped / still to do / off-plan, across the whole trip */
export function statusCounts(dayNodes) {
	const c = { done: 0, missed: 0, pending: 0, extra: 0 };
	const walk = (list) => { for (const n of list) { c[n.status || "pending"] = (c[n.status || "pending"] || 0) + 1; walk(n.children); } };
	dayNodes.forEach((d) => walk(d.children));
	return c;
}
/** progress through one day's planned items (off-plan extras don't count towards the plan) */
export function dayProgress(day) {
	let total = 0, done = 0;
	const walk = (list) => { for (const n of list) { if (n.status !== "extra") { total++; if (n.status === "done") done++; } walk(n.children); } };
	walk(day.children);
	return { total, done };
}
