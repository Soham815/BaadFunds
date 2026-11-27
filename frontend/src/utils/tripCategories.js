export const TRIP_CATEGORIES = [
	{ value: "sightseeing", label: "Sightseeing", icon: "🏛️" },
	{ value: "adventure", label: "Adventure", icon: "🧗" },
	{ value: "food", label: "Food", icon: "🍜" },
	{ value: "stay", label: "Stay", icon: "🏨" },
	{ value: "travel", label: "Travel", icon: "🚗" },
	{ value: "shopping", label: "Shopping", icon: "🛍️" },
	{ value: "nature", label: "Nature", icon: "🌿" },
	{ value: "culture", label: "Culture", icon: "🎭" },
	{ value: "relax", label: "Relax", icon: "🧘" },
	{ value: "nightlife", label: "Nightlife", icon: "🌙" },
	{ value: "other", label: "Other", icon: "✨" },
];

/** predefined ones get their own icon; anything she typed in gets a tag icon */
export function categoryMeta(value) {
	if (!value) return null;
	return TRIP_CATEGORIES.find((c) => c.value === String(value).toLowerCase()) || { value, label: value, icon: "🏷️" };
}

export const KIND_META = {
	day: { icon: "🗓️", label: "Day" },
	place: { icon: "📍", label: "Place" },
	subplace: { icon: "📌", label: "Sub-place" },
	activity: { icon: "🎯", label: "Activity" },
};

// what may sit under what (same rules as the server)
export const CHILD_KINDS = {
	day: ["place", "activity"],
	place: ["subplace", "activity"],
	subplace: ["subplace", "activity"],
	activity: ["activity"],
};

export const SUGGESTED_REASONS = ["Miscellaneous spending", "Shopping", "Food & drinks", "Tips & small extras", "Buffer for surprises"];
