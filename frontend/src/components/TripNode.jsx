import React, { useState } from "react";
import CostLine from "./CostLine.jsx";
import TripItemForm from "./TripItemForm.jsx";
import StrikeThroughText from "./StrikeThroughText.jsx";
import { LiveStatus, LiveCost } from "./LiveControls.jsx";
import { categoryMeta, KIND_META, CHILD_KINDS } from "../utils/tripCategories.js";
import { MODES, formatDistance, formatDuration } from "../utils/geo.js";
import "../styles/TripNode.css";
import "../styles/ItemActions.css";
import "../styles/TripShared.css";

/** the children of a day or item, with the "add" form appearing exactly where it was asked for */
export function ChildList({ parent, ctx }) {
	const { adding } = ctx;
	const kids = parent.children;
	const formHere = (afterId) => adding && adding.parentId === parent.id && (adding.afterId || null) === afterId;
	const form = (
		<div className="card trip-form-card">
			<TripItemForm kind={adding?.kind} live={ctx.live} submitLabel="Add" onSubmit={ctx.submitAdd} onCancel={ctx.cancelAdd} />
		</div>
	);
	return (
		<div className="trip-children">
			{kids.map((child, i) => (
				<React.Fragment key={child.id}>
					<TripNode node={child} ctx={ctx} index={i} siblingsCount={kids.length} />
					{formHere(child.id) && form}
				</React.Fragment>
			))}
			{formHere(null) && form}
		</div>
	);
}

function LegRow({ node, ctx }) {
	const mode = node.travel_mode || "drive";
	const icon = (MODES.find((m) => m.value === mode) || MODES[0]).icon;
	return (
		<div className="trip-leg">
			<span>
				{icon} {formatDistance(node.leg_distance_m)} · {formatDuration(node.leg_duration_s)} from the previous stop
			</span>
			<select value={mode} onChange={(e) => ctx.patch(node.id, { travel_mode: e.target.value })} aria-label="How you get here">
				{MODES.map((m) => (
					<option key={m.value} value={m.value}>
						{m.icon} {m.label}
					</option>
				))}
			</select>
		</div>
	);
}

export function TripNode({ node, ctx, index, siblingsCount }) {
	const [open, setOpen] = useState(true);
	const meta = KIND_META[node.kind];
	const cat = categoryMeta(node.category);
	const pinned = node.lat !== null && node.lat !== undefined;
	const done = node.status === "done" || node.status === "extra";

	if (ctx.editingId === node.id) {
		// the same form used to add, prefilled — never a cramped version squeezed into the card
		return (
			<div className="trip-node">
				<div className="card trip-form-card">
					<TripItemForm
						kind={node.kind}
						initialValues={node}
						submitLabel="Save changes"
						onSubmit={(v) => ctx.submitEdit(node.id, v)}
						onCancel={ctx.cancelEdit}
					/>
				</div>
				{open && <ChildList parent={node} ctx={ctx} />}
			</div>
		);
	}

	return (
		<div className="trip-node">
			{pinned && node.leg_distance_m !== null && node.leg_distance_m !== undefined && <LegRow node={node} ctx={ctx} />}
			<div className={`card trip-card kind-${node.kind} ${ctx.selectedId === node.id ? "selected" : ""}`}>
				<div className="trip-card-head">
					<button className="trip-toggle" onClick={() => setOpen((o) => !o)} aria-label={open ? "Collapse" : "Expand"}>
						{node.children.length ? (open ? "▾" : "▸") : "•"}
					</button>
					<div className="trip-card-title" onClick={() => pinned && ctx.onSelect(node.id)}>
						<span>{meta.icon}</span>
						<strong className={node.status === "missed" ? "trip-missed" : ""}>
							{ctx.live && done ? <StrikeThroughText phase="drawn">{node.title}</StrikeThroughText> : node.title}
						</strong>
						{node.status === "missed" && <span className="pill-tag trip-tag-missed">missed</span>}
						{node.status === "extra" && <span className="pill-tag">✨ off-plan</span>}
						{cat && (
							<span className="pill-tag">
								{cat.icon} {cat.label}
							</span>
						)}
						{pinned && <span title="Pinned on the map">📍</span>}
					</div>
					<div className="item-actions">
						<button className="item-edit-btn" onClick={() => ctx.startEdit(node.id)} title="Edit">
							✏️
						</button>
						<button className="item-delete-btn" onClick={() => ctx.remove(node)} title="Delete">
							🗑️
						</button>
					</div>
				</div>
				{node.note && <p className="trip-note">{node.note}</p>}
				<CostLine cost={node.cost} note={node.cost_note} onPatch={(f) => ctx.patch(node.id, f)} />
				{ctx.live && <LiveStatus node={node} ctx={ctx} />}
				{ctx.live && (
					<LiveCost
						ctx={ctx} id={node.id} scope="item" estimate={node.cost.effective} actual={node.actual_cost}
						onSaveActual={(v) => ctx.patch(node.id, { actual_cost: v })}
					/>
				)}
				<div className="trip-card-actions">
					{(CHILD_KINDS[node.kind] || []).map((k) => (
						<button key={k} className="btn btn-ghost btn-small" onClick={() => ctx.startAdd(node.id, k, null)}>
							+ {KIND_META[k].label}
						</button>
					))}
					<button className="btn btn-ghost btn-small" onClick={() => ctx.startAdd(node.parent_id, node.kind, node.id)}>
						+ {KIND_META[node.kind].label} below
					</button>
					<span className="trip-move">
						<button onClick={() => ctx.move(node, "up")} disabled={index === 0} aria-label="Move up">
							↑
						</button>
						<button onClick={() => ctx.move(node, "down")} disabled={index === siblingsCount - 1} aria-label="Move down">
							↓
						</button>
					</span>
				</div>
			</div>
			{open && <ChildList parent={node} ctx={ctx} />}
		</div>
	);
}

export default TripNode;
