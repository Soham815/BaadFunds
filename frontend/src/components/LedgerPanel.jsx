import React from "react";
import BudgetBar from "./BudgetBar.jsx";
import { inr, fmtDate, fmtDateTime, localToday } from "../utils/tripHelpers.js";
import { budgetStatus } from "../utils/tripLedger.js";
import "../styles/TripModal.css";
import "../styles/TripShared.css";

/** the running ledger: everything in retractable sections so it stays readable as it grows */
export default function LedgerPanel({ trip, days, people, ledger, budgets, tripCost, actions, onClose }) {
	const nameOf = (id) => people.find((p) => p.id === id)?.name || "?";
	const spent = ledger.totals.spent;
	const estimate = tripCost.effective;
	const today = localToday();
	const todayIdx = days.findIndex((d) => d.date === today);
	const tripSt = budgetStatus(estimate, spent);
	const holder = people.find((p) => p.id === trip.kitty_holder_id);

	return (
		<div className="tm-overlay drawer">
			<div className="tm-modal">
				<button className="tm-close" onClick={onClose} aria-label="Close">✕</button>
				<h2>📒 Ledger</h2>

				<details className="tm-section" open>
					<summary>Overview</summary>
					<div className="tm-body">
						<div className="tm-row"><span className="grow">Spent so far</span><strong>{inr(spent)}</strong></div>
						<div className="tm-row"><span className="grow">Trip estimate</span><strong>{estimate > 0 ? inr(estimate) : "—"}</strong></div>
						<div className="tm-row"><span className="grow">Budget left (whole trip)</span><strong className={tripSt.level === "over" ? "tm-bad" : ""}>{estimate > 0 ? inr(Math.max(0, estimate - spent)) : "—"}</strong></div>
						<div className="tm-row"><span className="grow">Over-spent</span><strong className={tripSt.level === "over" ? "tm-bad" : ""}>{tripSt.level === "over" ? inr(tripSt.over) : inr(0)}</strong></div>
						{todayIdx >= 0 && budgets[todayIdx].estimate > 0 && (
							<div className="tm-row"><span className="grow">Budget left today</span><strong>{inr(Math.max(0, budgets[todayIdx].estimate - budgets[todayIdx].spent))}</strong></div>
						)}
						{holder && <div className="tm-row"><span className="grow">🐷 In the kitty ({holder.name})</span><strong>{inr(ledger.kitty.cash)}</strong></div>}
						<BudgetBar label="Trip" estimate={estimate} spent={spent} />
						{ledger.warnings.map((w, i) => <div key={i} className="tm-warn">{w.text}</div>)}
					</div>
				</details>

				<details className="tm-section" open>
					<summary>Who owes whom</summary>
					<div className="tm-body">
						{ledger.debts.length === 0 && <span className="tm-muted">{spent > 0 ? "All square 🎉" : "Nothing to settle yet."}</span>}
						{ledger.debts.map((d, i) => (
							<div className="tm-row" key={i}>
								<span className="grow"><strong>{nameOf(d.from)}</strong> owes <strong>{nameOf(d.to)}</strong> {inr(d.amount)}</span>
								<button className="btn btn-ghost btn-small" onClick={() => actions.settle(d.from, d.to, d.amount)}>Mark paid</button>
							</div>
						))}
					</div>
				</details>

				<details className="tm-section">
					<summary>People ({people.length})</summary>
					<div className="tm-body">
						{ledger.persons.map((p) => {
							const paidFor = ledger.units.flatMap((u) => u.payments.filter((x) => x.person_id === p.id && !x.from_kitty).map((x) => ({ title: u.title, amount: x.amount })));
							return (
								<details key={p.id} className="tm-section">
									<summary>
										<span>{p.name}{p.isHolder ? " 🐷" : ""}</span>
										<span className={p.balance < -0.005 ? "tm-bad" : p.balance > 0.005 ? "tm-good" : ""}>
											{p.balance > 0.005 ? `is owed ${inr(p.balance)}` : p.balance < -0.005 ? `owes ${inr(-p.balance)}` : "square"}
										</span>
									</summary>
									<div className="tm-body">
										<div className="tm-row"><span className="grow">Put into the kitty</span><strong>{inr(p.contributed)}</strong></div>
										<div className="tm-row"><span className="grow">Paid out of pocket</span><strong>{inr(p.paidDirect)}</strong></div>
										<div className="tm-row"><span className="grow">Their share of everything</span><strong>{inr(p.share)}</strong></div>
										{paidFor.length > 0 && <span className="tm-muted">Paid for: {paidFor.map((x) => `${x.title} ${inr(x.amount)}`).join(" · ")}</span>}
									</div>
								</details>
							);
						})}
					</div>
				</details>

				<details className="tm-section">
					<summary>Day by day</summary>
					<div className="tm-body">
						{days.map((d, i) => {
							const rows = ledger.units.filter((u) => u.dayIndex === i);
							return (
								<details key={d.id} className="tm-section">
									<summary>
										<span>Day {i + 1} · {fmtDate(d.date)}</span>
										<span>{inr(budgets[i].spent)}{budgets[i].estimate > 0 ? ` of ${inr(budgets[i].estimate)}` : ""}</span>
									</summary>
									<div className="tm-body">
										<BudgetBar label={`Day ${i + 1}`} estimate={budgets[i].estimate} spent={budgets[i].spent} />
										{rows.length === 0 && <span className="tm-muted">Nothing spent yet.</span>}
										{rows.map((u) => {
											const out = people.filter((p) => !u.involved.includes(p.id)).map((p) => p.name);
											return (
												<div key={u.key} className="tm-row">
													<span className="grow">
														<strong>{u.title}</strong> {inr(u.cost)}
														<div className="tm-muted">
															{u.payments.length ? "Paid by " + u.payments.map((p) => `${p.from_kitty ? "🐷 kitty" : nameOf(p.person_id)} ${inr(p.amount)}`).join(", ") : "No payer recorded yet"}
															{out.length ? ` · not involved: ${out.join(", ")}` : ""}
															{u.occurredAt ? ` · ${fmtDateTime(u.occurredAt)}` : ""}
														</div>
													</span>
												</div>
											);
										})}
									</div>
								</details>
							);
						})}
					</div>
				</details>
				<p className="tm-muted">To change who paid for something, open it in the plan and tap "Who paid?". Kitty entries and settling are under 👥 People & kitty.</p>
			</div>
		</div>
	);
}
