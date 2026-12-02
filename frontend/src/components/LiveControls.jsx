import React, { useEffect, useState } from "react";
import BrushCheckbox from "./BrushCheckbox.jsx";
import PaymentSplitter from "./PaymentSplitter.jsx";
import { toLocalInput, fromLocalInput, inr } from "../utils/tripHelpers.js";
import "../styles/LiveControls.css";
import "../styles/TripShared.css";

/** a date-time box that only saves when you leave it (so typing a time doesn't fire a save per keystroke) */
export function TimeField({ value, onCommit, label = "When" }) {
	const [draft, setDraft] = useState(toLocalInput(value));
	useEffect(() => setDraft(toLocalInput(value)), [value]);
	return (
		<input
			type="datetime-local"
			className="live-time"
			value={draft}
			aria-label={label}
			onChange={(e) => setDraft(e.target.value)}
			onBlur={() => {
				const iso = fromLocalInput(draft);
				if (iso && draft !== toLocalInput(value)) onCommit(iso);
			}}
		/>
	);
}

/** done / skipped, and when it happened (editable — it's often logged later than it happened) */
export function LiveStatus({ node, ctx }) {
	const done = node.status === "done" || node.status === "extra";
	return (
		<div className="live-status">
			<BrushCheckbox checked={done} onClick={() => ctx.setStatus(node, done ? "pending" : "done")} size={28} />
			<span className="live-label">{node.status === "extra" ? "✨ off-plan" : done ? "Done" : node.status === "missed" ? "Missed" : "To do"}</span>
			{!done && node.status !== "missed" && (
				<button className="live-miss" onClick={() => ctx.setStatus(node, "missed")}>⏭️ Skip / missed</button>
			)}
			{node.status === "missed" && <button className="live-miss" onClick={() => ctx.setStatus(node, "pending")}>↩️ Undo</button>}
			{(done || node.status === "missed") && (
				<TimeField value={node.occurred_at} label="When it happened" onCommit={(iso) => ctx.patch(node.id, { occurred_at: iso })} />
			)}
		</div>
	);
}

/** what it really cost, compared with the estimate, and who paid for it */
export function LiveCost({ ctx, id, scope, estimate, actual, onSaveActual }) {
	const [draft, setDraft] = useState(actual ?? "");
	const [open, setOpen] = useState(false);
	useEffect(() => setDraft(actual ?? ""), [actual]);
	const diff = actual > 0 && estimate > 0 ? actual - estimate : null;
	const paid = ctx.paymentsFor(id, scope);
	const commit = () => {
		const v = draft === "" ? null : Number(draft);
		if (v !== (actual ?? null) && (v === null || Number.isFinite(v))) onSaveActual(v);
	};
	const nameOf = (pid) => ctx.people.find((p) => p.id === pid)?.name || "?";
	return (
		<div className="live-cost">
			<div className="live-cost-row">
				<label>
					Spent ₹
					<input
						type="number" min="0" step="0.01" value={draft}
						onChange={(e) => setDraft(e.target.value)} onBlur={commit}
						onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
					/>
				</label>
				{estimate > 0 && <span className="live-est">estimated {inr(estimate)}</span>}
				{diff !== null && Math.abs(diff) > 0.004 && <span className={`live-diff ${diff > 0 ? "over" : "under"}`}>{diff > 0 ? `${inr(diff)} over` : `${inr(-diff)} under`}</span>}
				{actual > 0 && ctx.people.length > 0 && (
					<button className="btn btn-ghost btn-small" onClick={() => setOpen((o) => !o)}>{open ? "Hide" : "💰 Who paid?"}</button>
				)}
			</div>
			{!open && paid.length > 0 && (
				<div className="live-paid">
					{paid.map((p) => (
						<span key={p.id || `${p.person_id}${p.from_kitty}`} className="tm-chip">{p.from_kitty ? "🐷 Kitty" : nameOf(p.person_id)} {inr(p.amount)}</span>
					))}
				</div>
			)}
			{open && (
				<PaymentSplitter
					total={actual} people={ctx.people} hasKitty={ctx.hasKitty} kittyCash={ctx.ledger.kitty.cash}
					payments={paid} excluded={ctx.excludedFor(id, scope)}
					onSave={async (payments, excluded) => { await ctx.savePayments(id, scope, payments, excluded); setOpen(false); }}
					onCancel={() => setOpen(false)}
				/>
			)}
		</div>
	);
}
