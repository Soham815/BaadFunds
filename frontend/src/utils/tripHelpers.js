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
					mode: n.travel_mode || "drive", leg_key: n.leg_key || null,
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
