import express from "express";
import { supabase } from "../supabaseClient.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { syncAllActiveInvestments, addDays, toISODate } from "../utils/duePayments.js";
import { round2 } from "../utils/calculations.js";

const router = express.Router();

// 23514 = check-constraint violation, i.e. the database doesn't yet allow the
// new 'cancelled' status. Say so plainly instead of a raw SQL error.
function dbError(res, error) {
	if (error.code === "23514") {
		return res.status(500).json({
			error: "The database needs the latest migration (it adds the 'cancelled' status). Run migration_penalty_cleanup.sql in Supabase, then try again.",
		});
	}
	return res.status(500).json({ error: error.message });
}

// NOTE: literal routes (/pending, /penalties/unpaid, /due-reminders) MUST be
// registered before the dynamic "/:id" route below, or Express will match
// them as an :id param instead. Keep any new literal GET routes up here.

// Admin: list everything awaiting approval
router.get("/pending", adminAuth, async (req, res) => {
	const { data, error } = await supabase
		.from("payments")
		.select("*, investments(plan_name_snapshot, interval_type)")
		.in("status", ["attempted", "pending"])
		.order("due_date", { ascending: true });
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: recently approved payments (newest first), so a mistaken approval can be reverted.
// Withdrawal deductions are stored as negative amounts and aren't listed here.
router.get("/approved", adminAuth, async (req, res) => {
	const { data, error } = await supabase
		.from("payments")
		.select("*, investments(plan_name_snapshot, interval_type)")
		.eq("status", "approved")
		.gt("amount", 0)
		.order("approved_at", { ascending: false })
		.limit(60);
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: list all unpaid penalties across investments
router.get("/penalties/unpaid", adminAuth, async (req, res) => {
	const { data, error } = await supabase
		.from("payments")
		.select("*, investments(plan_name_snapshot)")
		.eq("is_penalty", true)
		.eq("penalty_paid", false)
		.order("due_date", { ascending: true });
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: due-date reminders — anything not yet approved, due within the
// window from 5 days before to 5 days after its due date. Once a payment
// is approved it drops out of this list automatically (query filters that
// out), which is exactly how the "popups stop once marked paid" rule works.
router.get("/due-reminders", adminAuth, async (req, res) => {
	// make sure every active investment's due payment rows actually exist —
	// otherwise a due date could be "coming" without a row to find yet
	await syncAllActiveInvestments();

	const today = new Date();
	const windowStart = toISODate(addDays(today, -5));
	const windowEnd = toISODate(addDays(today, 5));

	const { data, error } = await supabase
		.from("payments")
		.select("*, investments(plan_name_snapshot, interval_type)")
		.in("status", ["pending", "attempted"])
		.gte("due_date", windowStart)
		.lte("due_date", windowEnd)
		.order("due_date", { ascending: true });
	if (error) return res.status(500).json({ error: error.message });

	const todayIso = toISODate(today);
	const withMeta = (data || []).map((p) => ({
		...p,
		days_until_due: Math.round(
			(new Date(p.due_date) - new Date(todayIso)) / (1000 * 60 * 60 * 24)
		),
		is_overdue: p.due_date < todayIso,
	}));

	res.json(withMeta);
});

// Get a single payment (with its investment's plan name) - used by the Payment page
router.get("/:id", async (req, res) => {
	const { id } = req.params;
	const { data, error } = await supabase
		.from("payments")
		.select("*, investments(plan_name_snapshot, interval_type)")
		.eq("id", id)
		.single();
	if (error) return res.status(404).json({ error: "Payment not found" });
	res.json(data);
});

// Baad marks that she has attempted a payment (chose UPI or Cash)
router.patch("/:id/attempt", async (req, res) => {
	const { id } = req.params;
	const { method } = req.body;
	if (!["upi", "cash"].includes(method)) {
		return res.status(400).json({ error: "method must be upi or cash" });
	}
	const { data: existing } = await supabase.from("payments").select("status").eq("id", id).single();
	if (!existing) return res.status(404).json({ error: "Payment not found" });
	if (existing.status === "approved" || existing.status === "cancelled") {
		return res.status(400).json({ error: "This payment is already settled or was removed." });
	}
	const { data, error } = await supabase
		.from("payments")
		.update({ method, status: "attempted", attempted_at: new Date().toISOString() })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: approve a payment (money confirmed received).
// Safe to click twice: an already-approved payment is returned untouched, so
// the fund and the expense tracker can never be credited twice for one payment.
router.patch("/:id/approve", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data: before } = await supabase.from("payments").select("*").eq("id", id).single();
	if (!before) return res.status(404).json({ error: "Payment not found" });
	if (before.status === "approved") return res.json(before);
	if (before.status === "cancelled") {
		return res.status(400).json({ error: "This payment request was deleted and can't be approved." });
	}

	const { data: payment, error } = await supabase
		.from("payments")
		.update({ status: "approved", approved_at: new Date().toISOString() })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });

	// Bump the investment's running totals
	const { data: inv } = await supabase.from("investments").select("*").eq("id", payment.investment_id).single();
	if (inv) {
		await supabase
			.from("investments")
			.update({
				total_invested: round2(Number(inv.total_invested) + Number(payment.amount)),
				last_payment_date: payment.due_date,
			})
			.eq("id", inv.id);

		// Also log it in Baad's personal expense tracker, category "Investments"
		const { data: existingExpense } = await supabase
			.from("expenses")
			.select("id")
			.eq("source_ref_id", payment.id)
			.eq("source", "investment")
			.maybeSingle();
		if (!existingExpense) {
			await supabase.from("expenses").insert([
				{
					amount: payment.amount,
					category: "Investments",
					note: inv.plan_name_snapshot || "Investment payment",
					expense_date: payment.due_date,
					source: "investment",
					source_ref_id: payment.id,
				},
			]);
		}
	}

	res.json(payment);
});

// Admin: undo an approval (e.g. approved by mistake). Puts the payment back to
// "pending", takes the amount back out of the fund, and removes the expense
// that approval logged in her tracker.
router.patch("/:id/revert", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data: payment } = await supabase.from("payments").select("*").eq("id", id).single();
	if (!payment) return res.status(404).json({ error: "Payment not found" });
	if (payment.status !== "approved") {
		return res.status(400).json({ error: "Only an approved payment can be reverted." });
	}
	if (payment.is_withdrawal || Number(payment.amount) <= 0) {
		return res.status(400).json({ error: "Withdrawal deductions can't be reverted from here." });
	}

	const { data: reverted, error } = await supabase
		.from("payments")
		.update({ status: "pending", method: null, attempted_at: null, approved_at: null, paid_via_loan_id: null })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });

	// take the money back out of the fund
	const { data: inv } = await supabase.from("investments").select("*").eq("id", payment.investment_id).single();
	if (inv) {
		const { data: lastApproved } = await supabase
			.from("payments")
			.select("due_date")
			.eq("investment_id", inv.id)
			.eq("status", "approved")
			.gt("amount", 0)
			.order("due_date", { ascending: false })
			.limit(1);
		await supabase
			.from("investments")
			.update({
				total_invested: Math.max(0, round2(Number(inv.total_invested) - Number(payment.amount))),
				last_payment_date: lastApproved?.[0]?.due_date ?? null,
			})
			.eq("id", inv.id);
	}

	// ...and out of her expense tracker
	await supabase.from("expenses").delete().eq("source", "investment").eq("source_ref_id", id);

	res.json(reverted);
});

