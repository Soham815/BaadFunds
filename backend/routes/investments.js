import express from "express";
import { supabase } from "../supabaseClient.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { computeCurrentValue } from "../utils/calculations.js";
import { syncDuePayments, addMonths, toISODate } from "../utils/duePayments.js";

const router = express.Router();

// Public: list all investments (single-user app, no auth needed for Baad's own view)
router.get("/", async (req, res) => {
	const { data: investments, error } = await supabase
		.from("investments")
		.select("*")
		.order("created_at", { ascending: false });
	if (error) return res.status(500).json({ error: error.message });

	for (const inv of investments) {
		await syncDuePayments(inv);
	}

	// plans she has dismissed with the ✕ stay in the records, just off her dashboard
	res.json(investments.filter((inv) => !inv.archived));
});

// Public: full money-trail detail for one investment
router.get("/:id", async (req, res) => {
	const { id } = req.params;
	const { data: investment, error } = await supabase
		.from("investments")
		.select("*")
		.eq("id", id)
		.single();
	if (error) return res.status(404).json({ error: "Investment not found" });

	await syncDuePayments(investment);

	const { data: payments } = await supabase
		.from("payments")
		.select("*")
		.eq("investment_id", id)
		.order("due_date", { ascending: true });

	const approved = (payments || []).filter((p) => p.status === "approved");
	const valueInfo = computeCurrentValue(approved, investment.interest_rate);

	const unpaidPenalties = (payments || []).filter((p) => p.is_penalty && !p.penalty_paid);

	res.json({
		investment,
		payments,
		moneyTrail: valueInfo,
		unpaidPenalties,
	});
});

// Enroll into a plan -> creates an investment
router.post("/", async (req, res) => {
	const { plan_id, contribution_amount } = req.body;
	if (!plan_id || !contribution_amount) {
		return res.status(400).json({ error: "plan_id and contribution_amount are required" });
	}

	const { data: plan, error: planErr } = await supabase
		.from("plans")
		.select("*")
		.eq("id", plan_id)
		.single();
	if (planErr) return res.status(404).json({ error: "Plan not found" });

	if (contribution_amount < plan.min_amount) {
		return res
			.status(400)
			.json({ error: `Minimum amount for this plan is ₹${plan.min_amount}` });
	}

	const start = new Date();
	const maturity = addMonths(start, plan.maturity_months);

	const { data: investment, error } = await supabase
		.from("investments")
		.insert([
			{
				plan_id: plan.id,
				plan_name_snapshot: plan.name,
				interval_type: plan.interval_type,
				interest_rate: plan.interest_rate,
				maturity_months: plan.maturity_months,
				contribution_amount,
				start_date: toISODate(start),
				maturity_date: toISODate(maturity),
			},
		])
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });

	// First payment due immediately
	await supabase.from("payments").insert([
		{
			investment_id: investment.id,
			due_date: toISODate(start),
			amount:
				plan.interval_type === "lumpsum" ? contribution_amount : contribution_amount,
			status: "pending",
		},
	]);

	res.json(investment);
});

