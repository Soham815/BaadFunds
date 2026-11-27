import React, { useState } from "react";
import { searchPlaces, reverseGeocode, getCurrentPosition } from "../utils/geo.js";
import "../styles/PlaceSearch.css";

/** Search a place (when you press Enter — the free service asks not to be hit on every keystroke) or use where you are right now. */
export default function PlaceSearch({ pinned, onPick, onClear }) {
	const [query, setQuery] = useState("");
	const [results, setResults] = useState([]);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");

	async function runSearch() {
		const q = query.trim();
		if (q.length < 3) {
			setMessage("Type at least 3 letters, then press Enter.");
			return;
		}
		setBusy(true);
		setMessage("");
		try {
			const found = await searchPlaces(q);
			setResults(found);
			if (!found.length) setMessage("No matches — try adding the city or a bigger nearby place.");
		} catch (e) {
			setMessage(e.message || "The search didn't work — check your connection.");
		}
		setBusy(false);
	}

	async function useMyLocation() {
		setBusy(true);
		setMessage("");
		try {
			const pos = await getCurrentPosition();
			let name = "My current location";
			let address = "";
			try {
				const r = await reverseGeocode(pos.lat, pos.lng);
				name = r.name || name;
				address = r.address;
			} catch {
				/* the pin still works without a street address */
			}
			onPick({ title: name, address, lat: pos.lat, lng: pos.lng });
			setResults([]);
		} catch (e) {
			setMessage(e.message || "Couldn't get your location.");
		}
		setBusy(false);
	}

	function choose(r) {
		onPick({ title: r.name, address: r.address, lat: r.lat, lng: r.lng });
		setResults([]);
		setQuery("");
	}

	return (
		<div className="place-search">
			{pinned ? (
				<div className="place-pinned">
					<span>📍 {pinned.address || `${Number(pinned.lat).toFixed(4)}, ${Number(pinned.lng).toFixed(4)}`}</span>
					<button type="button" className="btn btn-ghost btn-small" onClick={onClear}>
						Remove pin
					</button>
				</div>
			) : (
				<>
					<div className="place-search-row">
						<input
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter") {
									e.preventDefault(); // don't submit the surrounding form
									runSearch();
								}
							}}
							placeholder="Search a place on the map…"
						/>
						<button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={runSearch}>
							{busy ? "…" : "Search"}
						</button>
						<button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={useMyLocation} title="Use where I am right now">
							📍 Here
						</button>
					</div>
					{message && <p className="place-message">{message}</p>}
					{results.length > 0 && (
						<ul className="place-results">
							{results.map((r, i) => (
								<li key={i}>
									<button type="button" onClick={() => choose(r)}>
										<strong>{r.name}</strong>
										<span>{r.address}</span>
									</button>
								</li>
							))}
						</ul>
					)}
				</>
			)}
		</div>
	);
}
