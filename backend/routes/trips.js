import express from "express";
import { supabase } from "../supabaseClient.js";
import { buildTree, annotate, annotateTrip } from "../utils/tripCosts.js";
import { planAddDay, planDeleteDay, shiftDate, daysBetween, SHIFT_MODES } from "../utils/tripDays.js";

const router = express.Router();

const TEXT_FIELDS = ["title", "category", "cost_note", "note", "address", "travel_mode", "leg_key", "link_type", "link_title", "link_note", "link_mode"];
const NUM_FIELDS = ["planned_cost", "lat", "lng", "leg_distance_m", "leg_duration_s", "link_cost", "link_distance_m", "link_duration_s"];
// what may sit under what: day -> place -> sub-place / activity -> more of the same
const CHILD_KINDS = {
	day: ["place", "activity"],
	place: ["subplace", "activity"],
	subplace: ["subplace", "activity"],
	activity: ["activity"],
};

class HttpError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}
const h = (fn) => (req, res) => fn(req, res).catch((e) => res.status(e.status || 500).json({ error: e.message || "Something went wrong" }));
const must = (r) => {
	if (r.error) throw new Error(r.error.message);
	return r.data;
};
const one = (r, notFound) => {
	if (r.error || !r.data) throw new HttpError(404, notFound);
	return r.data;
};

function pickFields(body) {
	const out = {};
	for (const f of TEXT_FIELDS) {
		if (body[f] === undefined) continue;
		out[f] = body[f] === null || String(body[f]).trim() === "" ? null : String(body[f]).trim();
	}
	for (const f of NUM_FIELDS) {
		if (body[f] === undefined) continue;
		const v = body[f] === null || body[f] === "" ? null : Number(body[f]);
		if (v !== null && !Number.isFinite(v)) throw new HttpError(400, `${f} must be a number`);
		out[f] = v;
	}
	if (body.date !== undefined) out.date = body.date || null;
	if (out.link_type && !["stay", "travel"].includes(out.link_type)) throw new HttpError(400, "link_type must be stay or travel");
	return out;
}

async function siblings(tripId, parentId) {
	let q = supabase.from("trip_items").select("*").eq("trip_id", tripId);
	q = parentId ? q.eq("parent_id", parentId) : q.is("parent_id", null);
	return must(await q.order("position", { ascending: true })) || [];
}
async function setPositions(rows) {
	for (let i = 0; i < rows.length; i++) {
		if (rows[i].position !== i) must(await supabase.from("trip_items").update({ position: i }).eq("id", rows[i].id));
	}
}
// the trip's start date always follows its first day
async function syncStartDate(tripId) {
	const days = await siblings(tripId, null);
	if (days.length && days[0].date) must(await supabase.from("trips").update({ start_date: days[0].date }).eq("id", tripId));
}

function summarize(trip, rows) {
	const days = buildTree(rows).filter((n) => n.kind === "day");
	days.forEach(annotate);
	const dates = days.map((d) => d.date).filter(Boolean).sort();
	return {
		...trip,
		day_count: days.length,
		place_count: rows.filter((r) => r.kind === "place" || r.kind === "subplace").length,
		first_date: dates[0] || trip.start_date,
		last_date: dates[dates.length - 1] || trip.start_date,
		cost: annotateTrip(trip, days),
	};
}

// ---------- trips ----------

router.get("/", h(async (req, res) => {
	const trips = must(await supabase.from("trips").select("*").order("created_at", { ascending: false })) || [];
	const items = must(await supabase.from("trip_items").select("id,trip_id,parent_id,kind,position,date,planned_cost,cost_note,link_cost")) || [];
	const byTrip = {};
	for (const it of items) (byTrip[it.trip_id] ||= []).push(it);
	res.json(trips.map((t) => summarize(t, byTrip[t.id] || [])));
}));

router.post("/", h(async (req, res) => {
	const name = (req.body.name || "").trim();
	const start = req.body.start_date;
	if (!name) throw new HttpError(400, "Give the trip a name");
	if (!/^\d{4}-\d{2}-\d{2}$/.test(start || "")) throw new HttpError(400, "start_date must look like 2026-03-01");
	const count = Math.max(1, Math.min(60, parseInt(req.body.day_count, 10) || 1));
	const trip = must(await supabase.from("trips").insert([{ name, start_date: start }]).select().single());
	const days = Array.from({ length: count }, (_, i) => ({ trip_id: trip.id, kind: "day", position: i, date: shiftDate(start, i) }));
	must(await supabase.from("trip_items").insert(days));
	res.json(trip);
}));

// ---------- items (literal "items" segment, so these never clash with /:id) ----------

router.patch("/items/:itemId", h(async (req, res) => {
	const fields = pickFields(req.body);
	if (!Object.keys(fields).length) throw new HttpError(400, "Nothing to update");
	const row = one(await supabase.from("trip_items").update(fields).eq("id", req.params.itemId).select().single(), "Item not found");
	res.json(row);
}));

router.delete("/items/:itemId", h(async (req, res) => {
	const item = one(await supabase.from("trip_items").select("*").eq("id", req.params.itemId).single(), "Item not found");
	if (item.kind === "day") throw new HttpError(400, "Delete a day from the day's own menu so its dates can be adjusted");
	must(await supabase.from("trip_items").delete().eq("id", item.id)); // everything under it goes too
	await setPositions(await siblings(item.trip_id, item.parent_id));
	res.json({ success: true });
}));

