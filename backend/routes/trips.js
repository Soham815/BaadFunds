import express from "express";
import { supabase } from "../supabaseClient.js";
import { buildTree, annotate, annotateTrip } from "../utils/tripCosts.js";
import { planAddDay, planDeleteDay, shiftDate, daysBetween, SHIFT_MODES } from "../utils/tripDays.js";

const router = express.Router();

const TEXT_FIELDS = ["title", "category", "cost_note", "note", "address", "travel_mode", "leg_key", "link_type", "link_title", "link_note", "link_mode"];
const NUM_FIELDS = ["planned_cost", "lat", "lng", "leg_distance_m", "leg_duration_s", "link_cost", "link_distance_m", "link_duration_s", "actual_cost", "link_actual_cost"];
// what may sit under what: day -> place -> sub-place / activity -> more of the same
const CHILD_KINDS = {
	day: ["place", "activity"],
	place: ["subplace", "activity"],
	subplace: ["subplace", "activity"],
	activity: ["activity"],
};

const STATUSES = ["pending", "done", "missed", "extra"];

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
	if (body.status !== undefined) {
		if (!STATUSES.includes(body.status)) throw new HttpError(400, "Unknown status");
		out.status = body.status;
	}
	if (body.occurred_at !== undefined) {
		if (body.occurred_at === null || body.occurred_at === "") out.occurred_at = null;
		else {
			const d = new Date(body.occurred_at);
			if (Number.isNaN(d.getTime())) throw new HttpError(400, "That date and time isn't valid");
			out.occurred_at = d.toISOString();
		}
	}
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
	if (fields.status !== undefined) {
		const before = one(await supabase.from("trip_items").select("status, occurred_at").eq("id", req.params.itemId).single(), "Item not found");
		if (fields.status === "pending") {
			if (fields.occurred_at === undefined) fields.occurred_at = null; // un-ticking clears the time
		} else if (before.status !== fields.status) {
			fields.logged_at = new Date().toISOString(); // when it was LOGGED; occurred_at is when it HAPPENED (editable)
			if (fields.occurred_at === undefined && !before.occurred_at) fields.occurred_at = fields.logged_at;
		}
	}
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
	const people = await tripPeople(trip.id);
	const payments = must(await supabase.from("trip_item_payments").select("*").eq("trip_id", trip.id)) || [];
	const excluded = must(await supabase.from("trip_item_excluded").select("*").eq("trip_id", trip.id)) || [];
	const transfers = must(await supabase.from("trip_transfers").select("*").eq("trip_id", trip.id).order("occurred_at", { ascending: true })) || [];
	res.json({ trip, items, people, payments, excluded, transfers });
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
	if (req.body.kitty_holder_id !== undefined) {
		const holder = req.body.kitty_holder_id || null;
		if (holder && !(await tripPeople(trip.id)).some((p) => p.id === holder)) throw new HttpError(400, "That person isn't on this trip");
		updates.kitty_holder_id = holder;
	}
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

// ---------- people ----------

const cleanName = (v) => String(v || "").trim().slice(0, 40);
async function tripPeople(tripId) {
	return must(await supabase.from("trip_people").select("*").eq("trip_id", tripId).order("position", { ascending: true })) || [];
}
const nameTaken = (people, name, exceptId) => people.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());

// Start the trip (and add the people on it). Safe to call again: it only adds whoever's new.
router.post("/:id/start", h(async (req, res) => {
	const trip = one(await supabase.from("trips").select("*").eq("id", req.params.id).single(), "Trip not found");
	if (trip.status === "concluded") throw new HttpError(400, "This trip is finished — resume it first");
	const people = await tripPeople(trip.id);
	let position = people.length;
	for (const raw of (Array.isArray(req.body.people) ? req.body.people : []).slice(0, 30)) {
		const name = cleanName(raw);
		if (!name || nameTaken(people, name)) continue;
		people.push(must(await supabase.from("trip_people").insert([{ trip_id: trip.id, name, position: position++ }]).select().single()));
	}
	if (trip.status === "active") return res.json(trip);
	res.json(must(await supabase.from("trips").update({ status: "active", started_at: new Date().toISOString() }).eq("id", trip.id).select().single()));
}));

router.post("/:id/people", h(async (req, res) => {
	const trip = one(await supabase.from("trips").select("id").eq("id", req.params.id).single(), "Trip not found");
	const name = cleanName(req.body.name);
	if (!name) throw new HttpError(400, "Enter a name");
	const people = await tripPeople(trip.id);
	if (nameTaken(people, name)) throw new HttpError(400, `${name} is already on this trip`);
	res.json(must(await supabase.from("trip_people").insert([{ trip_id: trip.id, name, position: people.length }]).select().single()));
}));

router.patch("/people/:personId", h(async (req, res) => {
	const person = one(await supabase.from("trip_people").select("*").eq("id", req.params.personId).single(), "Person not found");
	const name = cleanName(req.body.name);
	if (!name) throw new HttpError(400, "Enter a name");
	if (nameTaken(await tripPeople(person.trip_id), name, person.id)) throw new HttpError(400, `${name} is already on this trip`);
	res.json(must(await supabase.from("trip_people").update({ name }).eq("id", person.id).select().single()));
}));

