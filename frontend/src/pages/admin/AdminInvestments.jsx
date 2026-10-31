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
				`Cancel "${inv.plan_name_snapshot}"? This stops the plan outright — it's different from a withdrawal, and can't be undone from here.`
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

	return (
		<div className="card">
			<div className="admin-section-title">
				<h2>📂 Her investments</h2>
				<span className="badge">{investments.filter((i) => i.status === "active").length} active</span>
			</div>
			<p style={{ marginTop: -8 }}>
				This is a plan she's actually enrolled in — different from the plan templates in the
				Plans tab. Cancelling here stops it outright; nothing already paid in is removed, it just
				stops generating new due payments or accepting withdrawal requests.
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
						</div>
						{inv.status === "active" && (
							<button className="btn btn-danger" disabled={busyId === inv.id} onClick={() => cancelPlan(inv)}>
								{busyId === inv.id ? "Cancelling…" : "Cancel this plan"}
							</button>
						)}
					</div>
				))}
			</div>
		</div>
	);
}
