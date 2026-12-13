# Deploying to Vercel

The FastAPI backend serves the static frontend from `chat-frontend/`, so the
whole app is **one Vercel project** (a single FastAPI function plus static assets
on the CDN) with an **external Postgres** database (Neon's free tier works well).

Why external: Vercel Functions are stateless and short-lived, so the database
lives outside the deployment. Neon's free tier has no expiry.

## What is configured for production

- `app/main.py` already exposes the `app` FastAPI instance at a supported
  entrypoint, so Vercel detects it automatically — no `api/index.py` wrapper and
  no build command are needed.
- `chat-frontend/` is mounted with `StaticFiles`; Vercel promotes it to the CDN
  at build time. API and `/ws` routes are declared before the mount, so they win.
- `chat-frontend/script.js` uses same-origin relative paths (`/login`, `/users/`)
  and switches between `ws://` and `wss://` automatically.
- `vercel.json` raises the function's `maxDuration` to 300s. WebSocket
  connections follow the function duration, so this is the time before a
  reconnect is required.
- `.python-version` pins Python `3.14` (Vercel supports 3.12, 3.13 and 3.14).
- `app/config.py` + `app/database.py` support an optional `DATABASE_SSL_MODE`;
  Neon requires TLS, so production sets it to `require`.
- `requirements.txt` is a normal pip-installable file.
- `.env.example` documents every environment variable.

## Step 1 — Create the Neon database (free)

1. Sign up at <https://neon.tech> (GitHub OAuth) → **New project**.
2. Pick a region close to your Vercel function region (default `iad1`,
   US East) if offered.
3. Copy the connection string, e.g.
   `postgresql://user:password@ep-xxx.region.aws.neon.tech/dbname?sslmode=require`
   You'll split it into the 5 `DATABASE_*` values in Step 3.

## Step 2 — Import the project into Vercel

1. Push this repo to GitHub.
2. <https://vercel.com/new> → import the repo. Keep the root directory as the
   repo root; Vercel detects the FastAPI app and needs no build command.
3. Or deploy from the CLI: `npx vercel` (first run links/creates the project).

## Step 3 — Set environment variables

Project → **Settings** → **Environment Variables** (add to Production, and
Preview/Development if you want those deployments to work too):

| Variable | Value |
|---|---|
| `DATABASE_HOSTNAME` | `ep-xxx.region.aws.neon.tech` |
| `DATABASE_PORT` | `5432` |
| `DATABASE_NAME` | `dbname` |
| `DATABASE_USERNAME` | `user` |
| `DATABASE_PASSWORD` | `password` |
| `DATABASE_SSL_MODE` | `require` |
| `SECRET_KEY` | long random string (`openssl rand -hex 32`) |
| `ALGORITHM` | `HS256` |
| `EXPIRATION_TIME` | `30` |
| `CORS_ORIGINS` | `https://your-app.vercel.app` |

Then redeploy (Deployments → ⋯ → **Redeploy**) so the new variables take effect.

## Step 4 — Verify

- `https://your-app.vercel.app/health` → `{"status":"ok"}`
- Register an account, log in, send a message (confirms `wss://` and that the
  tables were auto-created on first boot).

## Step 5 — Custom domain (connect.subhechhyasigdel.com.np via Cloudflare)

1. In Vercel: Project → **Settings** → **Domains** → add
   `connect.subhechhyasigdel.com.np` if it is not listed yet. Vercel then shows
   the DNS record it expects (for a subdomain, a CNAME such as
   `cname.vercel-dns.com`).
2. In Cloudflare: select the `subhechhyasigdel.com.np` zone → **DNS** →
   **Records**:
   - Delete any existing `A`, `AAAA` or `CNAME` record whose name is `connect`.
   - Add a **CNAME** record:
     - Name: `connect`
     - Target: the value Vercel shows (e.g. `cname.vercel-dns.com`)
     - Proxy status: **DNS only** (grey cloud) for the first verification
     - TTL: Auto
3. Wait a few minutes, then press **Refresh** on the Vercel Domains page.
   Vercel issues the TLS certificate automatically once the CNAME resolves.
4. Set `CORS_ORIGINS` to `https://connect.subhechhyasigdel.com.np` (keep the
   `.vercel.app` URL too if you still use it, comma-separated) and redeploy.
5. Open <https://connect.subhechhyasigdel.com.np/health> → `{"status":"ok"}`,
   then log in and send a message to confirm `wss://` works.

Notes:
- Keep the record **DNS only** unless you specifically want Cloudflare's proxy.
  If you enable the orange cloud, set Cloudflare SSL/TLS mode to
  **Full (strict)** to avoid redirect loops; WebSockets still work through it.
- Do not create an `A` record for the subdomain.

## Post-deploy notes

- `SECRET_KEY` must be unique to production; never reuse the dev key.
- Access tokens last `EXPIRATION_TIME` (30) minutes.
- WebSockets are supported on all Vercel plans (Fluid compute is required and is
  the default for projects created after April 23, 2025). A connection closes
  when the function hits its max duration (300s on Hobby) and the frontend's
  reconnect logic handles that.
- The connection manager keeps presence in memory, so a broadcast reaches only
  clients pinned to the same function instance. If you expect many concurrent
  users, coordinate through Redis (Vercel Marketplace) instead.
- The first request after idle pays a cold start (a few seconds).
- Tables are created on startup via `SQLModel.metadata.create_all`, because the
  repo has no Alembic migration scripts yet.
- Neon free tier: 10 projects, 0.5 GB storage, no expiry; compute auto-suspends
  after idle and wakes in seconds.

## Local development (unchanged)

```bash
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then edit it
uvicorn app.main:app --reload
```
