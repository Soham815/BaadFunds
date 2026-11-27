import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { fmtRange, inr, todayIso } from "../utils/tripHelpers.js";
import "../styles/Trips.css";

export default function Trips() {
	const navigate = useNavigate();
	const [trips, setTrips] = useState(null);
	const [name, setName] = useState("");
	const [start, setStart] = useState(todayIso());
	const [days, setDays] = useState(3);
	const [busy, setBusy] = useState(false);

	const load = () => api.getTrips().then(setTrips).catch((e) => alert(e.message));
	useEffect(() => {
		load();
	}, []);

	async function create(e) {
		e.preventDefault();
		setBusy(true);
		try {
			const trip = await api.createTrip({ name, start_date: start, day_count: Number(days) || 1 });
			navigate(`/trips/${trip.id}`);
		} catch (err) {
			alert(err.message);
			setBusy(false);
		}
	}

	async function remove(trip) {
		if (!confirm(`Delete "${trip.name}" and everything planned in it?`)) return;
		await api.deleteTrip(trip.id);
		load();
	}

	return (
		<div className="trips-page">
			<div className="card trips-intro">
				<h1>🧳 Your trips</h1>
				<p>Plan the days, the places and what each bit will cost — then take it with you.</p>
			</div>

			<div className="card">
				<h2>Plan a new trip</h2>
				<form onSubmit={create}>
					<div className="field">
						<label>Where to? Give it a name</label>
						<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Goa with the girls 🌴" required />
					</div>
					<div className="grid cols-2">
						<div className="field">
							<label>First day</label>
							<input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
						</div>
						<div className="field">
							<label>How many days?</label>
							<input type="number" min="1" max="60" value={days} onChange={(e) => setDays(e.target.value)} />
						</div>
					</div>
					<button className="btn" disabled={busy}>{busy ? "Creating…" : "🗺️ Start planning"}</button>
				</form>
			</div>

			{trips && trips.length === 0 && (
				<div className="empty-state card">
					<h3>No trips yet</h3>
					<p>Your first one is just a name and a date away ✨</p>
				</div>
			)}
			<div className="trips-list">
				{(trips || []).map((t) => (
					<div key={t.id} className="card trip-summary">
						<div className="trip-summary-main">
							<h3>{t.name}</h3>
							<p>
								{fmtRange(t.first_date, t.last_date)} · {t.day_count} day{t.day_count === 1 ? "" : "s"} · {t.place_count} place{t.place_count === 1 ? "" : "s"}
							</p>
							<div className="trip-summary-meta">
								<span className="pill-tag">{inr(t.cost.effective)} estimated</span>
								<span className="pill-tag">{t.status}</span>
							</div>
						</div>
						<div className="trip-summary-actions">
							<Link to={`/trips/${t.id}`} className="btn">Open</Link>
							<button className="btn btn-ghost" onClick={() => remove(t)}>🗑️</button>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
