import { supabase } from "../supabaseClient.js";
import { isPastMidnight } from "./calculations.js";

export function addMonths(date, months) {
	const d = new Date(date);
	d.setMonth(d.getMonth() + months);
	return d;
}
export function addDays(date, days) {
	const d = new Date(date);
	d.setDate(d.getDate() + days);
	return d;
}
export function toISODate(d) {
	return d.toISOString().slice(0, 10);
}

// One sync at a time per investment. Without this, two overlapping requests
// (a page loaded twice, a cold-starting server replaying queued requests, the
// admin popup and her dashboard at once) each see "no rows yet" and both insert
// the whole set of due dates, which is how duplicates pile up.
const syncLocks = new Map();

export function syncDuePayments(investment) {
	const previous = syncLocks.get(investment.id) || Promise.resolve();
	const run = previous.then(() => runSync(investment)); // runSync never rejects
	syncLocks.set(investment.id, run);
	run.then(() => {
		if (syncLocks.get(investment.id) === run) syncLocks.delete(investment.id);
	});
	return run;
}

/**
 * Makes sure every due interval between the investment's start and today
 * has a payment row (creates missing ones as 'pending'), and flags any
 * pending/attempted payment whose due date has passed midnight as a penalty.
 *
 * Fails SAFE: if reading the existing rows fails for any reason, it stops
 * instead of assuming nothing exists and inserting everything again.
 */
async function runSync(stale) {
	try {
		// re-read inside the lock so a plan cancelled a moment ago isn't synced
		const { data: investment, error: invErr } = await supabase
			.from("investments")
			.select("*")
			.eq("id", stale.id)
			.single();
		if (invErr || !investment) return;
		if (investment.interval_type === "lumpsum" || investment.status !== "active") return;

		const { data: existing, error: existingErr } = await supabase
			.from("payments")
			.select("due_date, amount")
			.eq("investment_id", investment.id);
		if (existingErr) {
			console.error("syncDuePayments: couldn't read existing payments, skipping:", existingErr.message);
			return;
		}
		// every row counts as "this due date is covered" (pending, approved, even
		// cancelled ones, so deleting a request sticks) except withdrawal
		// deductions, which are stored as negative amounts
		const existingDates = new Set(
			existing.filter((p) => Number(p.amount) > 0).map((p) => p.due_date)
		);

		const today = new Date();
		let cursor = new Date(investment.start_date);
		const toInsert = [];

		while (cursor <= today) {
			const iso = toISODate(cursor);
			if (!existingDates.has(iso)) {
				toInsert.push({
					investment_id: investment.id,
					due_date: iso,
					amount: investment.contribution_amount,
					status: "pending",
				});
			}
			cursor = investment.interval_type === "daily" ? addDays(cursor, 1) : addMonths(cursor, 1);
		}

		if (toInsert.length) {
			const { error: insertErr } = await supabase.from("payments").insert(toInsert);
			if (insertErr) {
				console.error("syncDuePayments: insert failed:", insertErr.message);
				return;
			}
		}

		// Flag penalties for anything overdue and still unpaid — in ONE update,
		// not one query per row
		const { data: open } = await supabase
			.from("payments")
			.select("id, due_date, is_penalty")
			.eq("investment_id", investment.id)
			.in("status", ["pending", "attempted"]);

		const toFlag = (open || []).filter((p) => !p.is_penalty && isPastMidnight(p.due_date)).map((p) => p.id);
		if (toFlag.length) {
			await supabase
				.from("payments")
				.update({ is_penalty: true, penalty_units: 2, penalty_item: "burgers" })
				.in("id", toFlag);
		}
	} catch (err) {
		console.error("syncDuePayments failed:", err);
	}
}

/** Runs syncDuePayments across every active investment (used by admin reminders) */
export async function syncAllActiveInvestments() {
	const { data: investments } = await supabase.from("investments").select("*").eq("status", "active");
	for (const inv of investments || []) {
		await syncDuePayments(inv);
	}
}
