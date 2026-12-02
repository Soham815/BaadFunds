import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "../styles/TripMap.css";

const DAY_COLORS = ["#ff7a9e", "#3fb8a0", "#8b7fd1", "#f5a623", "#4aa3df", "#e2677e", "#7ac74f"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** numbered pins in itinerary order, a line between consecutive stops (dashed when you're not driving or walking) */
export default function TripMap({ stops, selectedId, onSelect }) {
	const elRef = useRef(null);
	const mapRef = useRef(null);
	const layerRef = useRef(null);
	const fittedFor = useRef("");

	useEffect(() => {
		const map = L.map(elRef.current).setView([20, 0], 2);
		L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
			maxZoom: 19,
			attribution: "&copy; OpenStreetMap contributors",
		}).addTo(map);
		layerRef.current = L.layerGroup().addTo(map);
		mapRef.current = map;
		return () => {
			map.remove();
			mapRef.current = null;
		};
	}, []);

	useEffect(() => {
		const map = mapRef.current;
		const layer = layerRef.current;
		if (!map || !layer) return;
		layer.clearLayers();
		stops.forEach((s, i) => {
			const color = DAY_COLORS[(s.day - 1) % DAY_COLORS.length];
			// ticked-off places turn green with a tick, skipped ones go grey, off-plan ones are purple stars
			const glyph = s.status === "done" ? "✓" : s.status === "missed" ? "✕" : s.status === "extra" ? "★" : i + 1;
			const bg = s.status === "done" ? "#4caf7a" : s.status === "missed" ? "#9aa0a6" : s.status === "extra" ? "#8b7fd1" : color;
			const icon = L.divIcon({
				className: "trip-pin-wrap",
				html: `<div class="trip-pin ${s.id === selectedId ? "selected" : ""}" style="background:${bg}">${glyph}</div>`,
				iconSize: [30, 30],
				iconAnchor: [15, 15],
			});
			L.marker([s.lat, s.lng], { icon })
				.addTo(layer)
				.bindTooltip(`${i + 1}. ${esc(s.title)} (day ${s.day}${s.status && s.status !== "pending" ? ", " + s.status : ""})`)
				.on("click", () => onSelect && onSelect(s.id));
			if (i > 0) {
				const p = stops[i - 1];
				L.polyline([[p.lat, p.lng], [s.lat, s.lng]], {
					color,
					weight: 4,
					opacity: 0.8,
					dashArray: s.mode === "drive" || s.mode === "walk" || s.mode === "bike" ? null : "8 8",
				}).addTo(layer);
			}
		});
		// only re-frame the map when the set of places changes, not on every selection
		const sig = stops.map((s) => `${s.id}:${s.lat},${s.lng}`).join("|");
		if (stops.length && sig !== fittedFor.current) {
			fittedFor.current = sig;
			map.fitBounds(L.latLngBounds(stops.map((s) => [s.lat, s.lng])), { padding: [30, 30], maxZoom: 14 });
		}
		const sel = stops.find((s) => s.id === selectedId);
		if (sel) map.panTo([sel.lat, sel.lng]);
	}, [stops, selectedId, onSelect]);

	return (
		<div className="trip-map-wrap">
			<div ref={elRef} className="trip-map" />
			{stops.length === 0 && <div className="trip-map-empty">Pin a place with the search box and it shows up here 📍</div>}
		</div>
	);
}
