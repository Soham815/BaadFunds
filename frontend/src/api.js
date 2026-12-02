// In dev, Vite's proxy (see vite.config.js) forwards "/api" to localhost:4000.
// In production (Netlify), there's no such proxy, so we point straight at the
// Render backend URL via an env variable set in Netlify's dashboard.
const BASE = `${(import.meta.env.VITE_API_URL || "").replace(/\/+$/, "")}/api`; // stray trailing slashes stripped

function adminHeaders() {
	const token = localStorage.getItem("baadfunds_admin_token");
	return token ? { "x-admin-token": token } : {};
}

// The server answered with a web page or plain text instead of data. The cause matters,
// so say which it is rather than always blaming VITE_API_URL.
async function nonJsonMessage(res) {
	let path = "";
	try {
		path = new URL(res.url).pathname;
	} catch {
		/* no usable URL on the response */
	}
	if (res.status === 404) {
		// "No such endpoint". Ask the server who it is: another project's backend is a
		// different problem from a backend that just hasn't been updated.
		let who = null;
		try {
			who = (await (await fetch(`${BASE}/health`)).json()).project;
		} catch {
			/* health check unreachable */
		}
		if (who && who !== "BaadFunds") {
			return `This app is connected to the wrong backend — it answered as "${who}", not BaadFunds. Check VITE_API_URL (or which backend is using port 4000).`;
		}
		return `Your BaadFunds backend has no endpoint for this request${path ? ` (${path})` : ""}. It's running older code — redeploy the backend on Render with the latest files.`;
	}
	if (res.status >= 500) {
		return `The server isn't responding properly (HTTP ${res.status}). Render may still be waking up — wait a few seconds and try again.`;
	}
	return "Got a web page instead of data from the API. Check that VITE_API_URL is set correctly in your deploy settings and points at your Render backend.";
}

async function handle(res) {
	const contentType = res.headers.get("content-type") || "";
	if (!contentType.includes("application/json")) {
		throw new Error(await nonJsonMessage(res));
	}
	const data = await res.json();
	if (!res.ok) throw new Error(data.error || "Something went wrong");
	return data;
}

