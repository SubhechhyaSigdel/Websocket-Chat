# Deploying to Render

The FastAPI backend serves the static frontend from `chat-frontend/`, so the
whole app is **one free web service** plus an **external Neon Postgres**.
There is no separate frontend build step.

Why external: Render allows only **one free database per workspace**, and this
workspace already uses it on another project. Neon's free tier has no expiry.

## What was changed for production

- `chat-frontend/script.js` — no more hardcoded `http://127.0.0.1:8000`.
  API calls use same-origin relative paths (`/login`, `/users/`) and the socket
  uses `ws://` in dev / `wss://` in production automatically.
- `app/main.py` — tables are created on startup (`SQLModel.metadata.create_all`),
  because the repo has no Alembic migration scripts yet.
- `app/config.py` + `app/database.py` — optional `DATABASE_SSL_MODE` setting;
  Neon requires TLS, so production sets it to `require`. Local dev is unchanged.
- `requirements.txt` — rewritten as a real pip-installable file (the old one
  contained `file:///...` conda paths and could not install anywhere else).
  It is still available in git history: `git show HEAD~1:requirements.txt`.
- `.env.example` — documents every environment variable.
- `render.yaml` — Blueprint for the web service (no database block; the
  `DATABASE_*` credentials live only in the Render dashboard, so blueprint
  syncs never overwrite them and no secrets sit in git).

## Step 1 — Create the Neon database (free)

1. Sign up at <https://neon.tech> (GitHub OAuth) → **New project**.
2. Pick a region near Render's Oregon region (e.g. `us-west-2`) if offered.
3. Copy the connection string, e.g.
   `postgresql://user:password@ep-xxx.region.aws.neon.tech/dbname?sslmode=require`
   You'll split it into the 5 `DATABASE_*` values in Step 3.

## Step 2 — Render Blueprint

1. Push this repo to GitHub.
2. <https://dashboard.render.com> → **Blueprints** → select the repo →
   **Manual sync**. Render reads `render.yaml` and creates the web service
   `chat-with-websocket` (free plan). No database is created.
3. `SECRET_KEY`, `ALGORITHM`, `EXPIRATION_TIME`, `CORS_ORIGINS` and
   `DATABASE_SSL_MODE=require` are set automatically. The `DATABASE_*`
   variables are deliberately absent from `render.yaml` — you add them by
   hand in Step 3, and blueprint syncs never overwrite them.

## Step 3 — Wire the database

Service → **Environment** page → set the five `DATABASE_*` variables from your
Neon connection string:

| Variable | From the Neon URL |
|---|---|
| `DATABASE_HOSTNAME` | `ep-xxx.region.aws.neon.tech` |
| `DATABASE_PORT` | `5432` |
| `DATABASE_NAME` | `dbname` |
| `DATABASE_USERNAME` | `user` |
| `DATABASE_PASSWORD` | `password` |

Save — Render redeploys automatically.

## Step 4 — Verify

- `https://chat-with-websocket.onrender.com/health` → `{"status":"ok"}`
- Register an account, log in, send a message (confirms `wss://` + tables
  were auto-created on first boot).

## Post-deploy notes

- `SECRET_KEY` is auto-generated; never reuse the dev key.
- Access tokens last `EXPIRATION_TIME` (30) minutes — users must sign in again
  after that.
- The free Render service sleeps after ~15 min idle (first load ~30s) and the
  free Neon compute auto-suspends after ~5 min idle (wakes in seconds). The
  frontend's reconnect logic handles both.
- Neon free tier: 10 projects, 0.5 GB storage, no expiry.

## Local development (unchanged)

```bash
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then edit it
uvicorn app.main:app --reload
```
