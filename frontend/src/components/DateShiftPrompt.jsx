import React, { useState } from "react";
import { planAddDay, planDeleteDay } from "../utils/tripDays.js";
import { fmtDate } from "../utils/tripHelpers.js";
import "../styles/DateShiftPrompt.css";

const COPY = {
	delete: {
		upcoming: ["Move the upcoming days earlier", "Everything after it slides back a day, closing the gap."],
		previous: ["Move the earlier days later", "Days before it slide forward a day, so the trip still ends on the same date."],
		unchanged: ["Leave all the dates as they are", "You'll just have a gap where the day was."],
	},
	add: {
		upcoming: ["Push the upcoming days later", "The new day takes this slot and everything after it moves a day on."],
		previous: ["Pull the earlier days back", "Days before it move a day earlier; the new day takes the date they vacate."],
		unchanged: ["Leave the other dates alone", "The new day takes the next date — it may share a date with its neighbour (you can edit it)."],
	},
};

/** asked whenever a day is added or removed: should the next days adjust, the previous ones, or nothing? */
export default function DateShiftPrompt({ kind, days, index, onConfirm, onCancel }) {
	const [mode, setMode] = useState("upcoming");
	const [busy, setBusy] = useState(false);
	const isAdd = kind === "add";
	const dayNo = (id) => days.findIndex((d) => d.id === id) + 1;
	const plan = isAdd ? planAddDay(days, index, mode, days[0]?.date) : planDeleteDay(days, index, mode);
	const alone = !isAdd && days.length === 1;

	async function go(m) {
		setBusy(true);
		await onConfirm(m);
		setBusy(false);
	}

	return (
		<div className="shift-overlay">
			<div className="shift-modal">
				<h2>{isAdd ? "Add a day here" : `Delete Day ${index + 1}?`}</h2>
				{!isAdd && <p>Everything planned in it goes too.</p>}
				{alone ? (
					<>
						<p>It's the only day, so no other dates will change.</p>
						<div className="shift-actions">
							<button className="btn btn-danger" disabled={busy} onClick={() => go("unchanged")}>
								Delete it
							</button>
							<button className="btn btn-ghost" onClick={onCancel}>
								Cancel
							</button>
						</div>
					</>
				) : (
					<>
						<p>What should happen to the dates of the other days?</p>
						<div className="shift-options">
							{["upcoming", "previous", "unchanged"].map((m) => (
								<label key={m} className={`shift-option ${mode === m ? "chosen" : ""}`}>
									<input type="radio" name="shift" checked={mode === m} onChange={() => setMode(m)} />
									<span>
										<strong>{COPY[kind][m][0]}</strong>
										<small>{COPY[kind][m][1]}</small>
									</span>
								</label>
							))}
						</div>
						<div className="shift-preview">
							{isAdd && <div>✨ New day: {fmtDate(plan.newDate, true)}</div>}
							{plan.changes.length === 0 && <div>No other day's date changes.</div>}
							{plan.changes.map((c) => {
								const old = days.find((d) => d.id === c.id).date;
								return (
									<div key={c.id}>
										Day {dayNo(c.id)}: {fmtDate(old)} → {fmtDate(c.date)}
									</div>
								);
							})}
						</div>
						<div className="shift-actions">
							<button className={`btn ${isAdd ? "" : "btn-danger"}`} disabled={busy} onClick={() => go(mode)}>
								{isAdd ? "Add the day" : "Delete the day"}
							</button>
							<button className="btn btn-ghost" onClick={onCancel}>
								Cancel
							</button>
						</div>
					</>
				)}
			</div>
		</div>
	);
}
