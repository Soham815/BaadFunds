import React from "react";
import { budgetStatus } from "../utils/tripLedger.js";
import { inr } from "../utils/tripHelpers.js";
import "../styles/BudgetBar.css";

/** how a day (or the trip) is doing against what you estimated, with a nudge when it gets tight */
export default function BudgetBar({ label, estimate, spent }) {
	const st = budgetStatus(estimate, spent);
	if (st.level === "none" && !(spent > 0)) return null;
	let text;
	if (st.level === "over") text = `🚨 ${label}: over the estimate by ${inr(st.over)} — spend wisely!`;
	else if (st.level === "near") text = `⚠️ ${label}: getting close — only ${inr(st.left)} left of ${inr(estimate)}.`;
	else if (st.level === "ok") text = `${label}: ${inr(spent)} spent · ${inr(st.left)} left of ${inr(estimate)}`;
	else text = `${label}: ${inr(spent)} spent (no estimate to compare with)`;
	return (
		<div className={`budget-bar level-${st.level}`}>
			<p>{text}</p>
			{st.level !== "none" && (
				<div className="budget-track">
					<div className="budget-fill" style={{ width: `${Math.min(100, Math.round(st.ratio * 100))}%` }} />
				</div>
			)}
		</div>
	);
}
