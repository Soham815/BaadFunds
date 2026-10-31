import React, { useState } from "react";
import { api } from "../api.js";
import HowSoonStepper from "./HowSoonStepper.jsx";
import { frameColorForDesire } from "../utils/wants.js";
import "../styles/ItemActions.css";
import "../styles/Wants.css";

function desireCaption(desire) {
	if (desire <= 20) return "It'd be nice, but no pressure 🌷";
	if (desire <= 40) return "Would genuinely love this 💫";
	if (desire <= 60) return "Really really want this 🥰";
	if (desire <= 80) return "Been thinking about this a LOT 😩💖";
	return "I NEED THIS. Manifesting hard. 🔮✨";
}

/**
 * The full "want" form. Pass initialValues + onCancel to edit an existing
 * want; omit both to get a blank "add new" form that resets itself after a
 * successful submit. Used identically in both places so editing never looks
 * like a cramped, different version of adding.
 */
export default function WantForm({ initialValues, onSubmit, onCancel, submitLabel }) {
	const isEdit = !!onCancel;
	const [title, setTitle] = useState(initialValues?.title || "");
	const [desire, setDesire] = useState(initialValues?.desire ?? 50);
	const [desireTouched, setDesireTouched] = useState(isEdit); // existing data counts as "touched"
	const [imageUrl, setImageUrl] = useState(initialValues?.image_url || "");
	const [uploading, setUploading] = useState(false);
	const [purchaseLink, setPurchaseLink] = useState(initialValues?.purchase_link || "");
	const [description, setDescription] = useState(initialValues?.description || "");
	const [timeframe, setTimeframe] = useState(initialValues?.expected_timeframe ?? null);
	const [showMoreFields, setShowMoreFields] = useState(
		isEdit && !!(initialValues?.image_url || initialValues?.purchase_link || initialValues?.description)
	);
	const [submitting, setSubmitting] = useState(false);

	async function handleImageChange(e) {
		const file = e.target.files?.[0];
		if (!file) return;
		setUploading(true);
		try {
			const { url } = await api.uploadImage(file);
			setImageUrl(url);
		} catch (err) {
			alert(err.message);
			e.target.value = "";
		}
		setUploading(false);
	}

	function resetFields() {
		setTitle("");
		setDesire(50);
		setDesireTouched(false);
		setImageUrl("");
		setPurchaseLink("");
		setDescription("");
		setTimeframe(null);
		setShowMoreFields(false);
	}

	async function handleSubmit(e) {
		e.preventDefault();
		if (!title.trim()) return;
		setSubmitting(true);
		try {
			const finalDesire = desireTouched ? desire : 50;
			await onSubmit({
				title: title.trim(),
				desire: finalDesire,
				image_url: imageUrl || undefined,
				purchase_link: purchaseLink.trim() || undefined,
				description: description.trim() || undefined,
				expected_timeframe: timeframe,
			});
			if (!isEdit) resetFields(); // add form clears itself; edit form's parent unmounts it
		} catch (err) {
			alert(err.message);
		}
		setSubmitting(false);
	}

	return (
		<form onSubmit={handleSubmit}>
			<div className="field">
				<label>What do you want?</label>
				<input
					value={title}
					onChange={(e) => setTitle(e.target.value)}
					placeholder="e.g. That cute cardigan 🧶"
					required
				/>
			</div>

			<div className="field">
				<label>How badly do you want it?</label>
				<input
					type="range"
					min="0"
					max="100"
					value={desire}
					onChange={(e) => {
						setDesire(Number(e.target.value));
						setDesireTouched(true);
					}}
					className="wants-slider"
					style={{ accentColor: frameColorForDesire(desireTouched ? desire : 50) }}
				/>
				<div className="wants-slider-caption">
					{desireTouched ? desireCaption(desire) : "Slide to show me how much! (medium if left alone)"}
				</div>
			</div>

			{!showMoreFields ? (
				<button
					type="button"
					className="btn btn-ghost"
					style={{ marginBottom: 14 }}
					onClick={() => setShowMoreFields(true)}
				>
					+ Add a photo, link, or description (optional)
				</button>
			) : (
				<>
					<div className="field">
						<label>Photo (optional)</label>
						<input type="file" accept="image/*" onChange={handleImageChange} disabled={uploading} />
						{uploading && <small style={{ color: "var(--plum-soft)" }}>Uploading…</small>}
						{imageUrl && (
							<img src={imageUrl} alt="preview" style={{ maxHeight: 100, borderRadius: 12, marginTop: 8 }} />
						)}
					</div>
					<div className="field">
						<label>Link to buy it (optional)</label>
						<input
							type="url"
							value={purchaseLink}
							onChange={(e) => setPurchaseLink(e.target.value)}
							placeholder="https://..."
						/>
					</div>
					<div className="field">
						<label>Any details? (optional)</label>
						<textarea
							rows="2"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="Color, size, why you love it..."
						/>
					</div>
				</>
			)}

			<HowSoonStepper value={timeframe} onChange={setTimeframe} label="How soon do you expect this?" />

			<div className="item-edit-actions">
				<button className="btn" disabled={submitting || uploading}>
					{submitting ? "Saving…" : submitLabel}
				</button>
				{onCancel && (
					<button type="button" className="btn btn-ghost" onClick={onCancel}>
						Cancel
					</button>
				)}
			</div>
		</form>
	);
}
