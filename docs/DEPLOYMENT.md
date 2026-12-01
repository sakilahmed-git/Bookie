# Deployment

## Docker (simplest)
```powershell
docker compose up --build          # web http://localhost:3000, API http://localhost:8000
$env:BOOKIE_LLM_API_KEY="sk-..."; docker compose up -d   # optional AI mode
```
Data (SQLite + uploads) lives in the `bookie-data` volume. Back it up with `docker run --rm -v bookie-data:/d -v ${PWD}:/b alpine tar czf /b/bookie-backup.tgz -C /d .`.

## Hosted
1. **API** (Render / Railway / Fly / a VM): build `backend/`, expose port 8000, mount a persistent disk at `BOOKIE_DATA_DIR`. Set `BOOKIE_CORS_ORIGINS=https://your-web-domain`. SQLite needs a single instance with a persistent disk — don't autoscale it.
2. **Web** (Vercel / Netlify / same host): set `NEXT_PUBLIC_API_URL=https://your-api-domain` **at build time**, `npm run build`, `npm start`.
3. Terminate TLS at the platform or a reverse proxy.

## Before exposing it to the internet
Bookie has **no authentication**. Anyone who can reach the API can read, upload and delete documents and read the AI settings status. Put both services behind an authenticating proxy (Cloudflare Access, Caddy/nginx basic auth, Tailscale) and prefer the `BOOKIE_LLM_API_KEY` environment variable over saving the key in the app (the Settings screen stores it in the local database, unencrypted). Add rate limiting upstream if the AI mode is enabled, since every tutor question can spend provider credits.

## Operations
`GET /health` reports API, spaCy model and AI mode. Logs go to stdout. Upgrading: replace the code and restart; the schema is created automatically (`CREATE TABLE IF NOT EXISTS`). There are no migrations yet.
