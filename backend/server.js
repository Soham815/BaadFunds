import express from "express";
import cors from "cors";
import dotenv from "dotenv";
dotenv.config();

import plansRouter from "./routes/plans.js";
import investmentsRouter from "./routes/investments.js";
import paymentsRouter from "./routes/payments.js";
import withdrawalsRouter from "./routes/withdrawals.js";
import loansRouter from "./routes/loans.js";
import couponsRouter from "./routes/coupons.js";
import adminRouter from "./routes/admin.js";
import chatbotRouter from "./routes/chatbot.js";
import todosRouter from "./routes/todos.js";
import wantsRouter from "./routes/wants.js";
import hangoutsRouter from "./routes/hangouts.js";
import uploadsRouter from "./routes/uploads.js";
import tripsRouter from "./routes/trips.js";
import expensesRouter from "./routes/expenses.js";
import friendsRouter from "./routes/friends.js";
import activitiesRouter from "./routes/activities.js";

const app = express();
// CORS: with CORS_ORIGINS unset, any origin is allowed (as before). Set it to a comma-separated list
// (e.g. your Netlify URL) to lock a deployed backend down; localhost is always allowed so local dev keeps working.
const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean);
const isLocalhost = (o) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o);
app.use(
	cors({
		origin: (origin, cb) => cb(null, !origin || allowedOrigins.length === 0 || isLocalhost(origin) || allowedOrigins.includes(origin)),
	})
);
app.use(express.json());

app.get("/api/health", (req, res) => res.json({ ok: true, project: "BaadFunds" }));

app.use("/api/plans", plansRouter);
app.use("/api/investments", investmentsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/withdrawals", withdrawalsRouter);
app.use("/api/loans", loansRouter);
app.use("/api/coupons", couponsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/chatbot", chatbotRouter);
app.use("/api/todos", todosRouter);
app.use("/api/wants", wantsRouter);
app.use("/api/hangouts", hangoutsRouter);
app.use("/api/uploads", uploadsRouter);
app.use("/api/trips", tripsRouter);
app.use("/api/expenses", expensesRouter);
app.use("/api/friends", friendsRouter);
app.use("/api/activities", activitiesRouter);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
	console.log(`🐷 BaadFunds backend running on http://localhost:${PORT}`);
});
