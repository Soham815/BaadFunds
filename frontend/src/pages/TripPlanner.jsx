import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { buildTree, annotate, annotateTrip } from "../utils/tripCosts.js";
import { collectStops, descendantCount, fmtRange, distanceTotals, statusCounts, localToday } from "../utils/tripHelpers.js";
import { computeLedger, expenseUnits, dayBudgets } from "../utils/tripLedger.js";
import { legKey, estimateLeg, routeDriving, formatDistance, formatDuration } from "../utils/geo.js";
import DayCard from "../components/DayCard.jsx";
import CostLine from "../components/CostLine.jsx";
import DateShiftPrompt from "../components/DateShiftPrompt.jsx";
import TripMap from "../components/TripMap.jsx";
import BudgetBar from "../components/BudgetBar.jsx";
import StartTripModal from "../components/StartTripModal.jsx";
import PeoplePanel from "../components/PeoplePanel.jsx";
import LedgerPanel from "../components/LedgerPanel.jsx";
import "../styles/TripPlanner.css";

export default function TripPlanner() {
	const { tripId } = useParams();
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [editingId, setEditingId] = useState(null);
	const [adding, setAdding] = useState(null); // { parentId, kind, afterId }
	const [selectedId, setSelectedId] = useState(null);
	const [shift, setShift] = useState(null); // { kind: "add" | "delete", index }
	const [showMap, setShowMap] = useState(false);
	const [routing, setRouting] = useState(false);
	const [nameDraft, setNameDraft] = useState("");
	const [panel, setPanel] = useState(null); // "start" | "people" | "ledger"

	const load = useCallback(async () => {
		try {
			const d = await api.getTrip(tripId);
			setData({ people: [], payments: [], excluded: [], transfers: [], ...d });
			setNameDraft(d.trip.name);
			setError("");
		} catch (e) {
			setError(e.message);
		}
	}, [tripId]);
	useEffect(() => {
		load();
	}, [load]);

	const model = useMemo(() => {
		if (!data) return null;
		const days = buildTree(data.items).filter((n) => n.kind === "day");
		days.forEach(annotate);
		const units = expenseUnits(days);
		const ledger = computeLedger({
			people: data.people, units, payments: data.payments, excluded: data.excluded,
			transfers: data.transfers, holderId: data.trip.kitty_holder_id,
		});
		return { days, tripCost: annotateTrip(data.trip, days), stops: collectStops(days), units, ledger, budgets: dayBudgets(days, units) };
	}, [data]);

	// Route legs are worked out once and saved, so they're not re-fetched every visit (and work offline).
	const legSig = model ? model.stops.map((s) => `${s.id}|${s.leg_key || ""}|${s.mode}|${s.lat},${s.lng}`).join(";") : "";
	useEffect(() => {
		if (!model) return;
		const stops = model.stops;
		const todo = [];
		stops.forEach((s, i) => {
			const prev = i === 0 ? null : stops[i - 1];
			const want = prev ? legKey(prev, s, s.mode) : null;
			if ((s.leg_key || null) !== want) todo.push({ s, prev, want });
		});
		if (!todo.length) return;
		let cancelled = false;
		(async () => {
			setRouting(true);
			for (const { s, prev, want } of todo) {
				if (cancelled) break;
				try {
					if (!prev) {
						await api.updateTripItem(s.id, { leg_distance_m: null, leg_duration_s: null, leg_key: null });
					} else {
						let leg;
						if (s.mode === "drive") {
							try {
								leg = await routeDriving(prev, s);
							} catch {
								leg = estimateLeg("drive", prev, s); // free routing busy or offline: a straight-line guess
							}
						} else {
							leg = estimateLeg(s.mode, prev, s);
						}
						await api.updateTripItem(s.id, { leg_distance_m: Math.round(leg.distance_m), leg_duration_s: Math.round(leg.duration_s), leg_key: want });
					}
				} catch {
					/* try again next time something changes */
				}
			}
			if (!cancelled) await load();
			setRouting(false);
		})();
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [legSig]);

	const guard = (fn) => async (...args) => {
		try {
			return await fn(...args);
		} catch (e) {
			alert(e.message);
		}
	};
	const guardOk = (fn) => async (...args) => {
		try {
			await fn(...args);
			return true;
		} catch (e) {
			alert(e.message);
			return false;
		}
	};

	const live = !!data && data.trip.status === "active";
	const ctx = {
		editingId, adding, selectedId, live,
		people: data ? data.people : [],
		hasKitty: !!(data && data.trip.kitty_holder_id),
		ledger: model ? model.ledger : null,
		paymentsFor: (id, scope) => (data ? data.payments.filter((p) => p.item_id === id && p.scope === scope) : []),
		excludedFor: (id, scope) => (data ? data.excluded.filter((e) => e.item_id === id && e.scope === scope) : []),
		onSelect: setSelectedId,
		startEdit: (id) => {
			setAdding(null);
			setEditingId(id);
		},
		cancelEdit: () => setEditingId(null),
		startAdd: (parentId, kind, afterId) => {
			setEditingId(null);
			setAdding({ parentId, kind, afterId });
		},
		cancelAdd: () => setAdding(null),
		submitAdd: async (values) => {
			await api.addTripItem(tripId, { ...values, parent_id: adding.parentId, kind: adding.kind, insert_after_id: adding.afterId || undefined });
			setAdding(null);
			await load();
		},
		submitEdit: async (id, values) => {
			await api.updateTripItem(id, values);
			setEditingId(null);
			await load();
		},
		patch: guard(async (id, fields) => {
			await api.updateTripItem(id, fields);
			await load();
		}),
		setStatus: guard(async (node, status) => {
			await api.updateTripItem(node.id, { status });
			await load();
		}),
		savePayments: async (id, scope, payments, excluded) => {
			await api.setItemPayments(id, { scope, payments, excluded });
			await load();
		},
		remove: guard(async (node) => {
			const n = descendantCount(node);
			if (!confirm(`Delete "${node.title}"${n ? ` and the ${n} thing${n > 1 ? "s" : ""} planned inside it` : ""}?`)) return;
			await api.deleteTripItem(node.id);
			await load();
		}),
		move: guard(async (node, direction) => {
			await api.moveTripItem(node.id, direction);
			await load();
		}),
		askAddDay: (index) => setShift({ kind: "add", index }),
		askDeleteDay: (index) => setShift({ kind: "delete", index }),
	};

	const patchTrip = guard(async (fields) => {
		await api.updateTrip(tripId, fields);
		await load();
	});

	const peopleActions = {
		addPerson: guardOk(async (name) => { await api.addTripPerson(tripId, name); await load(); }),
		renamePerson: guardOk(async (id, name) => { await api.renameTripPerson(id, name); await load(); }),
		deletePerson: async (p) => {
			if (!confirm(`Remove ${p.name} from the trip?`)) return;
			try { await api.deleteTripPerson(p.id); await load(); } catch (e) { alert(e.message); }
		},
		setHolder: guardOk(async (id) => { await api.updateTrip(tripId, { kitty_holder_id: id }); await load(); }),
		addTransfer: guardOk(async (payload) => { await api.addTripTransfer(tripId, payload); await load(); }),
		updateTransfer: guardOk(async (id, fields) => { await api.updateTripTransfer(id, fields); await load(); }),
		deleteTransfer: guardOk(async (id) => { await api.deleteTripTransfer(id); await load(); }),
	};
	const settle = async (from, to, amount) => {
		const name = (id) => data.people.find((p) => p.id === id)?.name;
		if (!confirm(`Record that ${name(from)} paid ${name(to)} ₹${amount}?`)) return;
		try {
			await api.addTripTransfer(tripId, { kind: "settlement", from_person_id: from, to_person_id: to, amount });
			await load();
		} catch (e) {
			alert(e.message);
		}
	};

	async function confirmShift(mode) {
		try {
			if (shift.kind === "add") await api.addTripDay(tripId, { insert_index: shift.index, mode });
			else await api.deleteTripDay(tripId, model.days[shift.index].id, mode);
			setShift(null);
			await load();
		} catch (e) {
			alert(e.message);
		}
	}

	const addDayAtEnd = guard(async () => {
		await api.addTripDay(tripId, { insert_index: model.days.length, mode: "upcoming" }); // nothing after it, so nothing shifts
		await load();
	});

	const recalcRoutes = guard(async () => {
		for (const s of model.stops) if (s.leg_key) await api.updateTripItem(s.id, { leg_key: null });
		await load();
	});

	if (error) return <div className="card empty-state"><h3>Couldn't open this trip</h3><p>{error}</p><Link to="/trips" className="btn">← All trips</Link></div>;
	if (!model) return <p className="empty-state">Packing the bags… 🧳</p>;

	const { trip } = data;
	const dates = model.days.map((d) => d.date).filter(Boolean).sort();
	const unpinned = data.items.filter((i) => (i.kind === "place" || i.kind === "subplace") && (i.lat === null || i.lat === undefined)).length;
	const legs = {};
	model.stops.forEach((s, i) => {
		if (i === 0 || s.leg_distance_m === null || s.leg_distance_m === undefined) return;
		const d = (legs[s.day] ||= { day: s.day, m: 0, s: 0 });
		d.m += Number(s.leg_distance_m);
		d.s += Number(s.leg_duration_s || 0);
	});
	const dist = distanceTotals(model.stops, model.days);
	const counts = statusCounts(model.days);
	const today = localToday();

	return (
		<div className="planner">
			<div className="card planner-head">
				<Link to="/trips" className="planner-back">← All trips</Link>
				<input
					className="planner-name"
					value={nameDraft}
					onChange={(e) => setNameDraft(e.target.value)}
					onBlur={() => nameDraft.trim() && nameDraft.trim() !== trip.name && patchTrip({ name: nameDraft.trim() })}
					aria-label="Trip name"
				/>
				<div className="planner-meta">
					<label>
						Starts
						<input type="date" value={trip.start_date} onChange={(e) => e.target.value && patchTrip({ start_date: e.target.value })} />
					</label>
					<span className="pill-tag">{fmtRange(dates[0] || trip.start_date, dates[dates.length - 1] || trip.start_date)} · {model.days.length} day{model.days.length === 1 ? "" : "s"}</span>
					{live ? <span className="planner-live-pill">🟢 Live</span> : <span className="pill-tag">{trip.status}</span>}
				</div>
				<CostLine cost={model.tripCost} note={trip.cost_note} editable onPatch={patchTrip} />
				<div className="planner-actions">
					{trip.status === "planning" && <button className="btn" onClick={() => setPanel("start")}>▶️ Start the trip</button>}
					{live && <button className="btn btn-secondary" onClick={() => setPanel("people")}>👥 People & kitty</button>}
					{live && <button className="btn btn-secondary" onClick={() => setPanel("ledger")}>📒 Ledger</button>}
				</div>
			</div>

			{live && (
				<div className="card planner-progress">
					<div className="counts">
						<span>✅ {counts.done} done</span>
						<span>⏭️ {counts.missed} missed</span>
						<span>⏳ {counts.pending} to go</span>
						{counts.extra > 0 && <span>✨ {counts.extra} off-plan</span>}
					</div>
					<BudgetBar label="Trip" estimate={model.tripCost.effective} spent={model.ledger.totals.spent} />
				</div>
			)}

			<button className="btn btn-secondary planner-map-toggle" onClick={() => setShowMap((v) => !v)}>
				{showMap ? "📋 Show the plan" : "🗺️ Show the map"}
			</button>

			<div className={`planner-layout ${showMap ? "map-open" : ""}`}>
				<div className="planner-days">
					{model.days.map((d, i) => (
						<DayCard key={d.id} day={d} index={i} dayCount={model.days.length} ctx={ctx} budget={model.budgets[i]} isToday={live && d.date === today} />
					))}
					<button className="btn btn-secondary" onClick={addDayAtEnd}>➕ Add a day at the end</button>
				</div>

				<aside className="planner-side">
					<TripMap stops={model.stops} selectedId={selectedId} onSelect={setSelectedId} />
					<div className="card planner-legs">
						<h4>🛣️ Getting around {routing && <small>(working out routes…)</small>}</h4>
						{dist.totalM > 0 ? (
							<>
								<div className="planner-total">
									<div><strong>{formatDistance(dist.totalM)}</strong><span>total distance</span></div>
									<div><strong>{formatDuration(dist.totalS)}</strong><span>on the move</span></div>
								</div>
								{dist.linkM > 0 && <p className="planner-breakdown">{formatDistance(dist.legM)} between stops + {formatDistance(dist.linkM)} travelling between days</p>}
								{live && (
									<div className="planner-covered">
										Covered so far: <strong>{formatDistance(dist.coveredM)}</strong> of {formatDistance(dist.legM)}
										<div className="track"><div className="fill" style={{ width: `${dist.legM ? Math.min(100, Math.round((dist.coveredM / dist.legM) * 100)) : 0}%` }} /></div>
									</div>
								)}
							</>
						) : (
							<p>Pin two or more places and the total distance and time appear here.</p>
						)}
						{Object.values(legs).map((l) => (
							<div key={l.day} className="planner-leg-row">
								<span>Day {l.day}</span>
								<span>{formatDistance(l.m)} · {formatDuration(l.s)}</span>
							</div>
						))}
						{unpinned > 0 && <p className="planner-unpinned">{unpinned} place{unpinned > 1 ? "s aren't" : " isn't"} pinned yet — add them with the search box to see them on the map.</p>}
						{model.stops.length > 1 && (
							<button className="btn btn-ghost btn-small" onClick={recalcRoutes}>🔄 Recalculate routes</button>
						)}
						<p className="planner-credit">Map © OpenStreetMap contributors. Distances are driving routes where available, otherwise rough estimates (marked with ~).</p>
					</div>
				</aside>
			</div>

			{shift && (
				<DateShiftPrompt
					kind={shift.kind}
					days={model.days.map((d) => ({ id: d.id, date: d.date }))}
					index={shift.index}
					onConfirm={confirmShift}
					onCancel={() => setShift(null)}
				/>
			)}
			{panel === "start" && (
				<StartTripModal
					tripName={trip.name}
					onCancel={() => setPanel(null)}
					onStart={async (names) => { await api.startTrip(tripId, names); setPanel(null); await load(); }}
				/>
			)}
			{panel === "people" && <PeoplePanel trip={trip} people={data.people} transfers={data.transfers} ledger={model.ledger} actions={peopleActions} onClose={() => setPanel(null)} />}
			{panel === "ledger" && (
				<LedgerPanel
					trip={trip} days={model.days} people={data.people} ledger={model.ledger} budgets={model.budgets}
					tripCost={model.tripCost} actions={{ settle }} onClose={() => setPanel(null)}
				/>
			)}
		</div>
	);
}
