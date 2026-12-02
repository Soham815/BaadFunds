import React, { useState } from "react";
import { TimeField } from "./LiveControls.jsx";
import { inr, fmtDateTime } from "../utils/tripHelpers.js";
import "../styles/TripModal.css";
import "../styles/TripShared.css";
import "../styles/ItemActions.css";

export default function PeoplePanel({ trip, people, transfers, ledger, actions, onClose }) {
	const [name, setName] = useState("");
	const [editing, setEditing] = useState(null); // { id, value }
	const [inFrom, setInFrom] = useState("");
	const [inAmt, setInAmt] = useState("");
	const [inNote, setInNote] = useState("");
	const [backTo, setBackTo] = useState("");
	const [backAmt, setBackAmt] = useState("");
	const holder = people.find((p) => p.id === trip.kitty_holder_id);
	const nameOf = (id) => people.find((p) => p.id === id)?.name || "?";
	const k = ledger.kitty;

	const text = (t) =>
		t.kind === "kitty" ? `${nameOf(t.from_person_id)} put ${inr(t.amount)} in the kitty`
		: t.kind === "kitty_refund" ? `${nameOf(t.from_person_id)} gave ${inr(t.amount)} back to ${nameOf(t.to_person_id)}`
		: `${nameOf(t.from_person_id)} paid ${nameOf(t.to_person_id)} ${inr(t.amount)}`;
	const icon = (t) => (t.kind === "settlement" ? "🤝" : t.kind === "kitty" ? "⬇️" : "⬆️");

	return (
		<div className="tm-overlay">
			<div className="tm-modal">
				<button className="tm-close" onClick={onClose} aria-label="Close">✕</button>
				<h2>👥 People & kitty</h2>

				<details className="tm-section" open>
					<summary>People ({people.length})</summary>
					<div className="tm-body">
						{people.map((p) => (
							<div className="tm-row" key={p.id}>
								{editing?.id === p.id ? (
									<>
										<input className="grow" value={editing.value} autoFocus onChange={(e) => setEditing({ id: p.id, value: e.target.value })} />
										<button className="btn btn-mint btn-small" onClick={async () => { if (await actions.renamePerson(p.id, editing.value)) setEditing(null); }}>Save</button>
										<button className="btn btn-ghost btn-small" onClick={() => setEditing(null)}>Cancel</button>
									</>
								) : (
									<>
										<span className="grow">{p.name}{p.id === trip.kitty_holder_id && " 🐷 (holds the kitty)"}</span>
										<button className="item-edit-btn" onClick={() => setEditing({ id: p.id, value: p.name })} title="Rename">✏️</button>
										<button className="item-delete-btn" onClick={() => actions.deletePerson(p)} title="Remove">🗑️</button>
									</>
								)}
							</div>
						))}
						<div className="tm-inline">
							<input value={name} placeholder="Add someone" onChange={(e) => setName(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter" && name.trim()) { if (await actions.addPerson(name)) setName(""); } }} />
							<button className="btn btn-secondary btn-small" onClick={async () => { if (name.trim() && (await actions.addPerson(name))) setName(""); }}>Add</button>
						</div>
					</div>
				</details>

				<details className="tm-section" open>
					<summary>🐷 The kitty</summary>
					<div className="tm-body">
						<p className="tm-muted" style={{ margin: 0 }}>
							When some people hand money to one person who pays for things on everyone's behalf, that pool is the kitty. Each expense you mark "paid from the kitty" comes out of it, and the app keeps track of what the holder still owes whom.
						</p>
						<div className="tm-inline">
							<label style={{ margin: 0 }}>Who holds it?</label>
							<select value={trip.kitty_holder_id || ""} onChange={(e) => actions.setHolder(e.target.value || null)}>
								<option value="">— nobody yet —</option>
								{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
							</select>
						</div>
						{holder && (
							<div className="tm-row">
								<span>In: <strong>{inr(k.in - k.out)}</strong></span>
								<span>Paid out: <strong>{inr(k.paid)}</strong></span>
								<span className={k.cash < 0 ? "tm-bad" : "tm-good"}>Left: <strong>{inr(k.cash)}</strong></span>
							</div>
						)}
						{ledger.warnings.filter((w) => w.kind === "overdrawn" || w.kind === "noholder").map((w, i) => <div key={i} className="tm-warn">{w.text}</div>)}

						{holder && (
							<>
								<strong>Put money in</strong>
								<div className="tm-inline">
									<select value={inFrom} onChange={(e) => setInFrom(e.target.value)}>
										<option value="">Who gave it?</option>
										{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
									</select>
									<input type="number" min="0" step="0.01" placeholder="₹" value={inAmt} onChange={(e) => setInAmt(e.target.value)} />
									<input placeholder="note (optional)" value={inNote} onChange={(e) => setInNote(e.target.value)} />
									<button className="btn btn-mint btn-small" disabled={!inFrom || !(Number(inAmt) > 0)} onClick={async () => { if (await actions.addTransfer({ kind: "kitty", from_person_id: inFrom, amount: Number(inAmt), note: inNote })) { setInAmt(""); setInNote(""); } }}>Add</button>
								</div>
								<strong>Give money back</strong>
								<div className="tm-inline">
									<select value={backTo} onChange={(e) => setBackTo(e.target.value)}>
										<option value="">Who gets it?</option>
										{people.filter((p) => p.id !== holder.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
									</select>
									<input type="number" min="0" step="0.01" placeholder="₹" value={backAmt} onChange={(e) => setBackAmt(e.target.value)} />
									<button className="btn btn-secondary btn-small" disabled={!backTo || !(Number(backAmt) > 0)} onClick={async () => { if (await actions.addTransfer({ kind: "kitty_refund", to_person_id: backTo, amount: Number(backAmt) })) setBackAmt(""); }}>Give back</button>
								</div>
							</>
						)}

						<strong>Money moved ({transfers.length})</strong>
						{transfers.length === 0 && <span className="tm-muted">Nothing yet.</span>}
						{transfers.map((t) => (
							<div className="tm-row" key={t.id}>
								<span>{icon(t)}</span>
								<span className="grow">{text(t)}{t.note ? <span className="tm-muted"> · {t.note}</span> : null}</span>
								<TimeField value={t.occurred_at} label="When" onCommit={(iso) => actions.updateTransfer(t.id, { occurred_at: iso })} />
								<button className="item-edit-btn" title="Change the amount" onClick={() => { const v = prompt("New amount (₹)", t.amount); if (v !== null && Number(v) > 0) actions.updateTransfer(t.id, { amount: Number(v) }); }}>✏️</button>
								<button className="item-delete-btn" title="Delete" onClick={() => { if (confirm("Delete this entry?")) actions.deleteTransfer(t.id); }}>🗑️</button>
							</div>
						))}
					</div>
				</details>
			</div>
		</div>
	);
}
