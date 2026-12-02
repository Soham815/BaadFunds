# Running BaadFunds: on your machine vs deployed

The same code runs both places; only the settings differ.

## On your machine (localhost)

1. `backend/.env` — copy `backend/.env.example`, fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Keep `PORT=4000`.
   (Using a separate Supabase project for local work keeps test data away from the real one.)
2. From the project root: `npm run install:all`, then `npm run dev`.
3. Open http://localhost:5173. That's it — **you don't need `VITE_API_URL`**. `frontend/.env.development` leaves it blank, so the
   site sends `/api` calls to the dev proxy, which forwards them to http://localhost:4000.

Optional, in `frontend/.env.local` (never committed):

| Setting | What it does |
|---|---|
| `VITE_DEV_API_TARGET=http://localhost:4100` | point the dev proxy at a different local backend |
| `VITE_DEV_PORT=5174` | run the site on another port |
| `VITE_DEV_HOST=true` | open the site to your phone on the same Wi-Fi (`http://<your-computer's-IP>:5173`) |

Running **two projects at once** (e.g. BaadFunds and the Expense Tracker)? Both default to port 4000 and the second backend can't start.
Give one of them `PORT=4100` in its `backend/.env` and `VITE_DEV_API_TARGET=http://localhost:4100` in its `frontend/.env.local`.

"Use my location" in Trips only works on `http://localhost` or `https` — not on a plain-http network address.

## Deployed (Netlify + Render)

| Where | Setting | Value |
|---|---|---|
| Render (Environment) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`, … | same names as `backend/.env.example`. **Don't set `PORT`.** |
| Render (optional) | `CORS_ORIGINS` | your Netlify URL, e.g. `https://your-site.netlify.app` — locks the API to your site (localhost still works) |
| Netlify (Environment) or `frontend/.env.production` | `VITE_API_URL` | your Render URL, no trailing slash |
| same | `VITE_BAAD_WHATSAPP_NUMBER`, `VITE_BAADFUNDS_URL` | see `frontend/.env.production.example` |

Vite bakes `VITE_*` values in **when it builds**, so after changing one, rebuild and redeploy the frontend. Backend changes need a Render redeploy.

## Which frontend env file is used when

| Command | Files read (later wins) |
|---|---|
| `npm run dev` | `.env` → `.env.local` → `.env.development` → `.env.development.local` |
| `npm run build` | `.env` → `.env.local` → `.env.production` → `.env.production.local` |

If the app says it "can't reach the API", check `VITE_API_URL` first (no trailing slash, and it must be the backend — not the site's own address).
