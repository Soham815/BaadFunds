import React, { useState } from "react";
import "../styles/ItemActions.css";

/**
 * The full "task" form. Pass initialValues + onCancel to edit an existing
 * task; omit both to get a blank "add new" form that resets itself after a
 * successful submit.
 */
export default function TodoForm({ initialValues, onSubmit, onCancel, submitLabel }) {
	const isEdit = !!onCancel;
	const [title, setTitle] = useState(initialValues?.title || "");
	const [description, setDescription] = useState(initialValues?.description || "");
	const [showDescField, setShowDescField] = useState(isEdit && !!initialValues?.description);
	const [submitting, setSubmitting] = useState(false);

	function resetFields() {
		setTitle("");
		setDescription("");
		setShowDescField(false);
	}

	async function handleSubmit(e) {
		e.preventDefault();
		if (!title.trim()) return;
		setSubmitting(true);
		try {
			await onSubmit({ title: title.trim(), description: description.trim() });
			if (!isEdit) resetFields();
		} catch (err) {
			alert(err.message);
		}
		setSubmitting(false);
	}

	return (
		<form onSubmit={handleSubmit}>
			<div className="field">
				<label>What needs doing?</label>
				<input
					value={title}
					onChange={(e) => setTitle(e.target.value)}
					placeholder="e.g. Water the plants 🌿"
					required
				/>
			</div>

			{!showDescField ? (
				<button
					type="button"
					className="btn btn-ghost"
					style={{ marginBottom: 14 }}
					onClick={() => setShowDescField(true)}
				>
					+ Add a little description (optional)
				</button>
			) : (
				<div className="field">
					<label>Any details?</label>
					<textarea
						rows="2"
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						placeholder="Optional notes to your future self..."
					/>
				</div>
			)}

			<div className="item-edit-actions">
				<button className="btn" disabled={submitting}>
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
