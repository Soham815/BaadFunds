// Date handling for itinerary days. Pure functions, no dependencies — the backend and the
// frontend use identical copies of this file.

export function shiftDate(iso, days) {
	const d = new Date(`${iso}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** whole days from a to b (b - a) */
export function daysBetween(a, b) {
	return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);
}

export const SHIFT_MODES = ["upcoming", "previous", "unchanged"];
const clampMode = (m) => (SHIFT_MODES.includes(m) ? m : "unchanged");

/**
 * Adding a day. `days` = [{ id, date }] in order. Returns the new day's date and which
 * existing days' dates move.
 *  upcoming  -> the new day takes the slot at insertIndex; that day and everything after moves +1
 *  previous  -> days before it move back one; the new day takes the slot the last of them vacated
 *  unchanged -> nobody else moves (the new day may share a date with its neighbour; it's editable)
 */
export function planAddDay(days, insertIndex, mode, fallbackDate) {
	const n = days.length;
	if (n === 0) return { newDate: fallbackDate, changes: [] };
	const at = Math.max(0, Math.min(insertIndex, n));
	mode = clampMode(mode);
	if (mode === "previous") {
		if (at === 0) return { newDate: shiftDate(days[0].date, -1), changes: [] };
		return {
			newDate: days[at - 1].date,
			changes: days.slice(0, at).map((d) => ({ id: d.id, date: shiftDate(d.date, -1) })),
		};
	}
	if (mode === "upcoming") {
		if (at === n) return { newDate: shiftDate(days[n - 1].date, 1), changes: [] };
		return {
			newDate: days[at].date,
			changes: days.slice(at).map((d) => ({ id: d.id, date: shiftDate(d.date, 1) })),
		};
	}
	return { newDate: at === 0 ? shiftDate(days[0].date, -1) : shiftDate(days[at - 1].date, 1), changes: [] };
}

/**
 * Deleting the day at `index`. upcoming -> later days move back a day to close the gap;
 * previous -> earlier days move forward a day; unchanged -> nobody moves.
 */
export function planDeleteDay(days, index, mode) {
	mode = clampMode(mode);
	if (mode === "upcoming") return { changes: days.slice(index + 1).map((d) => ({ id: d.id, date: shiftDate(d.date, -1) })) };
	if (mode === "previous") return { changes: days.slice(0, index).map((d) => ({ id: d.id, date: shiftDate(d.date, 1) })) };
	return { changes: [] };
}
