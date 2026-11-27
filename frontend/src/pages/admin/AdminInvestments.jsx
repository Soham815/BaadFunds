import React, { useEffect, useState } from "react";
import { api } from "../../api.js";

const STATUS_BADGE = {
	active: "ok",
	matured: "",
	withdrawn: "warn",
	closed: "danger",
};

export default function AdminInvestments() {
	const [investments, setInvestments] = useState([]);
	const [busyId, setBusyId] = useState(null);

	useEffect(() => {
		load();
	}, []);

	function load() {
		api.getAllInvestmentsAdmin().then(setInvestments);
	}

	async function cancelPlan(inv) {
		if (
			!confirm(
				`Cancel "${inv.plan_name_snapshot}"? This stops the plan outright and clears any dues still waiting on it. It's different from a withdrawal, and can't be undone from here.`
			)
		)
			return;
		setBusyId(inv.id);
		try {
			await api.cancelInvestment(inv.id);
			load();
		} catch (err) {
			alert(err.message);
		}
		setBusyId(null);
	}

	async function deletePlan(inv) {
		const warning = inv.status === "active" ? "\n\nThis plan is still ACTIVE." : "";
		if (
			!confirm(
				`Permanently delete "${inv.plan_name_snapshot}"?\n\nThis erases the plan, every payment and withdrawal request on it, and the matching entries in her expense tracker — as if it never existed. It can't be undone. (To just stop it and keep the records, use Cancel instead.)${warning}`
			)
		)
			return;
		setBusyId(inv.id);
		try {
			await api.deleteInvestment(inv.id);
			load();
		} catch (err) {
			alert(err.message);
		}
		setBusyId(null);
	}

	return (
		<div className="card">
			<div className="admin-section-title">
				<h2>📂 Her investments</h2>
				<span className="badge">{investments.filter((i) => i.status === "active").length} active</span>
			</div>
			<p style={{ marginTop: -8 }}>
				This is a plan she's actually enrolled in — different from the plan templates in the
				Plans tab. Cancelling here stops it outright; nothing already paid in is removed. It stops
				generating new due payments, stops accepting withdrawal requests, and clears any dues still
				waiting on it. Once it's closed, she can remove it from her dashboard with the ✕. "Delete permanently" is
				different again: it erases the plan and everything on it for good.
			</p>

			{investments.length === 0 && <p className="empty-state">No investments yet.</p>}

			<div className="admin-list">
				{investments.map((inv) => (
					<div key={inv.id} className="admin-row">
						<div>
							<strong>{inv.plan_name_snapshot}</strong> · {inv.interval_type} · {inv.interest_rate}%
							<div style={{ fontSize: 13, marginTop: 4 }}>
								Invested so far: ₹{inv.moneyTrail.invested.toFixed(2)} · Worth now: ₹
								{inv.moneyTrail.currentValue.toFixed(2)}
							</div>
							<span className={`badge ${STATUS_BADGE[inv.status] || ""}`} style={{ marginTop: 6, display: "inline-block" }}>
								{inv.status}
							</span>
							{inv.archived && (
								<span style={{ marginLeft: 8, fontSize: 12, color: "var(--plum-soft)" }}>
									she removed it from her dashboard
								</span>
							)}
						</div>
						<div className="admin-row-actions">
							{inv.status === "active" && (
								<button className="btn btn-secondary" disabled={busyId === inv.id} onClick={() => cancelPlan(inv)}>
									{busyId === inv.id ? "Working…" : "Cancel this plan"}
								</button>
							)}
							<button className="btn btn-danger" disabled={busyId === inv.id} onClick={() => deletePlan(inv)}>
								🗑️ Delete permanently
							</button>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
