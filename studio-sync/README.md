# Yein Studio Sync Sidecar

The sidecar polls Bambuddy and Spoolman from the studio machine and sends
idempotent batches to `POST /api/sync/reconcile`. It stores its cursor in
`state/state.json` and only moves that cursor after Yein returns HTTP 200.
Transient network failures are retried with exponential backoff; a failed batch
keeps its previous cursor for the next polling cycle.

Spoolman being offline no longer blocks print-run syncing: the batch is sent with
an empty spool list and the existing filament cache is left untouched.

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

### Running without Docker (Windows/macOS)

```sh
cd studio-sync
python sync_sidecar.py            # keep running
python sync_sidecar.py --once     # one cycle, for testing or a scheduled task
```

`STATE_PATH` is resolved relative to the `studio-sync` folder when it is not an
absolute path, so `state/state.json` works no matter which directory you launch
the script from. A scheduled task should run `python sync_sidecar.py --once`
every few minutes, or keep `python sync_sidecar.py` running with NSSM / Task
Scheduler "At startup".

## Configuration

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `BAMBUDDY_URL` | Yes | `http://bambuddy:8000` | Bambuddy base URL reachable by the sidecar |
| `BAMBUDDY_API_KEY` | Yes | - | Bambuddy API key, sent as `X-API-Key` |
| `SPOOLMAN_URL` | Yes | `http://spoolman:7912` | Spoolman base URL reachable by the sidecar |
| `YEIN_SYNC_URL` | No | `https://www.yein.store/api/sync/reconcile` | Reconciliation endpoint |
| `STUDIO_SYNC_SECRET` | Yes | - | Must match the Vercel `STUDIO_SYNC_SECRET` |
| `SYNC_INTERVAL_SECONDS` | No | `300` | Poll interval; minimum 10 seconds |
| `STATE_PATH` | No | `state.json` | Cursor file path; relative paths resolve next to the script |
| `LOG_LEVEL` | No | `INFO` | Python logging level |

The sidecar reads Bambuddy print archives using
`GET /api/v1/archives/prints?date_from=...` and Spoolman spools from
`GET /api/v1/spool`. That archive list only contains finished prints, so the
sidecar also reads each printer's `current_archive_id` from
`GET /api/v1/printers/{id}/status` and fetches that archive to sync the
in-progress print as `printing`; it is updated in place when the print finishes.
Bambuddy archive items are mapped from `print_name`,
`filament_used_grams`, `duration_seconds`, and `cost` (filament only), with the
separate `energy_cost` and `wear_cost` fields forwarded when Bambuddy measured
them. A running print has no logged duration or energy yet, so its duration is
Bambuddy's slicer estimate (`print_time_seconds`) and the webapp estimates its
electricity/wear cost until the run completes. The `aborted` status is
treated as cancelled. If the selected Bambuddy build exposes a different printer
status endpoint, the sync still proceeds and reports the printer as offline
until that endpoint responds with an online/idle/printing/ready state.

## Yein configuration

Set these server-side environment variables in Vercel:

- `SUPABASE_SERVICE_ROLE_KEY` - Supabase service-role key used only by server
  sync endpoints. Never add it to a `NEXT_PUBLIC_*` variable.
- `STUDIO_SYNC_SECRET` - shared bearer token used by this sidecar and the
  Bambuddy webhook endpoint. It must be exactly the same value on both sides.

The local `.env` values for `BAMBUDDY_URL`, `BAMBUDDY_API_KEY`, `SPOOLMAN_URL`,
`YEIN_SYNC_URL`, and `STUDIO_SYNC_SECRET` are read only by the sidecar. Protect
the `.env` and `state/` directory and do not commit real credentials.

## Troubleshooting

Run one cycle and read the log:

```sh
python sync_sidecar.py --once
```

| Symptom | Likely cause |
| --- | --- |
| `HTTP 401` from Yein | `STUDIO_SYNC_SECRET` in `.env` does not match Vercel |
| `Could not reach Spoolman` | Spoolman is not running; print runs still sync |
| `URLError` on Bambuddy | Wrong `BAMBUDDY_URL` or Bambuddy is stopped |
| `SSL: UNEXPECTED_EOF_WHILE_READING` / handshake timeout to Yein | Docker/WSL or VPN drops TLS 1.3; the sidecar retries the request over TLS 1.2 automatically |
| POS still shows `Sync stale` | the sidecar is not running, or its last batch failed |

`sync_health.last_synced_at` should update on every successful `--once` run. The
POS indicator treats a last sync older than 20 minutes as stale.

Do not duplicate keys in `.env`: with duplicate lines the last one silently wins.