router.post("/items/:itemId/move", h(async (req, res) => {
	const item = one(await supabase.from("trip_items").select("*").eq("id", req.params.itemId).single(), "Item not found");
	const list = await siblings(item.trip_id, item.parent_id);
	const i = list.findIndex((r) => r.id === item.id);
	const j = req.body.direction === "up" ? i - 1 : i + 1;
	if (j >= 0 && j < list.length) {
		[list[i], list[j]] = [list[j], list[i]];
		await setPositions(list);
	}
	res.json({ success: true });
}));

// ---------- one trip ----------

router.get("/:id", h(async (req, res) => {
	const trip = one(await supabase.from("trips").select("*").eq("id", req.params.id).single(), "Trip not found");
	const items = must(await supabase.from("trip_items").select("*").eq("trip_id", trip.id).order("position", { ascending: true })) || [];
	res.json({ trip, items });
}));

router.patch("/:id", h(async (req, res) => {
	const trip = one(await supabase.from("trips").select("*").eq("id", req.params.id).single(), "Trip not found");
	const updates = {};
	if (req.body.name !== undefined) {
		if (!String(req.body.name).trim()) throw new HttpError(400, "The trip needs a name");
		updates.name = String(req.body.name).trim();
	}
	if (req.body.status !== undefined) {
		if (!["planning", "active", "concluded"].includes(req.body.status)) throw new HttpError(400, "Unknown status");
		updates.status = req.body.status;
	}
	if (req.body.planned_cost !== undefined) updates.planned_cost = req.body.planned_cost === null || req.body.planned_cost === "" ? null : Number(req.body.planned_cost);
	if (req.body.cost_note !== undefined) updates.cost_note = String(req.body.cost_note || "").trim() || null;
	if (req.body.start_date !== undefined && req.body.start_date !== trip.start_date) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body.start_date)) throw new HttpError(400, "start_date must look like 2026-03-01");
		// moving the start date moves every day by the same amount
		const delta = daysBetween(trip.start_date, req.body.start_date);
		for (const d of await siblings(trip.id, null)) {
			if (d.date) must(await supabase.from("trip_items").update({ date: shiftDate(d.date, delta) }).eq("id", d.id));
		}
		updates.start_date = req.body.start_date;
	}
	if (!Object.keys(updates).length) throw new HttpError(400, "Nothing to update");
	res.json(must(await supabase.from("trips").update(updates).eq("id", trip.id).select().single()));
}));

router.delete("/:id", h(async (req, res) => {
	must(await supabase.from("trips").delete().eq("id", req.params.id));
	res.json({ success: true });
}));

router.post("/:id/items", h(async (req, res) => {
	const tripId = req.params.id;
	const { parent_id, kind, insert_after_id } = req.body;
	if (!parent_id) throw new HttpError(400, "parent_id is required");
	const parent = one(await supabase.from("trip_items").select("*").eq("id", parent_id).eq("trip_id", tripId).single(), "Parent not found");
	if (!(CHILD_KINDS[parent.kind] || []).includes(kind)) throw new HttpError(400, `A ${kind} can't go inside a ${parent.kind}`);
	const fields = pickFields(req.body);
	if (!fields.title) throw new HttpError(400, "Give it a title");

	const sibs = await siblings(tripId, parent.id);
	let at = sibs.length;
	if (insert_after_id) {
		const i = sibs.findIndex((s) => s.id === insert_after_id);
		if (i >= 0) at = i + 1;
	}
	for (let i = at; i < sibs.length; i++) must(await supabase.from("trip_items").update({ position: i + 1 }).eq("id", sibs[i].id));
	const row = must(await supabase.from("trip_items").insert([{ ...fields, trip_id: tripId, parent_id: parent.id, kind, position: at }]).select().single());
	res.json(row);
}));

// ---------- days (dates shift, so they get their own routes) ----------

router.post("/:id/days", h(async (req, res) => {
	const tripId = req.params.id;
	const trip = one(await supabase.from("trips").select("*").eq("id", tripId).single(), "Trip not found");
	const days = await siblings(tripId, null);
	const at = Math.max(0, Math.min(Number.isInteger(req.body.insert_index) ? req.body.insert_index : days.length, days.length));
	const mode = SHIFT_MODES.includes(req.body.mode) ? req.body.mode : "unchanged";

	const plan = planAddDay(days.map((d) => ({ id: d.id, date: d.date })), at, mode, trip.start_date);
	for (const c of plan.changes) must(await supabase.from("trip_items").update({ date: c.date }).eq("id", c.id));
	for (let i = at; i < days.length; i++) must(await supabase.from("trip_items").update({ position: i + 1 }).eq("id", days[i].id));
	const title = req.body.title ? String(req.body.title).trim() || null : null;
	const day = must(await supabase.from("trip_items").insert([{ trip_id: tripId, kind: "day", position: at, date: plan.newDate, title }]).select().single());
	await syncStartDate(tripId);
	res.json(day);
}));

router.delete("/:id/days/:dayId", h(async (req, res) => {
	const tripId = req.params.id;
	const days = await siblings(tripId, null);
	const index = days.findIndex((d) => d.id === req.params.dayId);
	if (index < 0) throw new HttpError(404, "Day not found");
	const mode = SHIFT_MODES.includes(req.query.mode) ? req.query.mode : "unchanged";

	const plan = planDeleteDay(days.map((d) => ({ id: d.id, date: d.date })), index, mode);
	must(await supabase.from("trip_items").delete().eq("id", days[index].id)); // and everything planned in it
	for (const c of plan.changes) must(await supabase.from("trip_items").update({ date: c.date }).eq("id", c.id));
	await setPositions(await siblings(tripId, null));
	await syncStartDate(tripId);
	res.json({ success: true });
}));

export default router;
