import React, { useEffect, useState } from "react";
import { api } from "../../api.js";
import { baadWhatsAppLink, penaltyReminderMessage } from "../../utils/whatsapp.js";

const UNPAID_PREVIEW = 6; // unpaid due dates shown before "show all"
const APPROVED_PREVIEW = 8;

function todayIso() {
	return new Date().toISOString().slice(0, 10);
}

export default function AdminApprovals() {
	const [pending, setPending] = useState([]); // attempted + unpaid
	const [approved, setApproved] = useState([]);
	const [penalties, setPenalties] = useState([]);
	const [busyId, setBusyId] = useState(null);
	const [showAllUnpaid, setShowAllUnpaid] = useState(false);
	const [showAllApproved, setShowAllApproved] = useState(false);

	useEffect(() => {
		load();
	}, []);

	function load() {
		api.getPendingPayments().then(setPending);
		api.getApprovedPayments().then(setApproved);
		api.getUnpaidPenalties().then(setPenalties);
	}

	// runs one action with a busy marker, an error alert, and a refresh
	async function run(id, action) {
		setBusyId(id);
		try {
			await action();
			load();
		} catch (e) {
			alert(e.message);
		}
		setBusyId(null);
	}

	const approve = (id) => run(id, () => api.approvePayment(id));
	const reject = (id) => run(id, () => api.rejectPayment(id));

	function deleteRequest(p) {
		if (!confirm("Delete this payment request? It won't come back, and any penalty on it goes with it.")) return;
		run(p.id, () => api.deletePayment(p.id));
	}

	function revert(p) {
		if (
			!confirm(
				`Revert this approval?\n\n₹${p.amount} comes back out of the fund, the matching entry is removed from her expense tracker, and the payment goes back to unpaid.`
			)
		)
			return;
		run(p.id, () => api.revertPayment(p.id));
	}

	async function deleteOverdue(count) {
		if (
			!confirm(
				`Delete all ${count} overdue unpaid due dates?\n\nThis clears the pile-up (and any penalties on them). Today's due date and anything she's marked as paid are left alone.`
			)
		)
			return;
		try {
			const { deleted } = await api.cancelOverdueUnpaid();
			alert(`Deleted ${deleted} overdue due date${deleted === 1 ? "" : "s"}.`);
			load();
		} catch (e) {
			alert(e.message);
		}
	}

	async function markPenaltyPaid(id, paid) {
		await api.setPenaltyPaid(id, paid);
		load();
	}

	function deletePenalty(p) {
		if (!confirm("Delete this penalty? She won't owe it any more.")) return;
		run(p.id, () => api.waivePenalty(p.id));
	}

	async function deleteAllPenalties() {
		if (!confirm(`Delete all ${penalties.length} unpaid penalties? She won't owe any of them.`)) return;
		try {
			const { deleted } = await api.waiveAllPenalties();
			alert(`Deleted ${deleted} penalt${deleted === 1 ? "y" : "ies"}.`);
			load();
		} catch (e) {
			alert(e.message);
		}
	}

	function remindPenalty(p) {
		window.open(baadWhatsAppLink(penaltyReminderMessage(p)), "_blank");
	}

	const [backfilling, setBackfilling] = useState(false);
	async function backfillExpenses() {
		setBackfilling(true);
		try {
			const { backfilled } = await api.backfillInvestmentExpenses();
			alert(
				backfilled > 0
					? `Added ${backfilled} past investment payment(s) to the expense tracker!`
					: "Nothing to backfill — the expense tracker is already up to date."
			);
		} catch (e) {
			alert(e.message);
		}
		setBackfilling(false);
	}

	const today = todayIso();
	const attempted = pending.filter((p) => p.status === "attempted");
	const unpaid = pending.filter((p) => p.status === "pending");
	const overdueUnpaid = unpaid.filter((p) => p.due_date < today);
	const visibleUnpaid = showAllUnpaid ? unpaid : unpaid.slice(0, UNPAID_PREVIEW);
	const visibleApproved = showAllApproved ? approved : approved.slice(0, APPROVED_PREVIEW);

	return (
		<div>
			{/* ---- she says she's paid: these need a yes/no from you ---- */}
			<div className="card">
				<div className="admin-section-title">
					<h2>Payments waiting for you</h2>
					<span className="badge">{attempted.length}</span>
				</div>
				<p style={{ marginTop: -8 }}>Ones she has marked as paid (UPI or cash) and is waiting for you to confirm.</p>

				{attempted.length === 0 && <p className="empty-state">Nothing waiting for approval 🎉</p>}

				<div className="admin-list">
					{attempted.map((p) => (
						<div key={p.id} className="admin-row">
							<div>
								<strong>₹{p.amount}</strong> — {p.investments?.plan_name_snapshot || "Plan"} · due{" "}
								{new Date(p.due_date).toLocaleDateString()}
								<div>
									<span className="badge ok">attempted via {p.method}</span>
									{p.is_penalty && <span className="badge danger" style={{ marginLeft: 6 }}>🍔 late</span>}
								</div>
							</div>
							<div className="admin-row-actions">
								<button className="btn btn-mint" disabled={busyId === p.id} onClick={() => approve(p.id)}>
									✅ Approve
								</button>
								<button className="btn btn-ghost" disabled={busyId === p.id} onClick={() => reject(p.id)}>
									Reject
								</button>
								<button className="btn btn-ghost" disabled={busyId === p.id} onClick={() => deleteRequest(p)}>
									🗑️ Delete
								</button>
							</div>
						</div>
					))}
				</div>
			</div>

			{/* ---- due dates nobody has paid: generated from each plan's schedule ---- */}
			<div className="card" style={{ marginTop: 20 }}>
				<div className="admin-section-title">
					<h2>Unpaid due dates</h2>
					<span className="badge warn">{unpaid.length}</span>
				</div>
				<p style={{ marginTop: -8 }}>
					These aren't payment attempts — they're created automatically from each plan's schedule and stay here
					until she pays them or you delete them.
				</p>

				{overdueUnpaid.length > 0 && (
					<button
						className="btn btn-secondary"
						style={{ marginBottom: 14 }}
						onClick={() => deleteOverdue(overdueUnpaid.length)}
					>
						🗑️ Delete all {overdueUnpaid.length} overdue
					</button>
				)}

				{unpaid.length === 0 && <p className="empty-state">No unpaid due dates.</p>}

				<div className="admin-list">
					{visibleUnpaid.map((p) => (
						<div key={p.id} className="admin-row">
							<div>
								<strong>₹{p.amount}</strong> — {p.investments?.plan_name_snapshot || "Plan"} · due{" "}
								{new Date(p.due_date).toLocaleDateString()}
								<div>
									{p.due_date < today ? (
										<span className="badge danger">overdue</span>
									) : (
										<span className="badge warn">due today</span>
									)}
									{p.is_penalty && p.penalty_units > 0 && (
										<span className="badge danger" style={{ marginLeft: 6 }}>🍔 penalty</span>
									)}
								</div>
							</div>
							<div className="admin-row-actions">
								<button className="btn btn-mint" disabled={busyId === p.id} onClick={() => approve(p.id)}>
									✅ Approve (received)
								</button>
								<button className="btn btn-ghost" disabled={busyId === p.id} onClick={() => deleteRequest(p)}>
									🗑️ Delete
								</button>
							</div>
						</div>
					))}
				</div>

				{unpaid.length > UNPAID_PREVIEW && (
					<button className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => setShowAllUnpaid((v) => !v)}>
						{showAllUnpaid ? "▲ Show fewer" : `▼ Show all ${unpaid.length}`}
					</button>
				)}
			</div>

			{/* ---- undo a mistaken approval ---- */}
			<div className="card" style={{ marginTop: 20 }}>
				<div className="admin-section-title">
					<h2>✅ Approved payments</h2>
					<span className="badge ok">{approved.length}</span>
				</div>
				<p style={{ marginTop: -8 }}>
					Approved one by mistake? Revert it — the amount comes back out of the fund and out of her expense tracker.
				</p>

				{approved.length === 0 && <p className="empty-state">Nothing approved yet.</p>}

				<div className="admin-list">
					{visibleApproved.map((p) => (
						<div key={p.id} className="admin-row">
							<div>
								<strong>₹{p.amount}</strong> — {p.investments?.plan_name_snapshot || "Plan"} · due{" "}
								{new Date(p.due_date).toLocaleDateString()}
								<div style={{ fontSize: 12, color: "var(--plum-soft)" }}>
									approved {p.approved_at ? new Date(p.approved_at).toLocaleString() : ""}
								</div>
							</div>
							<button className="btn btn-secondary" disabled={busyId === p.id} onClick={() => revert(p)}>
								↩️ Revert
							</button>
						</div>
					))}
				</div>

				{approved.length > APPROVED_PREVIEW && (
					<button className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => setShowAllApproved((v) => !v)}>
						{showAllApproved ? "▲ Show fewer" : `▼ Show all ${approved.length}`}
					</button>
				)}
			</div>

			{/* ---- penalties ---- */}
			<div className="card" style={{ marginTop: 20 }}>
				<div className="admin-section-title">
					<h2>🍔 Unpaid penalties</h2>
					<span className="badge danger">{penalties.length}</span>
				</div>
				{penalties.length > 1 && (
					<button className="btn btn-secondary" style={{ marginBottom: 14 }} onClick={deleteAllPenalties}>
						🗑️ Delete all {penalties.length}
					</button>
				)}
				{penalties.length === 0 && <p className="empty-state">No penalties owed right now.</p>}
				<div className="admin-list">
					{penalties.map((p) => (
						<div key={p.id} className="admin-row">
							<div>
								{p.penalty_units} {p.penalty_item} owed — {p.investments?.plan_name_snapshot} (payment due{" "}
								{new Date(p.due_date).toLocaleDateString()})
							</div>
							<div className="admin-row-actions">
								<button className="btn btn-mint" onClick={() => remindPenalty(p)}>
									💌 Remind on WhatsApp
								</button>
								<button className="btn btn-secondary" onClick={() => markPenaltyPaid(p.id, true)}>
									Mark as paid
								</button>
								<button className="btn btn-ghost" disabled={busyId === p.id} onClick={() => deletePenalty(p)}>
									🗑️ Delete
								</button>
							</div>
						</div>
					))}
				</div>
			</div>

			<div className="card" style={{ marginTop: 20 }}>
				<div className="admin-section-title">
					<h2>💸 Expense tracker sync</h2>
				</div>
				<p>
					Approved investment payments are logged into Baad's expense tracker automatically going forward. If
					you're setting this up on an older account, run this once to backfill everything approved before this
					feature existed.
				</p>
				<button className="btn btn-secondary" disabled={backfilling} onClick={backfillExpenses}>
					{backfilling ? "Backfilling…" : "🔄 Backfill past investment payments"}
				</button>
			</div>
		</div>
	);
}
