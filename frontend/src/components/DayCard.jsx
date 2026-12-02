import React, { useState } from "react";
import CostLine from "./CostLine.jsx";
import { ChildList } from "./TripNode.jsx";
import { MODES, formatDistance, formatDuration } from "../utils/geo.js";
import BudgetBar from "./BudgetBar.jsx";
import { LiveCost } from "./LiveControls.jsx";
import { inr, dayProgress } from "../utils/tripHelpers.js";
import "../styles/DayCard.css";
import "../styles/ItemActions.css";
import "../styles/TripShared.css";

const NO_LINK = { link_type: null, link_title: null, link_cost: null, link_note: null, link_mode: null, link_distance_m: null, link_duration_s: null };

function DayLinkForm({ day, onSave, onCancel }) {
	const [type, setType] = useState(day.link_type || "stay");
	const [title, setTitle] = useState(day.link_title || "");
	const [cost, setCost] = useState(day.link_cost ?? "");
	const [note, setNote] = useState(day.link_note || "");
	const [mode, setMode] = useState(day.link_mode || "train");
	const [km, setKm] = useState(day.link_distance_m ? Number((day.link_distance_m / 1000).toFixed(2)) : "");
	const [hours, setHours] = useState(day.link_duration_s ? Number((day.link_duration_s / 3600).toFixed(2)) : "");

	function submit(e) {
		e.preventDefault();
		const travel = type === "travel";
		onSave({
			link_type: type,
			link_title: title.trim(),
			link_cost: cost === "" ? null : Number(cost),
			link_note: note.trim(),
			link_mode: travel ? mode : null,
			link_distance_m: travel && km !== "" ? Math.round(Number(km) * 1000) : null,
			link_duration_s: travel && hours !== "" ? Math.round(Number(hours) * 3600) : null,
		});
	}

	return (
		<form onSubmit={submit}>
			<div className="day-link-type">
				<button type="button" className={type === "stay" ? "on" : ""} onClick={() => setType("stay")}>🏨 Stay</button>
				<button type="button" className={type === "travel" ? "on" : ""} onClick={() => setType("travel")}>🚆 Travel</button>
			</div>
			<div className="field">
				<label>{type === "stay" ? "Where are you staying?" : "What's the journey?"}</label>
				<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={type === "stay" ? "Hotel or homestay name" : "e.g. Overnight train to Jaipur"} />
			</div>
			<div className="grid cols-2">
				<div className="field">
					<label>Cost (₹)</label>
					<input type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
				</div>
				{type === "travel" && (
					<div className="field">
						<label>How?</label>
						<select value={mode} onChange={(e) => setMode(e.target.value)}>
							{MODES.map((m) => (
								<option key={m.value} value={m.value}>{m.icon} {m.label}</option>
							))}
						</select>
					</div>
				)}
			</div>
			{type === "travel" && (
				<div className="grid cols-2">
					<div className="field">
						<label>Distance (km, optional)</label>
						<input type="number" min="0" step="0.1" value={km} onChange={(e) => setKm(e.target.value)} />
					</div>
					<div className="field">
						<label>Duration (hours, optional)</label>
						<input type="number" min="0" step="0.1" value={hours} onChange={(e) => setHours(e.target.value)} />
					</div>
				</div>
			)}
			<div className="field">
				<label>Notes (optional)</label>
				<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Booking reference, check-in time…" />
			</div>
			<div className="item-edit-actions">
				<button className="btn">Save</button>
				<button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
			</div>
		</form>
	);
}

function DayLink({ day, ctx, editing, setEditing, isLast }) {
	if (editing) {
		return (
			<div className="card day-link-form">
				<DayLinkForm
					day={day}
					onCancel={() => setEditing(false)}
					onSave={async (fields) => {
						await ctx.patch(day.id, fields);
						setEditing(false);
					}}
				/>
			</div>
		);
	}
	if (!day.link_type) {
		return (
			<button className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
				{isLast ? "+ What comes after this day? (stay or travel)" : "+ Connect to the next day (stay or travel)"}
			</button>
		);
	}
	const mode = MODES.find((m) => m.value === day.link_mode);
	return (
		<div className="day-link">
			<span className="day-link-label">{day.link_type === "stay" ? "🏨 Stay" : `${mode ? mode.icon : "🧭"} Travel`}</span>
			<span>{day.link_title || (day.link_type === "stay" ? "Overnight stay" : "On the way")}</span>
			{Number(day.link_cost) > 0 && <strong>{inr(day.link_cost)}</strong>}
			{day.link_distance_m ? <span>· {formatDistance(day.link_distance_m)}</span> : null}
			{day.link_duration_s ? <span>· {formatDuration(day.link_duration_s)}</span> : null}
			{day.link_note && <small>{day.link_note}</small>}
			{ctx.live && (
				<div className="day-link-live">
					<LiveCost ctx={ctx} id={day.id} scope="link" estimate={Number(day.link_cost) || 0} actual={day.link_actual_cost} onSaveActual={(v) => ctx.patch(day.id, { link_actual_cost: v })} />
				</div>
			)}
			<span className="item-actions">
				<button className="item-edit-btn" onClick={() => setEditing(true)} title="Edit">✏️</button>
				<button className="item-delete-btn" onClick={() => ctx.patch(day.id, NO_LINK)} title="Remove">🗑️</button>
			</span>
		</div>
	);
}

export default function DayCard({ day, index, dayCount, ctx, budget, isToday }) {
	const prog = dayProgress(day);
	const [open, setOpen] = useState(true);
	const [linkEditing, setLinkEditing] = useState(false);
	return (
		<section className={`card day-card ${isToday ? "is-today" : ""}`}>
			<header className="day-head">
				<button className="trip-toggle" onClick={() => setOpen((o) => !o)} aria-label={open ? "Collapse day" : "Expand day"}>
					{open ? "▾" : "▸"}
				</button>
				<div className="day-title">
					<h3>Day {index + 1}</h3>
					{isToday && <span className="pill-tag">📍 today</span>}
					{ctx.live && prog.total > 0 && <span className="day-progress">✅ {prog.done}/{prog.total}</span>}
					<input
						type="date"
						className="day-date"
						value={day.date || ""}
						onChange={(e) => e.target.value && ctx.patch(day.id, { date: e.target.value })}
						aria-label={`Date of day ${index + 1}`}
					/>
				</div>
				<div className="item-actions">
					<button className="item-delete-btn" onClick={() => ctx.askDeleteDay(index)} title="Delete this day">🗑️</button>
				</div>
			</header>
			<CostLine cost={day.cost} note={day.cost_note} editable onPatch={(f) => ctx.patch(day.id, f)} />
			{ctx.live && budget && <BudgetBar label={isToday ? "Today" : `Day ${index + 1}`} estimate={budget.estimate} spent={budget.spent} />}
			{open && (
				<>
					<ChildList parent={day} ctx={ctx} />
					<div className="day-actions">
						<button className="btn btn-ghost btn-small" onClick={() => ctx.startAdd(day.id, "place", null)}>+ Place</button>
						<button className="btn btn-ghost btn-small" onClick={() => ctx.startAdd(day.id, "activity", null)}>+ Activity</button>
						<button className="btn btn-ghost btn-small" onClick={() => ctx.askAddDay(index + 1)}>+ Insert a day after</button>
					</div>
					<DayLink day={day} ctx={ctx} editing={linkEditing} setEditing={setLinkEditing} isLast={index === dayCount - 1} />
				</>
			)}
		</section>
	);
}