export const api = {
	// Plans
	getPlans: () => fetch(`${BASE}/plans`).then(handle),
	getAllPlansAdmin: () => fetch(`${BASE}/plans/all`, { headers: adminHeaders() }).then(handle),
	createPlan: (payload) =>
		fetch(`${BASE}/plans`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...adminHeaders() },
			body: JSON.stringify(payload),
		}).then(handle),
	updatePlan: (id, payload) =>
		fetch(`${BASE}/plans/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json", ...adminHeaders() },
			body: JSON.stringify(payload),
		}).then(handle),
	deletePlanPermanently: (id) =>
		fetch(`${BASE}/plans/${id}/permanent`, { method: "DELETE", headers: adminHeaders() }).then(handle),
	deletePlan: (id) =>
		fetch(`${BASE}/plans/${id}`, { method: "DELETE", headers: adminHeaders() }).then(handle),

	// Investments
	getInvestments: () => fetch(`${BASE}/investments`).then(handle),
	getInvestment: (id) => fetch(`${BASE}/investments/${id}`).then(handle),
	enroll: (payload) =>
		fetch(`${BASE}/investments`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	setPenaltyPaid: (paymentId, penalty_paid) =>
		fetch(`${BASE}/investments/penalty/${paymentId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json", ...adminHeaders() },
			body: JSON.stringify({ penalty_paid }),
		}).then(handle),
	getAllInvestmentsAdmin: () =>
		fetch(`${BASE}/investments/admin/all`, { headers: adminHeaders() }).then(handle),
	deleteInvestment: (id) =>
		fetch(`${BASE}/investments/${id}`, { method: "DELETE", headers: adminHeaders() }).then(handle),
	archiveInvestment: (id) =>
		fetch(`${BASE}/investments/${id}/archive`, { method: "PATCH" }).then(handle),
	cancelInvestment: (id) =>
		fetch(`${BASE}/investments/${id}/cancel`, { method: "PATCH", headers: adminHeaders() }).then(handle),

	// Payments
	getPayment: (id) => fetch(`${BASE}/payments/${id}`).then(handle),
	attemptPayment: (id, method) =>
		fetch(`${BASE}/payments/${id}/attempt`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ method }),
		}).then(handle),
	getPendingPayments: () =>
		fetch(`${BASE}/payments/pending`, { headers: adminHeaders() }).then(handle),
	getApprovedPayments: () =>
		fetch(`${BASE}/payments/approved`, { headers: adminHeaders() }).then(handle),
	deletePayment: (id) =>
		fetch(`${BASE}/payments/${id}`, { method: "DELETE", headers: adminHeaders() }).then(handle),
	revertPayment: (id) =>
		fetch(`${BASE}/payments/${id}/revert`, { method: "PATCH", headers: adminHeaders() }).then(handle),
	cancelOverdueUnpaid: () =>
		fetch(`${BASE}/payments/cancel-overdue-unpaid`, { method: "POST", headers: adminHeaders() }).then(handle),
	waivePenalty: (id) =>
		fetch(`${BASE}/payments/${id}/waive-penalty`, { method: "PATCH", headers: adminHeaders() }).then(handle),
	waiveAllPenalties: () =>
		fetch(`${BASE}/payments/waive-all-penalties`, { method: "POST", headers: adminHeaders() }).then(handle),
	getUnpaidPenalties: () =>
		fetch(`${BASE}/payments/penalties/unpaid`, { headers: adminHeaders() }).then(handle),
	getDueReminders: () =>
		fetch(`${BASE}/payments/due-reminders`, { headers: adminHeaders() }).then(handle),
	approvePayment: (id) =>
		fetch(`${BASE}/payments/${id}/approve`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),
	rejectPayment: (id) =>
		fetch(`${BASE}/payments/${id}/reject`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),

	// Withdrawals
	getWithdrawals: () => fetch(`${BASE}/withdrawals`).then(handle),
	requestWithdrawal: (investment_id, amount) =>
		fetch(`${BASE}/withdrawals`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ investment_id, amount }),
		}).then(handle),
	approveWithdrawal: (id) =>
		fetch(`${BASE}/withdrawals/${id}/approve`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),
	rejectWithdrawal: (id) =>
		fetch(`${BASE}/withdrawals/${id}/reject`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),
	setChargePaid: (id, charge_paid) =>
		fetch(`${BASE}/withdrawals/${id}/charge-paid`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json", ...adminHeaders() },
			body: JSON.stringify({ charge_paid }),
		}).then(handle),

	// Loans
	getLoans: () => fetch(`${BASE}/loans`).then(handle),
	requestLoan: (amount, notes) =>
		fetch(`${BASE}/loans`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ amount, notes }),
		}).then(handle),
	approveLoan: (id) =>
		fetch(`${BASE}/loans/${id}/approve`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),
	rejectLoan: (id) =>
		fetch(`${BASE}/loans/${id}/reject`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),
	markLoanPaid: (id) =>
		fetch(`${BASE}/loans/${id}/mark-paid`, { method: "PATCH", headers: adminHeaders() }).then(
			handle
		),

	// Coupons
	getNextCoupon: () => fetch(`${BASE}/coupons/next`).then(handle),
	revealCoupon: (id) =>
		fetch(`${BASE}/coupons/${id}/reveal`, { method: "PATCH" }).then(handle),
	getAllCoupons: () => fetch(`${BASE}/coupons`, { headers: adminHeaders() }).then(handle),
	uploadCouponImage: (file) => {
		const formData = new FormData();
		formData.append("image", file);
		// No Content-Type header here on purpose — the browser sets the correct
		// multipart boundary itself; setting it manually breaks the upload.
		return fetch(`${BASE}/coupons/upload-image`, {
			method: "POST",
			headers: adminHeaders(),
			body: formData,
		}).then(handle);
	},
	createCoupon: (payload) =>
		fetch(`${BASE}/coupons`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...adminHeaders() },
			body: JSON.stringify(payload),
		}).then(handle),
	deleteCoupon: (id) =>
		fetch(`${BASE}/coupons/${id}`, { method: "DELETE", headers: adminHeaders() }).then(handle),

	// Admin auth
	adminLogin: (password) =>
		fetch(`${BASE}/admin/login`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ password }),
		}).then(handle),

	// Chatbot
	askSoham: (message) =>
		fetch(`${BASE}/chatbot`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ message }),
		}).then(handle),

	// To-Do list
	getTodos: () => fetch(`${BASE}/todos`).then(handle),
	createTodo: (title, description) =>
		fetch(`${BASE}/todos`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title, description }),
		}).then(handle),
	completeTodo: (id, is_completed) =>
		fetch(`${BASE}/todos/${id}/complete`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ is_completed }),
		}).then(handle),
	updateTodo: (id, payload) =>
		fetch(`${BASE}/todos/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	deleteTodo: (id) => fetch(`${BASE}/todos/${id}`, { method: "DELETE" }).then(handle),

	// Generic media upload (Baad's own uploads — want/hangout photos etc.)
	uploadImage: (file) => {
		const formData = new FormData();
		formData.append("image", file);
		return fetch(`${BASE}/uploads/image`, { method: "POST", body: formData }).then(handle);
	},

	// Wants list
	getWants: () => fetch(`${BASE}/wants`).then(handle),
	createWant: (payload) =>
		fetch(`${BASE}/wants`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	completeWant: (id, is_completed = true) =>
		fetch(`${BASE}/wants/${id}/complete`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ is_completed }),
		}).then(handle),
	updateWant: (id, payload) =>
		fetch(`${BASE}/wants/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	deleteWant: (id) => fetch(`${BASE}/wants/${id}`, { method: "DELETE" }).then(handle),

	// Hangout list
	getHangouts: () => fetch(`${BASE}/hangouts`).then(handle),
	createHangout: (payload) =>
		fetch(`${BASE}/hangouts`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	completeHangout: (id, is_completed = true) =>
		fetch(`${BASE}/hangouts/${id}/complete`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ is_completed }),
		}).then(handle),
	updateHangout: (id, payload) =>
		fetch(`${BASE}/hangouts/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	saveHangoutFeedback: (id, payload) =>
		fetch(`${BASE}/hangouts/${id}/feedback`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	deleteHangout: (id) => fetch(`${BASE}/hangouts/${id}`, { method: "DELETE" }).then(handle),

	// Expense tracker
	getExpenses: () => fetch(`${BASE}/expenses`).then(handle),
	createExpense: (payload) =>
		fetch(`${BASE}/expenses`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	updateExpense: (id, payload) =>
		fetch(`${BASE}/expenses/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	deleteExpense: (id) => fetch(`${BASE}/expenses/${id}`, { method: "DELETE" }).then(handle),
	getExpenseCategories: () => fetch(`${BASE}/expenses/categories`).then(handle),
	addExpenseCategory: (name) =>
		fetch(`${BASE}/expenses/categories`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name }),
		}).then(handle),
	getMonthSummary: (month) => fetch(`${BASE}/expenses/summary/month?month=${month}`).then(handle),
	getOverallSummary: () => fetch(`${BASE}/expenses/summary/overall`).then(handle),
	getYearSummary: (year) => fetch(`${BASE}/expenses/summary/year?year=${year}`).then(handle),
	backfillInvestmentExpenses: () =>
		fetch(`${BASE}/expenses/backfill-investments`, {
			method: "POST",
			headers: adminHeaders(),
		}).then(handle),

	// Friends (group expenses)
	getFriends: () => fetch(`${BASE}/friends`).then(handle),
	createFriend: (name, mobile_number) =>
		fetch(`${BASE}/friends`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name, mobile_number }),
		}).then(handle),
	deleteFriend: (id) => fetch(`${BASE}/friends/${id}`, { method: "DELETE" }).then(handle),

	// Activities (group expenses)
	getActivities: () => fetch(`${BASE}/activities`).then(handle),
	createActivity: (name, friend_ids) =>
		fetch(`${BASE}/activities`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name, friend_ids }),
		}).then(handle),
	addActivityMember: (activityId, friend_id) =>
		fetch(`${BASE}/activities/${activityId}/members`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ friend_id }),
		}).then(handle),
	removeActivityMember: (activityId, friendId) =>
		fetch(`${BASE}/activities/${activityId}/members/${friendId}`, { method: "DELETE" }).then(handle),
	addActivityPayment: (activityId, payload) =>
		fetch(`${BASE}/activities/${activityId}/payments`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	deleteActivityPayment: (activityId, paymentId) =>
		fetch(`${BASE}/activities/${activityId}/payments/${paymentId}`, { method: "DELETE" }).then(handle),
	settleActivityDebt: (activityId, payload) =>
		fetch(`${BASE}/activities/${activityId}/settle`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		}).then(handle),
	toggleActivityComplete: (activityId) =>
		fetch(`${BASE}/activities/${activityId}/toggle-complete`, { method: "PATCH" }).then(handle),
	deleteActivity: (id) => fetch(`${BASE}/activities/${id}`, { method: "DELETE" }).then(handle),
	// Trips / itinerary maker
	getTrips: () => fetch(`${BASE}/trips`).then(handle),
	createTrip: (payload) =>
		fetch(`${BASE}/trips`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	getTrip: (id) => fetch(`${BASE}/trips/${id}`).then(handle),
	updateTrip: (id, payload) =>
		fetch(`${BASE}/trips/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	deleteTrip: (id) => fetch(`${BASE}/trips/${id}`, { method: "DELETE" }).then(handle),
	addTripItem: (tripId, payload) =>
		fetch(`${BASE}/trips/${tripId}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	updateTripItem: (id, payload) =>
		fetch(`${BASE}/trips/items/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	deleteTripItem: (id) => fetch(`${BASE}/trips/items/${id}`, { method: "DELETE" }).then(handle),
	moveTripItem: (id, direction) =>
		fetch(`${BASE}/trips/items/${id}/move`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ direction }) }).then(handle),
	addTripDay: (tripId, payload) =>
		fetch(`${BASE}/trips/${tripId}/days`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	deleteTripDay: (tripId, dayId, mode) =>
		fetch(`${BASE}/trips/${tripId}/days/${dayId}?mode=${mode}`, { method: "DELETE" }).then(handle),
	// Trips: running a trip
	startTrip: (id, people) =>
		fetch(`${BASE}/trips/${id}/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ people }) }).then(handle),
	addTripPerson: (tripId, name) =>
		fetch(`${BASE}/trips/${tripId}/people`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).then(handle),
	renameTripPerson: (personId, name) =>
		fetch(`${BASE}/trips/people/${personId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).then(handle),
	deleteTripPerson: (personId) => fetch(`${BASE}/trips/people/${personId}`, { method: "DELETE" }).then(handle),
	setItemPayments: (itemId, payload) =>
		fetch(`${BASE}/trips/items/${itemId}/payments`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	addTripTransfer: (tripId, payload) =>
		fetch(`${BASE}/trips/${tripId}/transfers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	updateTripTransfer: (id, payload) =>
		fetch(`${BASE}/trips/transfers/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(handle),
	deleteTripTransfer: (id) => fetch(`${BASE}/trips/transfers/${id}`, { method: "DELETE" }).then(handle),
};
