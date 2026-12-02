import React, { useState } from "react";
import "../styles/TripModal.css";
import "../styles/TripShared.css";
import "../styles/ItemActions.css";

export default function StartTripModal({ tripName, onStart, onCancel }) {
	const [names, setNames] = useState([]);
	const [draft, setDraft] = useState("");
	const [busy, setBusy] = useState(false);
	function add() {
		const n = draft.trim();
		if (!n) return;
		if (names.some((x) => x.toLowerCase() === n.toLowerCase())) return setDraft("");
		setNames([...names, n]);
		setDraft("");
	}
	async function go() {
		setBusy(true);
		try {
			await onStart(draft.trim() && !names.some((x) => x.toLowerCase() === draft.trim().toLowerCase()) ? [...names, draft.trim()] : names);
		} catch (e) {
			alert(e.message);
			setBusy(false);
		}
	}
	return (
		<div className="tm-overlay">
			<div className="tm-modal">
				<button className="tm-close" onClick={onCancel} aria-label="Close">✕</button>
				<h2>▶️ Start "{tripName}"</h2>
				<p>Who's coming along? They're just names — used to keep track of who paid what. You can add or remove people any time, and you can still change the whole plan once you've started.</p>
				<div className="tm-inline">
					<input value={draft} placeholder="Add a name" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
					<button className="btn btn-secondary btn-small" onClick={add}>Add</button>
				</div>
				<div className="tm-chips" style={{ margin: "10px 0" }}>
					{names.map((n) => (
						<span key={n} className="tm-chip">{n}<button onClick={() => setNames(names.filter((x) => x !== n))} aria-label={`Remove ${n}`}>✕</button></span>
					))}
					{names.length === 0 && <span className="tm-muted">Just you? Leave it empty and start.</span>}
				</div>
				<div className="item-edit-actions">
					<button className="btn" disabled={busy} onClick={go}>{busy ? "Starting…" : "Start the trip"}</button>
					<button className="btn btn-ghost" onClick={onCancel}>Not yet</button>
				</div>
			</div>
		</div>
	);
}
