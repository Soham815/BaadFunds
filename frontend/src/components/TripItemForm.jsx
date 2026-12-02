import React, { useState } from "react";
import PlaceSearch from "./PlaceSearch.jsx";
import { TRIP_CATEGORIES, KIND_META } from "../utils/tripCategories.js";
import "../styles/ItemActions.css";
import "../styles/TripShared.css";

export default function TripItemForm({ kind, initialValues, onSubmit, onCancel, submitLabel, live = false }) {
	const initCat = initialValues?.category || "";
	const isPreset = TRIP_CATEGORIES.some((c) => c.value === initCat);
	const [title, setTitle] = useState(initialValues?.title || "");
	const [category, setCategory] = useState(isPreset ? initCat : initCat ? "__custom" : "");
	const [customCat, setCustomCat] = useState(isPreset ? "" : initCat);
	const [cost, setCost] = useState(initialValues?.planned_cost ?? "");
	const [note, setNote] = useState(initialValues?.note || "");
	const [pin, setPin] = useState(
		initialValues?.lat !== null && initialValues?.lat !== undefined
			? { lat: initialValues.lat, lng: initialValues.lng, address: initialValues.address }
			: null
	);
	const [saving, setSaving] = useState(false);
	const [unplanned, setUnplanned] = useState(true); // while a trip is running, a new item is usually something that just happened
	const [spent, setSpent] = useState("");

	function handlePick(p) {
		setPin({ lat: p.lat, lng: p.lng, address: p.address });
		if (!title.trim()) setTitle(p.title);
	}

	async function handleSubmit(e) {
		e.preventDefault();
		if (!title.trim()) return;
		setSaving(true);
		try {
			const values = {
				title: title.trim(),
				category: category === "__custom" ? customCat.trim() : category,
				planned_cost: cost === "" ? null : Number(cost),
				note: note.trim(),
				lat: pin ? pin.lat : null,
				lng: pin ? pin.lng : null,
				address: pin ? pin.address : null,
			};
			if (live && !initialValues && unplanned) {
				values.status = "extra"; // off-plan: it happened, it wasn't in the itinerary
				values.occurred_at = new Date().toISOString();
				if (spent !== "") values.actual_cost = Number(spent);
			}
			await onSubmit(values);
		} catch (err) {
			alert(err.message);
		}
		setSaving(false);
	}

	return (
		<form onSubmit={handleSubmit}>
			<p className="trip-form-kind">
				{KIND_META[kind].icon} {initialValues ? "Edit" : "New"} {KIND_META[kind].label.toLowerCase()}
			</p>
			<PlaceSearch pinned={pin} onPick={handlePick} onClear={() => setPin(null)} />
			<div className="field">
				<label>Name</label>
				<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Sunset at the fort" required />
			</div>
			<div className="grid cols-2">
				<div className="field">
					<label>Category</label>
					<select value={category} onChange={(e) => setCategory(e.target.value)}>
						<option value="">— none —</option>
						{TRIP_CATEGORIES.map((c) => (
							<option key={c.value} value={c.value}>
								{c.icon} {c.label}
							</option>
						))}
						<option value="__custom">✏️ My own…</option>
					</select>
					{category === "__custom" && (
						<input style={{ marginTop: 6 }} value={customCat} onChange={(e) => setCustomCat(e.target.value)} placeholder="Name your category" />
					)}
				</div>
				<div className="field">
					<label>Estimated cost (₹, optional)</label>
					<input type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
				</div>
			</div>
			<div className="field">
				<label>Notes (optional)</label>
				<textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Timings, bookings, reminders…" />
			</div>
			{live && !initialValues && (
				<div className="field">
					<label>Is this part of the plan?</label>
					<div className="live-choice">
						<label className={unplanned ? "on" : ""}>
							<input type="radio" checked={unplanned} onChange={() => setUnplanned(true)} /> ✨ Unplanned — it just happened
						</label>
						<label className={!unplanned ? "on" : ""}>
							<input type="radio" checked={!unplanned} onChange={() => setUnplanned(false)} /> 🗓️ Planned for later
						</label>
					</div>
					{unplanned && (
						<input style={{ marginTop: 8 }} type="number" min="0" step="0.01" value={spent} onChange={(e) => setSpent(e.target.value)} placeholder="What did it cost? (₹, optional)" />
					)}
				</div>
			)}
			<div className="item-edit-actions">
				<button className="btn" disabled={saving}>
					{saving ? "Saving…" : submitLabel}
				</button>
				<button type="button" className="btn btn-ghost" onClick={onCancel}>
					Cancel
				</button>
			</div>
		</form>
	);
}
