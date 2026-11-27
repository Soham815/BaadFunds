// Cost cascade for itineraries. Pure functions, no dependencies — identical copy on both sides.
//
// Every item can carry its own "assigned" cost. Its effective cost is the assigned one if set,
// otherwise the sum of what's under it. If both exist and disagree, the item is flagged so the
// planner can ask: use the real sum, or keep the number and say why.

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function costOf(assignedRaw, childrenSum, note, hasUnderlings) {
	const assigned = num(assignedRaw);
	const effective = assigned !== null ? assigned : childrenSum;
	const variance = assigned !== null && hasUnderlings ? round2(assigned - childrenSum) : 0; // + means assigned more than the sum
	const diverges = Math.abs(variance) > 0.004;
	const explained = (note || "").trim().length > 0;
	return {
		assigned,
		childrenSum,
		effective: round2(effective),
		variance,
		state: !diverges ? "ok" : explained ? "explained" : "warning",
	};
}

/** flat rows -> tree of days, each node with .children, sorted by position */
export function buildTree(items) {
	const byId = new Map(items.map((i) => [i.id, { ...i, children: [] }]));
	const roots = [];
	for (const node of byId.values()) {
		if (node.parent_id && byId.has(node.parent_id)) byId.get(node.parent_id).children.push(node);
		else roots.push(node);
	}
	const sort = (list) => {
		list.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
		list.forEach((n) => sort(n.children));
	};
	sort(roots);
	return roots;
}

/** adds node.cost to the node and everything below it; a day's stay/travel link counts as its own cost */
export function annotate(node) {
	let sum = 0;
	for (const child of node.children) sum += annotate(child).effective;
	const link = node.kind === "day" ? num(node.link_cost) || 0 : 0;
	sum = round2(sum + link);
	node.cost = costOf(node.planned_cost, sum, node.cost_note, sum > 0);
	return node.cost;
}

export function annotateTrip(trip, dayNodes) {
	const sum = round2(dayNodes.reduce((s, d) => s + (d.cost ? d.cost.effective : annotate(d).effective), 0));
	return costOf(trip.planned_cost, sum, trip.cost_note, sum > 0);
}
