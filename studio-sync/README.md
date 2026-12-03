# Yein Studio Sync Sidecar

The sidecar polls Bambuddy and Spoolman from the same Docker network and sends
idempotent batches to `POST /api/sync/reconcile`. It stores its cursor in
`state/state.json` and only moves that cursor after Yein returns HTTP 200.
Transient network failures are retried with exponential backoff; a failed batch
keeps its previous cursor for the next polling cycle.

## Setup

1. Copy `.env.example` to `.env`.
2. Set `BAMBUDDY_API_KEY` and a long random `STUDIO_SYNC_SECRET`. Configure
   Bambuddy with the same API key using the environment variables and persistent
   data settings required by the Bambuddy image/version you run.
3. Check the image-specific Bambuddy and Spoolman volume paths before using the
   example compose file; change them if your selected image uses different paths.
4. Start the stack on the studio machine:

   ```sh
   docker compose --env-file .env -f docker-compose.example.yml up -d
   ```

The example publishes Bambuddy on port `8000` and Spoolman on port `7912` for
LAN access. Do not expose either service directly to the public internet. The
sidecar reaches them by their Compose service names and uses the public Yein
sync endpoint over HTTPS.

## Configuration

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `BAMBUDDY_URL` | Yes | `http://bambuddy:8000` | Bambuddy base URL reachable by the sidecar |
| `BAMBUDDY_API_KEY` | Yes | — | Bambuddy API key, sent as `X-API-Key` |
| `SPOOLMAN_URL` | Yes | `http://spoolman:7912` | Spoolman base URL reachable by the sidecar |
| `YEIN_SYNC_URL` | No | `https://yein.store/api/sync/reconcile` | Reconciliation endpoint |
| `STUDIO_SYNC_SECRET` | Yes | — | Must match the Vercel `STUDIO_SYNC_SECRET` |
| `SYNC_INTERVAL_SECONDS` | No | `300` | Poll interval; minimum 10 seconds |
| `STATE_PATH` | No | `state.json` | Local cursor file path; Compose uses `/state/state.json` |
| `LOG_LEVEL` | No | `INFO` | Python logging level |

The sidecar reads Bambuddy print archives using
`GET /api/v1/archives/prints?date_from=...` and Spoolman spools from
`GET /api/v1/spool`. If the selected Bambuddy build exposes a different printer
status endpoint, the sync still proceeds and reports the printer as offline
until that endpoint responds with an online/idle/printing/ready state.

## Yein configuration

Set these server-side environment variables in Vercel:

- `SUPABASE_SERVICE_ROLE_KEY` — Supabase service-role key used only by server
  sync endpoints. Never add it to a `NEXT_PUBLIC_*` variable.
- `STUDIO_SYNC_SECRET` — shared bearer token used by this sidecar and the
  Bambuddy webhook endpoint.

The local `.env` values for `BAMBUDDY_URL`, `BAMBUDDY_API_KEY`, `SPOOLMAN_URL`,
`YEIN_SYNC_URL`, and `STUDIO_SYNC_SECRET` are read only by the sidecar. Protect
the `.env` and `state/` directory and do not commit real credentials.
