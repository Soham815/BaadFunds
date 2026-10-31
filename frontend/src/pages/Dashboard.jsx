import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import "../styles/Dashboard.css";

export default function Dashboard() {
	const [investments, setInvestments] = useState([]);
	const [details, setDetails] = useState({});
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		load();
	}, []);

	async function load() {
		setLoading(true);
		try {
			const list = await api.getInvestments();
			setInvestments(list);
			const pairs = await Promise.all(
				list.map(async (inv) => [inv.id, await api.getInvestment(inv.id)])
			);
			setDetails(Object.fromEntries(pairs));
		} catch (e) {
			console.error(e);
		}
		setLoading(false);
	}

	const totals = Object.values(details).reduce(
		(acc, d) => {
			acc.invested += d.moneyTrail?.invested || 0;
			acc.current += d.moneyTrail?.currentValue || 0;
			return acc;
		},
		{ invested: 0, current: 0 }
	);

	return (
		<div className="dashboard">
			<section className="dashboard-hero card">
				<div>
					<span className="pill-tag">🌸 Hiii Baad!</span>
					<h1>Your money garden</h1>
					<p>
						Here's everything you've planted so far — what you put in, and how it's
						grown. Fixed 8% a year, no scary surprises.
					</p>
				</div>
				<div className="dashboard-hero-stats">
					<div className="stat-blob">
						<span className="stat-label">You've invested</span>
						<span className="stat-value">₹{totals.invested.toFixed(2)}</span>
					</div>
					<div className="stat-blob stat-blob-mint">
						<span className="stat-label">Worth right now</span>
						<span className="stat-value">₹{totals.current.toFixed(2)}</span>
					</div>
				</div>
			</section>

			{loading && <p className="empty-state">Watering your plants… 🌱</p>}

			{!loading && investments.length === 0 && (
				<div className="empty-state card">
					<h3>No plans yet!</h3>
					<p>Let's plant your first seed. It only takes a minute.</p>
					<Link to="/plans" className="btn">
						🌱 See plans
					</Link>
				</div>
			)}

			<div className="grid cols-2">
				{investments.map((inv) => (
					<InvestmentCard key={inv.id} investment={inv} detail={details[inv.id]} onChange={load} />
				))}
			</div>

			{investments.length > 0 && (
				<div className="dashboard-cta">
					<Link to="/plans" className="btn btn-secondary">
						➕ Start another plan
					</Link>
				</div>
			)}
		</div>
	);
}

function InvestmentCard({ investment, detail, onChange }) {
	const [busy, setBusy] = useState(false);
	const [showWithdrawForm, setShowWithdrawForm] = useState(false);
	const [withdrawAmount, setWithdrawAmount] = useState("");
	if (!detail) return null;
	const { moneyTrail, payments, unpaidPenalties } = detail;

	const isClosed = investment.status === "closed" || investment.status === "withdrawn";
	// a closed plan has nothing left to pay
	const nextDue = isClosed
		? undefined
		: (payments || []).find((p) => p.status === "pending" || p.status === "attempted");

	async function dismissPlan() {
		if (!confirm("Remove this closed plan from your dashboard? Its history stays saved with Soham.")) return;
		try {
			await api.archiveInvestment(investment.id);
			onChange();
		} catch (e) {
			alert(e.message);
		}
	}
	const isMature = new Date() >= new Date(investment.maturity_date);

	async function submitWithdrawal(e) {
		e.preventDefault();
		const amount = Number(withdrawAmount);
		if (!amount || amount <= 0) return;
		setBusy(true);
		try {
			await api.requestWithdrawal(investment.id, amount);
			alert(
				isMature
					? `Withdrawal of ₹${amount} requested! Soham will approve it soon. 🎉`
					: `Withdrawal of ₹${amount} requested — heads up, this is before maturity so a small charge (2 steamed momos 🥟) applies.`
			);
			setShowWithdrawForm(false);
			setWithdrawAmount("");
			onChange();
		} catch (e) {
			alert(e.message);
		}
		setBusy(false);
	}

	return (
		<div className="card investment-card">
			<div className="investment-card-head">
				<h3>{investment.plan_name_snapshot}</h3>
				<span className="pill-tag">{investment.interval_type}</span>
				{isClosed && (
					<button
						className="investment-dismiss-btn"
						onClick={dismissPlan}
						title="Remove this closed plan from my dashboard"
						aria-label="Remove this closed plan"
					>
						✕
					</button>
				)}
			</div>
			<p className="investment-status">
				Status: <strong>{investment.status}</strong> · Matures{" "}
				{new Date(investment.maturity_date).toLocaleDateString()}
			</p>

			<div className="investment-numbers">
				<div>
					<span className="mini-label">Invested</span>
					<span className="mini-value">₹{moneyTrail.invested.toFixed(2)}</span>
				</div>
				<div>
					<span className="mini-label">Now worth</span>
					<span className="mini-value highlight">₹{moneyTrail.currentValue.toFixed(2)}</span>
				</div>
				<div>
					<span className="mini-label">Interest earned</span>
					<span className="mini-value">+₹{moneyTrail.interestEarned.toFixed(2)}</span>
				</div>
				<div>
					<span className="mini-label">Fixed rate</span>
					<span className="mini-value">{investment.interest_rate}% / yr</span>
				</div>
			</div>

			{unpaidPenalties?.length > 0 && (
				<div className="penalty-banner">
					🍔 {unpaidPenalties.length} unpaid penalty(ies) — {unpaidPenalties[0].penalty_units}{" "}
					{unpaidPenalties[0].penalty_item} owed for being late!
				</div>
			)}

			{nextDue && (
				<Link to={`/pay/${nextDue.id}`} className="btn btn-mint" style={{ marginTop: 12 }}>
					💰 Pay ₹{nextDue.amount} — due {new Date(nextDue.due_date).toLocaleDateString()}
				</Link>
			)}

			{investment.status === "active" && !showWithdrawForm && (
				<button className="btn btn-ghost" onClick={() => setShowWithdrawForm(true)}>
					Request withdrawal {isMature ? "" : "(early — charge applies)"}
				</button>
			)}

			{investment.status === "active" && showWithdrawForm && (
				<form className="investment-withdraw-form" onSubmit={submitWithdrawal}>
					<div className="field">
						<label>How much do you want to withdraw?</label>
						<input
							type="number"
							min="1"
							max={moneyTrail.currentValue}
							step="0.01"
							value={withdrawAmount}
							onChange={(e) => setWithdrawAmount(e.target.value)}
							placeholder={`Up to ₹${moneyTrail.currentValue.toFixed(2)}`}
							autoFocus
							required
						/>
						<small style={{ color: "var(--plum-soft)" }}>
							Up to ₹{moneyTrail.currentValue.toFixed(2)} available in this plan right now.
						</small>
					</div>
					<div className="investment-withdraw-actions">
						<button className="btn btn-mint" disabled={busy}>
							{busy ? "Requesting…" : "Submit request"}
						</button>
						<button
							type="button"
							className="btn btn-ghost"
							onClick={() => {
								setShowWithdrawForm(false);
								setWithdrawAmount("");
							}}
						>
							Cancel
						</button>
					</div>
				</form>
			)}
		</div>
	);
}
