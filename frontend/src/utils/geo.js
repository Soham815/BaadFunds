// Maps, search and routing from free services (OpenStreetMap family). Be gentle with them:
// the place search runs only when asked (never per keystroke), is limited to about one request a
// second, and results are remembered. Routes are saved once per leg by the planner.

export const MODES = [
	{ value: "drive", label: "Drive", icon: "🚗" },
	{ value: "walk", label: "Walk", icon: "🚶" },
	{ value: "bike", label: "Bike", icon: "🚴" },
	{ value: "bus", label: "Bus", icon: "🚌" },
	{ value: "train", label: "Train", icon: "🚆" },
	{ value: "flight", label: "Flight", icon: "✈️" },
	{ value: "other", label: "Other", icon: "🧭" },
];
const SPEED_KMH = { drive: 45, walk: 5, bike: 15, bus: 35, train: 60, flight: 700, other: 30 };

export function haversineMeters(a, b) {
	const R = 6371000;
	const rad = (d) => (d * Math.PI) / 180;
	const dLat = rad(b.lat - a.lat);
	const dLng = rad(b.lng - a.lng);
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.asin(Math.sqrt(h));
}

/** a rough straight-line based guess, used when a real route isn't available (flights always use this) */
export function estimateLeg(mode, from, to) {
	const straight = haversineMeters(from, to);
	const distance_m = mode === "flight" ? straight : straight * 1.25; // roads wind
	const kmh = SPEED_KMH[mode] || SPEED_KMH.other;
	return { distance_m, duration_s: (distance_m / 1000 / kmh) * 3600 };
}

const r4 = (n) => Number(n).toFixed(4);
/** identifies which from/to/mode a saved leg was computed for, so it's only recomputed when that changes */
export const legKey = (from, to, mode) => `${r4(from.lat)},${r4(from.lng)}>${r4(to.lat)},${r4(to.lng)}|${mode}`;

export function formatDistance(m) {
	if (m === null || m === undefined || m === "") return "";
	m = Number(m);
	if (m < 1000) return `${Math.round(m)} m`;
	const km = m / 1000;
	return km < 100 ? `${km.toFixed(1)} km` : `${Math.round(km).toLocaleString("en-IN")} km`;
}

export function formatDuration(seconds) {
	const s = Math.max(0, Math.round(Number(seconds)));
	if (s < 90) return "~1 min";
	const mins = Math.round(s / 60);
	if (mins < 60) return `~${mins} min`;
	const hours = Math.floor(mins / 60);
	const m = mins % 60;
	if (hours < 24) return m ? `~${hours} h ${m} min` : `~${hours} h`;
	const d = Math.floor(hours / 24);
	const h = hours % 24;
	return h ? `~${d} d ${h} h` : `~${d} d`;
}

// ---------- network (free public services) ----------

async function timedFetch(url, ms = 10000) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), ms);
	try {
		return await fetch(url, { signal: controller.signal });
	} catch (e) {
		throw new Error(e.name === "AbortError" ? "That took too long — check your connection." : "Couldn't reach the map service — check your connection.");
	} finally {
		clearTimeout(timer);
	}
}

let nextAllowed = 0;
async function throttle(gap = 1100) {
	const wait = nextAllowed - Date.now();
	nextAllowed = Math.max(nextAllowed, Date.now()) + gap;
	if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

const searchCache = new Map();
export async function searchPlaces(query) {
	const key = query.trim().toLowerCase();
	if (searchCache.has(key)) return searchCache.get(key);
	await throttle();
	const res = await timedFetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(query)}`);
	if (!res.ok) throw new Error("The free place search is busy — try again in a moment.");
	const data = await res.json();
	const out = data.map((d) => ({
		name: d.name || String(d.display_name || "").split(",")[0],
		address: d.display_name || "",
		lat: Number(d.lat),
		lng: Number(d.lon),
	}));
	searchCache.set(key, out);
	return out;
}

export async function reverseGeocode(lat, lng) {
	await throttle();
	const res = await timedFetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
	if (!res.ok) throw new Error("reverse lookup failed");
	const d = await res.json();
	return { name: d.name || String(d.display_name || "").split(",")[0], address: d.display_name || "" };
}

export function getCurrentPosition() {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) return reject(new Error("This browser can't share your location."));
		navigator.geolocation.getCurrentPosition(
			(p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
			() => reject(new Error("Couldn't get your location — allow location access and try again.")),
			{ enableHighAccuracy: true, timeout: 12000 }
		);
	});
}

/** real driving distance/time from the free OSRM demo server */
export async function routeDriving(from, to) {
	const res = await timedFetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`);
	if (!res.ok) throw new Error("routing unavailable");
	const data = await res.json();
	const route = data.routes && data.routes[0];
	if (!route) throw new Error("no route found");
	return { distance_m: route.distance, duration_s: route.duration };
}