router.delete("/people/:personId", h(async (req, res) => {
	const person = one(await supabase.from("trip_people").select("*").eq("id", req.params.personId).single(), "Person not found");
	const trip = one(await supabase.from("trips").select("kitty_holder_id").eq("id", person.trip_id).single(), "Trip not found");
	const uses = [
		must(await supabase.from("trip_item_payments").select("id").eq("person_id", person.id)),
		must(await supabase.from("trip_transfers").select("id").eq("from_person_id", person.id)),
		must(await supabase.from("trip_transfers").select("id").eq("to_person_id", person.id)),
	];
	if (uses.some((rows) => (rows || []).length) || trip.kitty_holder_id === person.id) {
		throw new HttpError(409, `${person.name} has money entries on this trip (or holds the kitty), so they can't be removed. Delete those entries first.`);
	}
	must(await supabase.from("trip_people").delete().eq("id", person.id));
	const rest = await tripPeople(person.trip_id);
	for (let i = 0; i < rest.length; i++) if (rest[i].position !== i) must(await supabase.from("trip_people").update({ position: i }).eq("id", rest[i].id));
	res.json({ success: true });
}));

// ---------- who paid what, and who was in ----------

// Replaces everything recorded for one cost: the payments (who paid how much, or the kitty) and who was left out.
router.put("/items/:itemId/payments", h(async (req, res) => {
	const item = one(await supabase.from("trip_items").select("*").eq("id", req.params.itemId).single(), "Item not found");
	const scope = req.body.scope === "link" ? "link" : "item";
	if ((item.kind === "day") !== (scope === "link")) throw new HttpError(400, item.kind === "day" ? "A day's money is its stay/travel" : "Only a day has a stay/travel cost");
	const ids = new Set((await tripPeople(item.trip_id)).map((p) => p.id));

	const payments = [];
	for (const p of Array.isArray(req.body.payments) ? req.body.payments : []) {
		const amount = Number(p.amount);
		if (!Number.isFinite(amount) || amount < 0) throw new HttpError(400, "Amounts can't be negative");
		if (amount === 0) continue;
		if (p.from_kitty) payments.push({ person_id: null, from_kitty: true, amount });
		else if (ids.has(p.person_id)) payments.push({ person_id: p.person_id, from_kitty: false, amount });
		else throw new HttpError(400, "That person isn't on this trip");
	}
	const excluded = [...new Set(Array.isArray(req.body.excluded) ? req.body.excluded : [])];
	if (excluded.some((id) => !ids.has(id))) throw new HttpError(400, "That person isn't on this trip");

	must(await supabase.from("trip_item_payments").delete().eq("item_id", item.id).eq("scope", scope));
	must(await supabase.from("trip_item_excluded").delete().eq("item_id", item.id).eq("scope", scope));
	const base = { trip_id: item.trip_id, item_id: item.id, scope };
	const savedPayments = payments.length ? must(await supabase.from("trip_item_payments").insert(payments.map((p) => ({ ...base, ...p }))).select()) : [];
	const savedExcluded = excluded.length ? must(await supabase.from("trip_item_excluded").insert(excluded.map((person_id) => ({ ...base, person_id }))).select()) : [];
	res.json({ payments: savedPayments, excluded: savedExcluded });
}));

// ---------- the kitty and settling up ----------

const TRANSFER_KINDS = ["kitty", "kitty_refund", "settlement"];
function parseWhen(v) {
	if (v === undefined || v === null || v === "") return new Date().toISOString();
	const d = new Date(v);
	if (Number.isNaN(d.getTime())) throw new HttpError(400, "That date and time isn't valid");
	return d.toISOString();
}

router.post("/:id/transfers", h(async (req, res) => {
	const trip = one(await supabase.from("trips").select("*").eq("id", req.params.id).single(), "Trip not found");
	const ids = new Set((await tripPeople(trip.id)).map((p) => p.id));
	const kind = req.body.kind;
	if (!TRANSFER_KINDS.includes(kind)) throw new HttpError(400, "Unknown kind of money movement");
	const amount = Number(req.body.amount);
	if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "Enter an amount above zero");
	let from = req.body.from_person_id || null;
	let to = req.body.to_person_id || null;
	if (kind !== "settlement" && !trip.kitty_holder_id) throw new HttpError(400, "Choose who is holding the kitty first");
	if (kind === "kitty") { to = trip.kitty_holder_id; if (!from) throw new HttpError(400, "Who put the money in?"); }
	if (kind === "kitty_refund") { from = trip.kitty_holder_id; if (!to) throw new HttpError(400, "Who is getting money back?"); }
	if (kind === "settlement" && (!from || !to)) throw new HttpError(400, "Say who paid whom");
	for (const id of [from, to]) if (id && !ids.has(id)) throw new HttpError(400, "That person isn't on this trip");
	if (kind !== "kitty" && from === to) throw new HttpError(400, "That's the same person on both sides");
	const note = req.body.note ? String(req.body.note).trim().slice(0, 200) || null : null;
	res.json(must(await supabase.from("trip_transfers").insert([{ trip_id: trip.id, kind, from_person_id: from, to_person_id: to, amount, note, occurred_at: parseWhen(req.body.occurred_at) }]).select().single()));
}));

router.patch("/transfers/:transferId", h(async (req, res) => {
	const updates = {};
	if (req.body.amount !== undefined) {
		const amount = Number(req.body.amount);
		if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "Enter an amount above zero");
		updates.amount = amount;
	}
	if (req.body.note !== undefined) updates.note = String(req.body.note || "").trim().slice(0, 200) || null;
	if (req.body.occurred_at !== undefined) updates.occurred_at = parseWhen(req.body.occurred_at);
	if (!Object.keys(updates).length) throw new HttpError(400, "Nothing to update");
	res.json(one(await supabase.from("trip_transfers").update(updates).eq("id", req.params.transferId).select().single(), "Entry not found"));
}));

router.delete("/transfers/:transferId", h(async (req, res) => {
	must(await supabase.from("trip_transfers").delete().eq("id", req.params.transferId));
	res.json({ success: true });
}));

export default router;
