import React, { useState } from "react";
import BrushCheckbox from "./BrushCheckbox.jsx";
import StrikeThroughText from "./StrikeThroughText.jsx";
import { splitButtons } from "../utils/tripSplit.js";
import { inr } from "../utils/tripHelpers.js";
import "../styles/PaymentSplitter.css";
import "../styles/TripShared.css";
import "../styles/ItemActions.css";

/**
 * Who paid how much for one cost, and who was part of it.
 *  - type an amount next to a name, or use the quick button (Full / Remaining)
 *  - untick a person (crossed out) and the cost isn't split with them
 *  - the kitty row is for money paid out of the pooled cash
 */
export default function PaymentSplitter({ total, people, hasKitty, kittyCash, payments, excluded, onSave, onCancel }) {
	const [vals, setVals] = useState(() => {
		const v = {};
		for (const p of payments) {
			const k = p.from_kitty ? "kitty" : p.person_id;
			v[k] = String((Number(v[k]) || 0) + Number(p.amount));
		}
		return v;
	});
	const [out, setOut] = useState(() => new Set(excluded.map((e) => e.person_id)));
	const [saving, setSaving] = useState(false);

	const keys = [...people.map((p) => p.id), ...(hasKitty ? ["kitty"] : [])];
	const S = splitButtons(total, keys.map((k) => vals[k] ?? ""));
	const inCount = people.filter((p) => !out.has(p.id)).length;
	const share = inCount ? total / inCount : 0;
	const set = (k, v) => setVals((x) => ({ ...x, [k]: v }));
	const toggle = (id) => setOut((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

	function button(key, i) {
		const b = S.rows[i];
		if (b.kind === "full") return <button type="button" className="split-btn" onClick={() => set(key, String(b.amount))}>Full</button>;
		if (b.kind === "remaining") return <button type="button" className="split-btn" onClick={() => set(key, String(b.amount))}>Remaining {inr(b.amount)}</button>;
		if (b.kind === "filled") return <button type="button" className="split-btn" disabled>Full</button>;
		return <span className="split-none" />;
	}

	async function save() {
		setSaving(true);
		try {
			const payments = keys
				.filter((k) => Number(vals[k]) > 0)
				.map((k) => (k === "kitty" ? { from_kitty: true, amount: Number(vals[k]) } : { person_id: k, amount: Number(vals[k]) }));
			await onSave(payments, [...out]);
		} catch (e) {
			alert(e.message);
		}
		setSaving(false);
	}

	let note;
	if (S.over) note = <span className="tm-bad">That's {inr(-S.remaining)} more than the cost — bring the amounts down to add up.</span>;
	else if (S.sum === 0) note = <span className="tm-muted">Nobody recorded as paying yet — that's fine, you can fill it in later.</span>;
	else if (!S.complete) note = <span className="tm-muted">{inr(S.remaining)} still has no payer recorded.</span>;
	else note = <span className="tm-good">All {inr(total)} is accounted for ✓</span>;

	return (
		<div className="splitter">
			<p className="splitter-head">
				Cost {inr(total)} · {inCount} {inCount === 1 ? "person" : "people"} in · {inr(Math.round(share * 100) / 100)} each
			</p>
			{people.map((p, i) => {
				const isOut = out.has(p.id);
				return (
					<div key={p.id} className={`split-row ${isOut ? "is-out" : ""}`}>
						<BrushCheckbox checked={!isOut} onClick={() => toggle(p.id)} size={26} />
						<span className="split-name">
							<StrikeThroughText phase={isOut ? "drawn" : "idle"}>{p.name}</StrikeThroughText>
						</span>
						<input type="number" min="0" step="0.01" placeholder="paid ₹" value={vals[p.id] ?? ""} onChange={(e) => set(p.id, e.target.value)} aria-label={`${p.name} paid`} />
						{button(p.id, i)}
					</div>
				);
			})}
			{hasKitty && (
				<div className="split-row kitty-row">
					<span className="split-pig">🐷</span>
					<span className="split-name">Kitty{kittyCash !== undefined ? <small> ({inr(kittyCash)} in it)</small> : null}</span>
					<input type="number" min="0" step="0.01" placeholder="paid ₹" value={vals.kitty ?? ""} onChange={(e) => set("kitty", e.target.value)} aria-label="Paid from the kitty" />
					{button("kitty", people.length)}
				</div>
			)}
			<p className="splitter-note">{note}</p>
			<div className="item-edit-actions">
				<button className="btn btn-small" onClick={save} disabled={saving || S.over}>
					{saving ? "Saving…" : "Save who paid"}
				</button>
				<button className="btn btn-ghost btn-small" onClick={onCancel}>Cancel</button>
			</div>
		</div>
	);
}
