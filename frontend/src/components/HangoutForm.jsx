import React, { useState } from "react";
import { api } from "../api.js";
import HowSoonStepper from "./HowSoonStepper.jsx";
import { OUTING_PRESETS } from "../utils/hangouts.js";
import "../styles/ItemActions.css";
import "../styles/Hangouts.css";

/**
 * The full "hangout" form. Pass initialValues + onCancel to edit an existing
 * hangout (active or already-completed); omit both to get a blank "add new"
 * form that resets itself after a successful submit.
 */
export default function HangoutForm({ initialValues, onSubmit, onCancel, submitLabel }) {
	const isEdit = !!onCancel;
	const initialType = initialValues?.outing_type || "";
	const isPresetType = OUTING_PRESETS.some((p) => p.value === initialType);

	const [title, setTitle] = useState(initialValues?.title || "");
	const [presetType, setPresetType] = useState(isPresetType ? initialType : null);
	const [customType, setCustomType] = useState(isPresetType ? "" : initialType);
	const [timeframe, setTimeframe] = useState(initialValues?.expected_timeframe ?? null);
	const [imageUrl, setImageUrl] = useState(initialValues?.image_url || "");
	const [uploading, setUploading] = useState(false);
	const [description, setDescription] = useState(initialValues?.description || "");
	const [showMoreFields, setShowMoreFields] = useState(
		isEdit && !!(initialValues?.image_url || initialValues?.description)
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
		setPresetType(null);
		setCustomType("");
		setTimeframe(null);
		setImageUrl("");
		setDescription("");
		setShowMoreFields(false);
	}

	async function handleSubmit(e) {
		e.preventDefault();
		if (!title.trim()) return;
		setSubmitting(true);
		try {
			await onSubmit({
				title: title.trim(),
				outing_type: customType.trim() || presetType || null,
				expected_timeframe: timeframe,
				image_url: imageUrl || undefined,
				description: description.trim() || undefined,
			});
			if (!isEdit) resetFields();
		} catch (err) {
			alert(err.message);
		}
		setSubmitting(false);
	}

	return (
		<form onSubmit={handleSubmit}>
			<div className="field">
				<label>Where do you want to hang out?</label>
				<input
					value={title}
					onChange={(e) => setTitle(e.target.value)}
					placeholder="e.g. That new rooftop cafe ☁️"
					required
				/>
			</div>

			<div className="field">
				<label>What kind of outing?</label>
				<div className="hangouts-type-row">
					{OUTING_PRESETS.map((p) => (
						<button
							type="button"
							key={p.value}
							className={`hangouts-type-btn ${presetType === p.value ? "selected" : ""}`}
							onClick={() => {
								setPresetType(presetType === p.value ? null : p.value);
								setCustomType("");
							}}
						>
							<span>{p.icon}</span> {p.label}
						</button>
					))}
				</div>
				<input
					className="hangouts-custom-type"
					placeholder="Or type your own (e.g. Road trip 🚗)"
					value={customType}
					onChange={(e) => {
						setCustomType(e.target.value);
						if (e.target.value) setPresetType(null);
					}}
				/>
			</div>

			<HowSoonStepper value={timeframe} onChange={setTimeframe} label="How soon do you want this?" />

			{!showMoreFields ? (
				<button
					type="button"
					className="btn btn-ghost"
					style={{ marginBottom: 14 }}
					onClick={() => setShowMoreFields(true)}
				>
					+ Add a photo or description (optional)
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
						<label>Any details? (optional)</label>
						<textarea
							rows="2"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="What's the plan..."
						/>
					</div>
				</>
			)}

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
