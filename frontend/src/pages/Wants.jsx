import React, { useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { api } from "../api.js";
import BrushCheckbox from "../components/BrushCheckbox.jsx";
import CollapsibleList from "../components/CollapsibleList.jsx";
import UncheckConfirm from "../components/UncheckConfirm.jsx";
import WantForm from "../components/WantForm.jsx";
import { hopefulMessage, congratsMessage, frameColorForDesire, timeframeLabel } from "../utils/wants.js";
import "../styles/Wants.css";
import "../styles/ItemActions.css";
import "../styles/CompletedSection.css";

function fireConfetti() {
	confetti({
		particleCount: 100,
		spread: 80,
		origin: { y: 0.6 },
		colors: ["#ff7a9e", "#ffc2de", "#bdf3d4", "#ffe08a", "#e7dbff"],
	});
}

export default function Wants() {
	const [wants, setWants] = useState([]);
	const [hopeful, setHopeful] = useState(null);
	const [congrats, setCongrats] = useState(null);
	const [animatingId, setAnimatingId] = useState(null);
	const [editingId, setEditingId] = useState(null);
	const [pendingUncheck, setPendingUncheck] = useState(null);

	useEffect(() => {
		load();
	}, []);

	function load() {
		api.getWants().then(setWants);
	}

	async function handleAdd(values) {
		await api.createWant(values);
		setHopeful(hopefulMessage(values.desire, values.expected_timeframe));
		load();
	}

	async function beginComplete(want) {
		if (animatingId) return;
		setAnimatingId(want.id);
		try {
			const [updated] = await Promise.all([
				api.completeWant(want.id, true),
				new Promise((resolve) => setTimeout(resolve, 550)),
			]);
			fireConfetti();
			setCongrats(updated);
		} catch (err) {
			alert(err.message);
			setAnimatingId(null);
		}
	}

	function closeCongrats() {
		setCongrats(null);
		setAnimatingId(null);
		load();
	}

	async function uncheckWant(want) {
		try {
			await api.completeWant(want.id, false);
			load();
		} catch (err) {
			alert(err.message);
		}
	}

	async function removeWant(id) {
		if (!confirm("Remove this want for good?")) return;
		await api.deleteWant(id);
		load();
	}

	async function handleSaveEdit(id, values) {
		await api.updateWant(id, values);
		setEditingId(null);
		load();
	}

	function renderWant(want) {
		const isAnimating = animatingId === want.id;
		const isDone = want.is_completed && !isAnimating;
		const frameColor = frameColorForDesire(want.desire);
		const isEditing = editingId === want.id;

		if (isEditing) {
			// Same card + form used to add a want, just prefilled — never a
			// cramped custom layout squeezed into the list row.
			return (
				<div key={want.id} className="card wants-form-card">
					<WantForm
						initialValues={want}
						submitLabel="Save changes"
						onSubmit={(values) => handleSaveEdit(want.id, values)}
						onCancel={() => setEditingId(null)}
					/>
				</div>
			);
		}

		return (
			<div
				key={want.id}
				className={`card wants-item ${isDone ? "wants-item-done" : ""} ${isAnimating ? "wants-item-animating" : ""}`}
				style={isDone ? { borderLeft: `8px solid ${frameColor}`, background: `${frameColor}18` } : undefined}
			>
				<BrushCheckbox
					checked={isDone || isAnimating}
					onClick={() => {
						if (isAnimating) return;
						if (want.is_completed) setPendingUncheck(want);
						else beginComplete(want);
					}}
					size={36}
				/>

				{want.image_url && <img src={want.image_url} alt={want.title} className="wants-thumb" />}

				<div className="wants-text-wrap">
					<h4 className="wants-title">{want.title}</h4>
					{want.description && <p className="wants-desc">{want.description}</p>}
					<div className="wants-meta">
						{!want.is_completed && (
							<span className="pill-tag">⏳ {timeframeLabel(want.expected_timeframe)}</span>
						)}
						{isDone && want.tag_label && <span className="wants-tag">{want.tag_label}</span>}
						{want.purchase_link && (
							<a href={want.purchase_link} target="_blank" rel="noreferrer" className="wants-link-btn">
								🔗 View item
							</a>
						)}
					</div>
				</div>

				{!isAnimating && (
					<div className="item-actions">
						<button className="item-edit-btn" onClick={() => setEditingId(want.id)} title="Edit">
							✏️
						</button>
						<button className="item-delete-btn" onClick={() => removeWant(want.id)} title="Remove">
							🗑️
						</button>
					</div>
				)}
			</div>
		);
	}

	const activeWants = wants.filter((w) => !w.is_completed || animatingId === w.id);
	const completedWants = wants.filter((w) => w.is_completed && animatingId !== w.id);

	return (
		<div className="wants-page">
			<div className="card wants-intro">
				<h1>🎀 Your wants list</h1>
				<p>Write down what you want, how badly you want it, and watch it come true.</p>
			</div>

			<div className="card wants-form-card">
				<WantForm submitLabel="🎀 Add to wants list" onSubmit={handleAdd} />
			</div>

			{hopeful && (
				<div className="wants-hopeful card">
					<span>{hopeful}</span>
					<button className="wants-msg-close" onClick={() => setHopeful(null)}>
						✕
					</button>
				</div>
			)}

			<div className="wants-list">
				{activeWants.length === 0 && completedWants.length === 0 && (
					<div className="empty-state card">
						<h3>Nothing here yet!</h3>
						<p>Add your first want above 🎀</p>
					</div>
				)}

				{activeWants.map(renderWant)}
			</div>

			{completedWants.length > 0 && (
				<div className="completed-section">
					<h3 className="completed-section-heading">🎀 Got it! ({completedWants.length})</h3>
					<div className="wants-list">
						<CollapsibleList items={completedWants} threshold={5} renderItem={renderWant} />
					</div>
				</div>
			)}

			{congrats && (
				<div className="wants-congrats-overlay">
					<div className="wants-congrats-modal">
						<p className="wants-eyebrow">🎉 You got it!</p>
						<h2>{congratsMessage(congrats)}</h2>
						{congrats.tag_label && <span className="wants-tag" style={{ marginTop: 8 }}>{congrats.tag_label}</span>}
						<button className="btn" onClick={closeCongrats} style={{ marginTop: 16 }}>
							Yay, thank you! 💖
						</button>
					</div>
				</div>
			)}

			{pendingUncheck && (
				<UncheckConfirm
					onConfirm={() => uncheckWant(pendingUncheck)}
					onClose={() => setPendingUncheck(null)}
				/>
			)}
		</div>
	);
}
