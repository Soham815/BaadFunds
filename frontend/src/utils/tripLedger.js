// The money maths for a running trip. Pure functions — no React, no network.
//
// Everyone's position:   contributed to the kitty + paid out of pocket - their share of what was spent
//                        (+ settlements they made - settlements they received)
// Positive = the group owes them, negative = they owe the group.
// The kitty holder is physically holding the pool's cash, so their effective position is lowered by it:
// they owe that money back to whoever it belongs to.

const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const EPS = 0.005;

/** every cost that was really spent: items with an actual cost, plus a day's stay/travel if it has one */
export function expenseUnits(dayNodes) {
	const units = [];
	dayNodes.forEach((day, dayIndex) => {
		const add = (node, scope, cost, title) => units.push({ key: `${node.id}:${scope}`, itemId: node.id, scope, cost: round2(cost), title, dayIndex, dayId: day.id, kind: node.kind, status: node.status, occurredAt: scope === "item" ? node.occurred_at || null : null });
		if (day.link_type && num(day.link_actual_cost) > 0) add(day, "link", num(day.link_actual_cost), day.link_title || (day.link_type === "stay" ? "Stay" : "Travel"));
		const walk = (list) => {
			for (const n of list) {
				if (num(n.actual_cost) > 0) add(n, "item", num(n.actual_cost), n.title);
				walk(n.children);
			}
		};
		walk(day.children);
	});
	return units;
}

/** greedy matching of who owes whom, fewest payments */
export function simplifyDebts(balances) {
	const creditors = balances.filter((b) => b.amount > EPS).map((b) => ({ ...b })).sort((a, b) => b.amount - a.amount);
	const debtors = balances.filter((b) => b.amount < -EPS).map((b) => ({ id: b.id, amount: -b.amount })).sort((a, b) => b.amount - a.amount);
	const out = [];
	let i = 0;
	let j = 0;
	while (i < debtors.length && j < creditors.length) {
		const x = Math.min(debtors[i].amount, creditors[j].amount);
		out.push({ from: debtors[i].id, to: creditors[j].id, amount: round2(x) });
		debtors[i].amount -= x;
		creditors[j].amount -= x;
		if (debtors[i].amount < EPS) i++;
		if (creditors[j].amount < EPS) j++;
	}
	return out;
}

export function computeLedger({ people, units, payments, excluded, transfers, holderId }) {
	const warnings = [];
	const excl = new Set(excluded.map((e) => `${e.item_id}:${e.scope}|${e.person_id}`));
	const P = new Map(people.map((p) => [p.id, { id: p.id, name: p.name, contributed: 0, paidDirect: 0, share: 0, out: 0, in: 0 }]));
	let kittyIn = 0;
	let kittyOut = 0;
	let kittyPaid = 0;
	let uncovered = 0;

	const rows = units.map((u) => {
		const involved = people.filter((p) => !excl.has(`${u.key}|${p.id}`)).map((p) => p.id);
		const mine = payments.filter((p) => `${p.item_id}:${p.scope}` === u.key);
		const paid = round2(mine.reduce((s, p) => s + num(p.amount), 0));
		// only what has actually been paid is split; a cost with no payer yet still counts as spent, but
		// creates no balances (it would be a debt owed to nobody) until someone is recorded as paying
		const share = involved.length ? paid / involved.length : 0;
		for (const id of involved) P.get(id).share += share;
		for (const p of mine) {
			if (p.from_kitty) kittyPaid += num(p.amount);
			else if (P.has(p.person_id)) P.get(p.person_id).paidDirect += num(p.amount);
		}
		const gap = round2(u.cost - paid);
		if (!involved.length) warnings.push({ kind: "nobody", key: u.key, text: `Nobody is marked as involved in "${u.title}", so its cost isn't split.` });
		if (gap > EPS) uncovered += gap;
		if (gap < -EPS) warnings.push({ kind: "overpaid", key: u.key, text: `"${u.title}": the payments add up to ₹${Math.abs(gap)} more than its cost.` });
		return { ...u, involved, share: round2(share), paid, uncovered: Math.max(0, gap), payments: mine };
	});

	for (const t of transfers) {
		const amt = num(t.amount);
		if (t.kind === "kitty") {
			kittyIn += amt;
			if (P.has(t.from_person_id)) P.get(t.from_person_id).contributed += amt;
		} else if (t.kind === "kitty_refund") {
			kittyOut += amt;
			if (P.has(t.to_person_id)) P.get(t.to_person_id).contributed -= amt;
		} else if (t.kind === "settlement") {
			if (P.has(t.from_person_id)) P.get(t.from_person_id).out += amt;
			if (P.has(t.to_person_id)) P.get(t.to_person_id).in += amt;
		}
	}
	const kittyCash = kittyIn - kittyOut - kittyPaid;

	const persons = [...P.values()].map((p) => {
		const position = p.contributed + p.paidDirect - p.share + p.out - p.in;
		const isHolder = p.id === holderId;
		const effective = isHolder ? position - kittyCash : position;
		return {
			id: p.id, name: p.name, isHolder,
			contributed: round2(p.contributed), paidDirect: round2(p.paidDirect), share: round2(p.share),
			position: round2(position), effective, balance: round2(effective),
		};
	});

	if (uncovered > EPS) warnings.push({ kind: "uncovered", text: `₹${round2(uncovered)} of what was spent has no payer recorded yet, so it isn't in anyone's balance.` });
	if (kittyCash < -EPS) warnings.push({ kind: "overdrawn", text: `The kitty is ₹${round2(-kittyCash)} overdrawn — ${P.get(holderId)?.name || "the holder"} is covering it from their own pocket.` });
	if (!holderId && Math.abs(kittyCash) > EPS) warnings.push({ kind: "noholder", text: "There's kitty money but nobody is marked as holding it." });

	return {
		units: rows,
		persons: persons.map(({ effective, ...p }) => p),
		debts: simplifyDebts(persons.map((p) => ({ id: p.id, amount: p.effective }))),
		kitty: { in: round2(kittyIn), out: round2(kittyOut), paid: round2(kittyPaid), cash: round2(kittyCash), holderId: holderId || null },
		totals: { spent: round2(rows.reduce((s, r) => s + r.cost, 0)), uncovered: round2(uncovered) },
		warnings,
	};
}

/** how a day (or the trip) is doing against its estimate */
export function budgetStatus(estimate, spent) {
	estimate = num(estimate);
	spent = num(spent);
	if (estimate <= 0) return { level: "none", spent: round2(spent) };
	const left = round2(estimate - spent);
	if (spent > estimate + EPS) return { level: "over", over: round2(spent - estimate), left, ratio: spent / estimate };
	if (spent >= estimate * 0.8) return { level: "near", left, ratio: spent / estimate };
	return { level: "ok", left, ratio: spent / estimate };
}

/** [{ dayId, estimate, spent }] — estimate comes from the planner's cost cascade (day.cost.effective) */
export function dayBudgets(dayNodes, units) {
	return dayNodes.map((d, i) => ({
		dayId: d.id,
		estimate: d.cost ? d.cost.effective : 0,
		spent: round2(units.filter((u) => u.dayIndex === i).reduce((s, u) => s + u.cost, 0)),
	}));
}
