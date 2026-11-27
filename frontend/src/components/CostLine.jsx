import React, { useState } from "react";
import { inr } from "../utils/tripHelpers.js";
import { SUGGESTED_REASONS } from "../utils/tripCategories.js";
import "../styles/CostLine.css";
import "../styles/TripShared.css";

/**
 * Shows a cost, and when the number you assigned disagrees with what's listed underneath it,
 * asks what to do: use the real sum, or keep your number and say why.
 */
export default function CostLine({ cost, note, onPatch, editable = false }) {
	const [explaining, setExplaining] = useState(false);
	const [reason, setReason] = useState("");
	const [setting, setSetting] = useState(false);
	const [draft, setDraft] = useState("");
	if (!cost) return null;
	const { assigned, childrenSum, effective, variance, state } = cost;
	const gap = inr(Math.abs(variance));

	async function save(fields) {
		await onPatch(fields);
		setExplaining(false);
		setReason("");
	}

	let sub;
	if (assigned !== null && childrenSum > 0 && variance !== 0) sub = `you set ${inr(assigned)} · what's inside adds up to ${inr(childrenSum)}`;
	else if (assigned !== null) sub = "assigned";
	else if (childrenSum > 0) sub = "adds up from what's inside";
	else sub = "no cost yet";

	const editor = (
		<div className="cost-explain">
			<div className="cost-chips">
				{SUGGESTED_REASONS.map((r) => (
					<button type="button" key={r} className="cost-chip" onClick={() => setReason(r)}>
						{r}
					</button>
				))}
			</div>
			<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why does it differ?" />
			<div className="cost-actions">
				<button className="btn btn-mint btn-small" disabled={!reason.trim()} onClick={() => save({ cost_note: reason.trim() })}>
					Save reason
				</button>
				<button className="btn btn-ghost btn-small" onClick={() => setExplaining(false)}>
					Cancel
				</button>
			</div>
		</div>
	);

	return (
		<div className="cost-line">
			<div className="cost-main">
				<span className="cost-amount">{inr(effective)}</span>
				<span className={`cost-sub ${sub === "no cost yet" ? "cost-empty" : ""}`}>{sub}</span>
				{editable && !setting && (
					<button type="button" className="cost-set" onClick={() => { setDraft(cost.assigned ?? ""); setSetting(true); }}>
						✏️ set
					</button>
				)}
			</div>
			{editable && setting && (
				<div className="cost-setting">
					<input type="number" min="0" step="0.01" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Your own number (₹)" autoFocus />
					<button type="button" className="btn btn-mint btn-small" onClick={async () => { await onPatch({ planned_cost: draft === "" ? null : Number(draft), cost_note: null }); setSetting(false); }}>
						Save
					</button>
					<button type="button" className="btn btn-ghost btn-small" onClick={async () => { await onPatch({ planned_cost: null, cost_note: null }); setSetting(false); }}>
						Use the sum
					</button>
					<button type="button" className="btn btn-ghost btn-small" onClick={() => setSetting(false)}>Cancel</button>
				</div>
			)}

			{state === "warning" && (
				<div className="cost-warning">
					<p>
						{variance > 0
							? `You set ${inr(assigned)}, but what's inside adds up to ${inr(childrenSum)} — ${gap} is set aside on top. Estimating extra for shopping, food or odds and ends?`
							: `You set ${inr(assigned)}, but what's inside adds up to ${inr(childrenSum)} — that's ${gap} more than you set.`}
					</p>
					{!explaining ? (
						<div className="cost-actions">
							<button className="btn btn-ghost btn-small" onClick={() => save({ planned_cost: childrenSum, cost_note: null })}>
								Use the real sum ({inr(childrenSum)})
							</button>
							<button className="btn btn-ghost btn-small" onClick={() => setExplaining(true)}>
								Keep {inr(assigned)} — say why
							</button>
						</div>
					) : (
						editor
					)}
				</div>
			)}

			{state === "explained" && (
				<div className="cost-explained">
					<p>
						ℹ️ {variance > 0 ? `${gap} extra` : `${gap} short`} — {note || "explained"}
					</p>
					{!explaining ? (
						<div className="cost-actions">
							<button className="btn btn-ghost btn-small" onClick={() => setExplaining(true)}>
								Change reason
							</button>
							<button className="btn btn-ghost btn-small" onClick={() => save({ planned_cost: childrenSum, cost_note: null })}>
								Use the real sum
							</button>
						</div>
					) : (
						editor
					)}
				</div>
			)}
		</div>
	);
}
