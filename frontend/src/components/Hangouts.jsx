import React, { useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { api } from "../api.js";
import BrushCheckbox from "../components/BrushCheckbox.jsx";
import CollageMaker from "../components/CollageMaker.jsx";
import CollapsibleList from "../components/CollapsibleList.jsx";
import UncheckConfirm from "../components/UncheckConfirm.jsx";
import HangoutForm from "../components/HangoutForm.jsx";
import { typeLabel, typeColor, hangoutCongratsMessage, TIMEFRAME_GROUPS } from "../utils/hangouts.js";
import "../styles/Hangouts.css";
import "../styles/ItemActions.css";
import "../styles/CompletedSection.css";

function fireConfetti() {
	confetti({
		particleCount: 110,
		spread: 85,
		origin: { y: 0.6 },
		colors: ["#ff7a9e", "#ffc2de", "#bdf3d4", "#ffe08a", "#e7dbff"],
	});
}

function groupMeta(timeframe) {
	return TIMEFRAME_GROUPS.find((g) => g.value === timeframe) || TIMEFRAME_GROUPS[4];
}

export default function Hangouts() {
	const [hangouts, setHangouts] = useState([]);

	// completion flow
	const [animatingId, setAnimatingId] = useState(null);
	const [congrats, setCongrats] = useState(null);
	const [feedbackTarget, setFeedbackTarget] = useState(null);
	const [feedbackText, setFeedbackText] = useState("");
	const [feedbackCost, setFeedbackCost] = useState("");
	const [savingFeedback, setSavingFeedback] = useState(false);
	const [editingDetails, setEditingDetails] = useState(false);
	const [showReopenConfirm, setShowReopenConfirm] = useState(false);

	// inline editing (active hangouts)
	const [editingId, setEditingId] = useState(null);

	useEffect(() => {
		load();
	}, []);

	function load() {
		api.getHangouts().then(setHangouts);
	}

	async function handleAdd(values) {
		await api.createHangout(values);
		load();
	}

	async function beginComplete(hangout) {
		if (animatingId) return;
		setAnimatingId(hangout.id);
		try {
			const [updated] = await Promise.all([
				api.completeHangout(hangout.id, true),
				new Promise((resolve) => setTimeout(resolve, 550)),
			]);
			fireConfetti();
			setCongrats(updated);
		} catch (err) {
			alert(err.message);
			setAnimatingId(null);
		}
	}

	function closeCongratsAndOpenFeedback() {
		const target = congrats;
		setCongrats(null);
		setAnimatingId(null);
		load();
		openFeedback(target);
	}

	function openFeedback(hangout) {
		setFeedbackTarget(hangout);
		setFeedbackText(hangout.feedback_text || "");
		setFeedbackCost(hangout.feedback_cost ?? "");
		setEditingDetails(false);
	}

	function closeFeedback() {
		setFeedbackTarget(null);
		setEditingDetails(false);
		load();
	}

	async function submitFeedback(e) {
		e.preventDefault();
		setSavingFeedback(true);
		try {
			await api.saveHangoutFeedback(feedbackTarget.id, {
				feedback_text: feedbackText,
				feedback_cost: feedbackCost === "" ? null : Number(feedbackCost),
			});
			closeFeedback();
		} catch (err) {
			alert(err.message);
		}
		setSavingFeedback(false);
	}

	async function reopenHangout() {
		await api.completeHangout(feedbackTarget.id, false);
		closeFeedback();
	}

	async function handleSaveDetails(values) {
		const updated = await api.updateHangout(feedbackTarget.id, values);
		setFeedbackTarget(updated);
		setEditingDetails(false);
		load();
	}

	async function removeHangout(id) {
		if (!confirm("Remove this hangout for good?")) return;
		await api.deleteHangout(id);
		load();
	}

	async function handleSaveEdit(id, values) {
		await api.updateHangout(id, values);
		setEditingId(null);
		load();
	}

	const active = hangouts.filter((h) => !h.is_completed);
	const trophies = hangouts.filter((h) => h.is_completed);

	function renderTrophy(h) {
		return (
			<button key={h.id} className="hangouts-trophy" onClick={() => openFeedback(h)}>
				<div className="hangouts-trophy-icon">🏆</div>
				<h4>{h.title}</h4>
				<div className="hangouts-trophy-tags">
					{h.outing_type && (
						<span className="hangouts-type-tag small" style={{ background: typeColor(h.outing_type) }}>
							{typeLabel(h.outing_type)}
						</span>
					)}
					{h.tag_label && <span className="hangouts-duration-tag">{h.tag_label}</span>}
				</div>
				{h.feedback_cost != null && <p className="hangouts-trophy-cost">Cost: ₹{h.feedback_cost}</p>}
				<span className="hangouts-trophy-hint">Tap to view/edit feedback</span>
			</button>
		);
	}

	return (
		<div className="hangouts-page">
			<div className="card hangouts-intro">
				<h1>🏖️ Your hangout list</h1>
				<p>Plan the fun, then look back on it as a little trophy shelf.</p>
			</div>

			<div className="card hangouts-form-card">
				<HangoutForm submitLabel="🏖️ Add hangout" onSubmit={handleAdd} />
			</div>

			<div className="hangouts-active-grid">
				{active.length === 0 && (
					<div className="empty-state card">
						<h3>Nothing planned yet!</h3>
						<p>Add your first hangout above 🎉</p>
					</div>
				)}
				{active.map((h) => {
					const isAnimating = animatingId === h.id;
					const group = groupMeta(h.expected_timeframe);
					const isEditing = editingId === h.id;

					if (isEditing) {
						// Same card + form used to add a hangout, just prefilled — never
						// a cramped custom layout squeezed into the grid cell.
						return (
							<div key={h.id} className="card hangouts-form-card">
								<HangoutForm
									initialValues={h}
									submitLabel="Save changes"
									onSubmit={(values) => handleSaveEdit(h.id, values)}
									onCancel={() => setEditingId(null)}
								/>
							</div>
						);
					}

					return (
						<div
							key={h.id}
							className={`card hangouts-item ${isAnimating ? "hangouts-item-animating" : ""}`}
							style={{ borderLeft: `8px solid var(${group.colorVar})` }}
						>
							<div className="hangouts-item-head">
								<BrushCheckbox checked={isAnimating} onClick={() => !isAnimating && beginComplete(h)} size={32} />
								<span className="pill-tag">
									{group.icon} {group.label}
								</span>
								{!isAnimating && (
									<div className="item-actions">
										<button className="item-edit-btn" onClick={() => setEditingId(h.id)} title="Edit">
											✏️
										</button>
										<button className="item-delete-btn" onClick={() => removeHangout(h.id)} title="Remove">
											🗑️
										</button>
									</div>
								)}
							</div>

							{h.image_url && <img src={h.image_url} alt={h.title} className="hangouts-thumb" />}

							<h4 className="hangouts-title">{h.title}</h4>
							{h.outing_type && (
								<span className="hangouts-type-tag" style={{ background: typeColor(h.outing_type) }}>
									{typeLabel(h.outing_type)}
								</span>
							)}
							{h.description && <p className="hangouts-desc">{h.description}</p>}
						</div>
					);
				})}
			</div>

			{trophies.length > 0 && (
				<div className="completed-section">
					<h2 className="completed-section-heading">🏆 Hangout trophies ({trophies.length})</h2>
					<div className="hangouts-trophy-grid">
						<CollapsibleList items={trophies} threshold={5} renderItem={renderTrophy} />
					</div>
				</div>
			)}

			{congrats && (
				<div className="hangouts-overlay">
					<div className="hangouts-modal">
						<p className="hangouts-eyebrow">🎉 It's happening!</p>
						<h2>{hangoutCongratsMessage(congrats)}</h2>
						<button className="btn" onClick={closeCongratsAndOpenFeedback}>
							Yay, thank you! 💖
						</button>
					</div>
				</div>
			)}

			{feedbackTarget && (
				<div className="hangouts-overlay">
					<div className="hangouts-modal hangouts-feedback-modal">
						<button className="hangouts-modal-close" onClick={closeFeedback}>
							✕
						</button>
						<p className="hangouts-eyebrow">💭 How was it?</p>
						<h2>{feedbackTarget.title}</h2>

						{!editingDetails ? (
							<button
								type="button"
								className="btn btn-ghost"
								onClick={() => setEditingDetails(true)}
								style={{ marginBottom: 12 }}
							>
								✏️ Edit hangout details
							</button>
						) : (
							<div className="hangouts-details-edit">
								<HangoutForm
									initialValues={feedbackTarget}
									submitLabel="Save details"
									onSubmit={handleSaveDetails}
									onCancel={() => setEditingDetails(false)}
								/>
							</div>
						)}

						<form onSubmit={submitFeedback}>
							<div className="field">
								<label>Tell me about it (optional)</label>
								<textarea
									rows="3"
									value={feedbackText}
									onChange={(e) => setFeedbackText(e.target.value)}
									placeholder="How did it go?"
								/>
							</div>
							<div className="field">
								<label>Approximately how much did it cost? (optional)</label>
								<input
									type="number"
									min="0"
									value={feedbackCost}
									onChange={(e) => setFeedbackCost(e.target.value)}
									placeholder="₹"
								/>
							</div>

							<CollageMaker />

							<button className="btn" disabled={savingFeedback}>
								{savingFeedback ? "Saving…" : "💾 Save feedback"}
							</button>
						</form>

						<button type="button" className="btn btn-ghost" onClick={() => setShowReopenConfirm(true)} style={{ marginTop: 12 }}>
							↩️ Not done yet — move back to active list
						</button>
					</div>
				</div>
			)}

			{showReopenConfirm && (
				<UncheckConfirm
					onConfirm={reopenHangout}
					onClose={() => setShowReopenConfirm(false)}
				/>
			)}
		</div>
	);
}
