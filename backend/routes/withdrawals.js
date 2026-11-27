import express from "express";
import { supabase } from "../supabaseClient.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { computeCurrentValue, round2 } from "../utils/calculations.js";

const router = express.Router();

// Baad requests to withdraw a specific amount from one of her active plans
router.post("/", async (req, res) => {
	const { investment_id, amount } = req.body;
	const withdrawAmount = Number(amount);

	if (!investment_id) return res.status(400).json({ error: "investment_id is required" });
	if (!withdrawAmount || withdrawAmount <= 0) {
		return res.status(400).json({ error: "Enter a valid withdrawal amount" });
	}

	const { data: inv, error: invErr } = await supabase
		.from("investments")
		.select("*")
		.eq("id", investment_id)
		.single();
	if (invErr) return res.status(404).json({ error: "Investment not found" });
	if (inv.status !== "active") {
		return res.status(400).json({ error: "This plan isn't active, so it can't be withdrawn from." });
	}

	// Cap the request at what's actually in the plan right now (principal + interest)
	const { data: approvedPayments } = await supabase
		.from("payments")
		.select("*")
		.eq("investment_id", investment_id)
		.eq("status", "approved");
	const { currentValue } = computeCurrentValue(approvedPayments || [], inv.interest_rate);

	if (withdrawAmount > currentValue) {
		return res
			.status(400)
			.json({ error: `You can't withdraw more than what's in the plan right now (₹${currentValue}).` });
	}

	const isBeforeMaturity = new Date() < new Date(inv.maturity_date);

	const { data, error } = await supabase
		.from("withdrawal_requests")
		.insert([
			{
				investment_id,
				amount: round2(withdrawAmount),
				is_before_maturity: isBeforeMaturity,
				charge_units: isBeforeMaturity ? 2 : 0,
				charge_item: "steamed momos",
			},
		])
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Baad's / public view of her withdrawal requests
router.get("/", async (req, res) => {
	const { data, error } = await supabase
		.from("withdrawal_requests")
		.select("*, investments(plan_name_snapshot, contribution_amount)")
		.order("requested_at", { ascending: false });
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: approve a withdrawal — deducts the requested amount from the plan's
// fund (the plan itself stays active; this is a partial withdrawal, not a
// full exit). The deduction is recorded as a negative "approved payment" so
// it flows through the normal compounding math and the money trail reflects
// it immediately going forward.
router.patch("/:id/approve", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data: wr } = await supabase.from("withdrawal_requests").select("*").eq("id", id).single();
	if (!wr) return res.status(404).json({ error: "Withdrawal request not found" });

	// approving twice must never deduct twice
	if (wr.status === "approved") return res.json(wr);
	if (wr.status !== "pending") {
		return res.status(400).json({ error: `This request was already ${wr.status}.` });
	}

	const amount = Number(wr.amount);
	if (!amount || amount <= 0) {
		return res.status(400).json({
			error: "This request has no amount on it (it was made before partial withdrawals existed). Reject it and ask her to request again.",
		});
	}

	const { data: inv } = await supabase.from("investments").select("*").eq("id", wr.investment_id).single();
	if (!inv) return res.status(404).json({ error: "The plan for this request no longer exists." });

	// the plan may hold less now than when she asked
	const { data: approvedPayments } = await supabase
		.from("payments")
		.select("*")
		.eq("investment_id", inv.id)
		.eq("status", "approved");
	const { currentValue } = computeCurrentValue(approvedPayments || [], inv.interest_rate);
	if (amount > currentValue + 0.01) {
		return res.status(400).json({
			error: `The plan only holds ₹${currentValue} right now, which is less than the ₹${amount} requested.`,
		});
	}

	// record the deduction FIRST — if it can't be saved, don't mark anything approved
	const now = new Date().toISOString();
	const { error: deductErr } = await supabase.from("payments").insert([
		{
			investment_id: inv.id,
			due_date: now.slice(0, 10),
			amount: -amount,
			status: "approved",
			approved_at: now,
			is_withdrawal: true,
		},
	]);
	if (deductErr) {
		return res.status(500).json({
			error: `Couldn't record the deduction (${deductErr.message}). Run migration_penalty_cleanup.sql in Supabase and try again.`,
		});
	}

	await supabase
		.from("investments")
		.update({ total_invested: Math.max(0, round2(Number(inv.total_invested) - amount)) })
		.eq("id", inv.id);

	const { data: approved, error } = await supabase
		.from("withdrawal_requests")
		.update({ status: "approved", approved_at: now })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(approved);
});

// Admin: reject a withdrawal
router.patch("/:id/reject", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { data, error } = await supabase
		.from("withdrawal_requests")
		.update({ status: "rejected" })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

// Admin: mark the early-exit charge as paid/unpaid
router.patch("/:id/charge-paid", adminAuth, async (req, res) => {
	const { id } = req.params;
	const { charge_paid } = req.body;
	const { data, error } = await supabase
		.from("withdrawal_requests")
		.update({ charge_paid: !!charge_paid })
		.eq("id", id)
		.select()
		.single();
	if (error) return res.status(500).json({ error: error.message });
	res.json(data);
});

export default router;
