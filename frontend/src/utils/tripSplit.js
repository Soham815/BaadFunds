// The quick-fill buttons next to each person when entering who paid.
//   nobody has typed anything -> every row offers "Full" (they paid all of it)
//   as soon as anyone has an amount -> rows that have an amount are greyed out ('filled'),
//   empty rows offer "Remaining" (total minus everything entered), or nothing once it's all covered.
const num = (v) => (v === "" || v === null || v === undefined ? 0 : Number(v) || 0);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function splitButtons(total, inputs) {
	total = num(total);
	const values = inputs.map(num);
	const sum = round2(values.reduce((a, b) => a + b, 0));
	const remaining = round2(total - sum);
	const rows = values.map((v) => {
		if (total <= 0) return { kind: "none", amount: 0 };
		if (sum === 0) return { kind: "full", amount: total };
		if (v > 0) return { kind: "filled", amount: 0 };
		return remaining > 0.005 ? { kind: "remaining", amount: remaining } : { kind: "none", amount: 0 };
	});
	return { rows, sum, remaining, over: sum > total + 0.005, complete: total > 0 && Math.abs(remaining) <= 0.005 };
}