// Admin: mark whether a penalty has been "paid" (in burgers, obviously)
router.patch("/penalty/:paymentId", adminAuth, async (req, res) => {
	const { paymentId } = req.params;
	const { penalty_paid } = req.body;
	const { data, error } = await supabase
		.from("payments")
		.update({ penalty_paid: !!penalty_paid })
		.eq("id", paymentId)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: list every investment (active ones first) with its current money-trail
// value, so Soham can see exactly what he'd be cancelling before doing it.
router.get("/admin/all", adminAuth, async (req, res) => {
	const { data: investments, error } = await supabase
		.from("investments")
		.select("*")
		.order("created_at", { ascending: false });
	if (error) return res.status(500).json({ error: error.message });

	const withValue = await Promise.all(
		investments.map(async (inv) => {
			const { data: payments } = await supabase
				.from("payments")
				.select("*")
				.eq("investment_id", inv.id)
				.eq("status", "approved");
			const moneyTrail = computeCurrentValue(payments || [], inv.interest_rate);
			return { ...inv, moneyTrail };
		})
	);

	// active plans first, so the ones that can actually be cancelled are easy to find
	withValue.sort((a, b) => (a.status === "active" ? -1 : 1) - (b.status === "active" ? -1 : 1));

	res.json(withValue);
});

// Admin: force-cancel an active plan. This is distinct from a withdrawal —
// no approval cycle, no partial amount, it just stops the plan outright.
// Nothing already paid in is removed; her money trail stays as a record,
// and the plan simply stops generating new due payments or accepting
// withdrawal requests from here on.
router.patch("/:id/cancel", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data: inv, error: fetchErr } = await supabase.from("investments").select("*").eq("id", id).single();
	if (fetchErr) return res.status(404).json({ error: "Investment not found" });
	if (inv.status !== "active") {
		return res.status(400).json({ error: "Only an active plan can be cancelled." });
	}

	const { data, error } = await supabase
		.from("investments")
		.update({ status: "closed" })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });

	// nothing more will be collected on a cancelled plan, so clear the dues still
	// waiting on it (penalties already incurred are left for you to deal with)
	const { error: clearErr } = await supabase
		.from("payments")
		.update({ status: "cancelled" })
		.eq("investment_id", id)
		.in("status", ["pending", "attempted"]);
	if (clearErr) console.error("cancel: couldn't clear leftover dues:", clearErr.message);

	res.json(data);
});

// Baad: take a closed plan off her dashboard with the ✕. It's only hidden — the
// records (and the admin view) keep it. Active plans can't be dismissed.
router.patch("/:id/archive", async (req, res) => {
	const { id } = req.params;
	const { data: inv } = await supabase.from("investments").select("status").eq("id", id).single();
	if (!inv) return res.status(404).json({ error: "Investment not found" });
	if (!["closed", "withdrawn"].includes(inv.status)) {
		return res.status(400).json({ error: "Only a closed plan can be removed from the dashboard." });
	}

	const { data, error } = await supabase
		.from("investments")
		.update({ archived: true })
		.eq("id", id)
		.select()
		.single();
	if (error) {
		return res.status(500).json({
			error: "Couldn't hide it — run migration_penalty_cleanup.sql in Supabase first (it adds the 'archived' column).",
		});
	}
	res.json(data);
});

// Admin: permanently delete a plan she's enrolled in — the plan itself, every payment
// and withdrawal request on it, and the entries those payments logged in her expense
// tracker, as if it had never existed. Unlike "cancel", this can't be undone.
router.delete("/:id", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data: inv } = await supabase.from("investments").select("id").eq("id", id).single();
	if (!inv) return res.status(404).json({ error: "Investment not found" });

	const { data: payments, error: payErr } = await supabase.from("payments").select("id").eq("investment_id", id);
	if (payErr) return res.status(500).json({ error: payErr.message });
	const paymentIds = (payments || []).map((p) => p.id);

	// 1. her expense-tracker entries made by this plan's payments (in small batches —
	//    a plan with a pile of junk rows can have hundreds, too many for one request)
	for (let i = 0; i < paymentIds.length; i += 100) {
		const { error } = await supabase
			.from("expenses")
			.delete()
			.eq("source", "investment")
			.in("source_ref_id", paymentIds.slice(i, i + 100));
		if (error) return res.status(500).json({ error: error.message });
	}

	// 2. a loan may point at the plan it auto-paid into; that link blocks the delete
	const { error: loanErr } = await supabase
		.from("loans")
		.update({ auto_paid_investment_id: null })
		.eq("auto_paid_investment_id", id);
	if (loanErr) return res.status(500).json({ error: loanErr.message });

	// 3. the plan itself — its payments and withdrawal requests go with it
	const { error } = await supabase.from("investments").delete().eq("id", id);
	if (error) return res.status(500).json({ error: error.message });

	res.json({ success: true, removedPayments: paymentIds.length });
});

export default router;