// Admin: delete a payment request. It's kept as 'cancelled' rather than erased, so the
// auto-generator can't just recreate it, and any penalty on it goes with it.
// An approved payment has to be reverted first, because money has moved.
router.delete("/:id", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data: payment } = await supabase.from("payments").select("status").eq("id", id).single();
	if (!payment) return res.status(404).json({ error: "Payment not found" });
	if (payment.status === "approved") {
		return res.status(400).json({ error: "This one is approved — revert the approval first, then delete it." });
	}

	const { error } = await supabase
		.from("payments")
		.update({ status: "cancelled", method: null, attempted_at: null, is_penalty: false, penalty_units: 0 })
		.eq("id", id);
	if (error) return dbError(res, error);
	res.json({ success: true });
});

// Admin: delete every overdue payment request that was never even attempted — the
// quick way to clear a pile-up. Today's request (not overdue yet) is left alone.
router.post("/cancel-overdue-unpaid", adminAuth, async (req, res) => {
	const today = toISODate(new Date());
	const { data, error } = await supabase
		.from("payments")
		.update({ status: "cancelled", is_penalty: false, penalty_units: 0 })
		.eq("status", "pending")
		.lt("due_date", today)
		.select("id");
	if (error) return dbError(res, error);
	res.json({ deleted: (data || []).length });
});

// Admin: delete (waive) one penalty. The payment row stays; the penalty on it is
// marked settled with nothing owed, so the generator won't flag it again.
router.patch("/:id/waive-penalty", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data, error } = await supabase
		.from("payments")
		.update({ penalty_units: 0, penalty_paid: true })
		.eq("id", id)
		.eq("is_penalty", true)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: delete (waive) every outstanding penalty at once
router.post("/waive-all-penalties", adminAuth, async (req, res) => {
	const { data, error } = await supabase
		.from("payments")
		.update({ penalty_units: 0, penalty_paid: true })
		.eq("is_penalty", true)
		.eq("penalty_paid", false)
		.select("id");
	if (error) return res.status(500).json({ error: error.message });
	res.json({ deleted: (data || []).length });
});

// Admin: reject a payment attempt (money not actually received)
router.patch("/:id/reject", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data, error } = await supabase
		.from("payments")
		.update({ status: "pending", method: null, attempted_at: null })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

export default router;
