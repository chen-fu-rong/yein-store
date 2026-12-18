#!/usr/bin/env python3
"""Reconcile local Bambuddy and Spoolman data with Yein Store."""

import json
import logging
import os
import ssl
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urljoin
from urllib.request import Request, urlopen


def load_env_file(path):
    if not path.is_file():
        return

    loaded = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        name, separator, value = line.partition("=")
        name = name.strip()
        if not separator or not name:
            continue

        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        loaded[name] = value

    # Last line wins for duplicate keys, but real process environment wins over .env.
    for name, value in loaded.items():
        if name not in os.environ:
            os.environ[name] = value


load_env_file(Path(__file__).resolve().with_name(".env"))


def env_int(name, default, minimum):
    raw = os.environ.get(name, "").strip()
    try:
        return max(minimum, int(raw or default))
    except ValueError:
        return default


def valid_log_level(name, default="INFO"):
    level = os.environ.get(name, "").strip().upper()
    return level if isinstance(getattr(logging, level, None), int) else default


LOG = logging.getLogger("yein-studio-sync")
SYNC_INTERVAL_SECONDS = env_int("SYNC_INTERVAL_SECONDS", 300, 10)
STATE_PATH = Path(os.environ.get("STATE_PATH", "state.json"))
if not STATE_PATH.is_absolute():
    STATE_PATH = Path(__file__).resolve().parent / STATE_PATH
RETRY_ATTEMPTS = 5


def required_env(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} must be configured")
    return value.rstrip("/") if name.endswith("_URL") else value


BAMBUDDY_URL = required_env("BAMBUDDY_URL")
BAMBUDDY_API_KEY = required_env("BAMBUDDY_API_KEY")
SPOOLMAN_URL = required_env("SPOOLMAN_URL")
YEIN_SYNC_URL = os.environ.get(
    "YEIN_SYNC_URL", "https://yein.store/api/sync/reconcile"
).strip()
STUDIO_SYNC_SECRET = required_env("STUDIO_SYNC_SECRET")


def iso_datetime(value):
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()
    if isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            return parsed.astimezone(timezone.utc).isoformat()
        except ValueError:
            return None
    return None


def read_cursor():
    if STATE_PATH.exists():
        try:
            state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            cursor = iso_datetime(state.get("last_synced_at")) if isinstance(state, dict) else None
            if cursor:
                return cursor
        except (OSError, ValueError, TypeError, AttributeError) as error:
            LOG.warning("Could not read the sync cursor (%s); starting with a 7-day lookback.", error)
    return (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()


def write_cursor(cursor):
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = STATE_PATH.with_suffix(STATE_PATH.suffix + ".tmp")
    temporary_path.write_text(
        json.dumps({"last_synced_at": cursor}, indent=2) + "\n",
        encoding="utf-8",
    )
    temporary_path.replace(STATE_PATH)


TLS12_CONTEXT = ssl.create_default_context()
if hasattr(ssl, "TLSVersion"):
    TLS12_CONTEXT.maximum_version = ssl.TLSVersion.TLSv1_2


def _open_json(request, timeout=30, context=None):
    options = {"timeout": timeout}
    if context is not None:
        options["context"] = context
    with urlopen(request, **options) as response:
        content = response.read()
        return response.status, json.loads(content) if content else {}


def request_json(url, headers=None, payload=None):
    request_headers = dict(headers or {})
    body = None
    if payload is not None:
        body = json.dumps(payload).encode("utf-8")
        request_headers["Content-Type"] = "application/json"
    request = Request(url, data=body, headers=request_headers)
    try:
        try:
            return _open_json(request, timeout=12)
        except HTTPError:
            raise
        except (ssl.SSLError, URLError, TimeoutError, OSError) as error:
            # Some Windows/Docker/VPN networks drop TLS 1.3 handshakes; TLS 1.2
            # to the same host still works, so fall back once before giving up.
            if not url.lower().startswith("https://"):
                raise
            LOG.warning("HTTPS request to %s failed (%s); retrying with TLS 1.2.", url, error)
            return _open_json(request, timeout=30, context=TLS12_CONTEXT)
    except HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        LOG.error("HTTP %s for %s: %s", error.code, url, details)
        raise


def list_payload(payload, keys):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in keys:
            value = payload.get(key)
            if isinstance(value, list):
                return value
    raise ValueError(f"Unexpected list response; expected one of {', '.join(keys)}")


def fetch_spools():
    _, payload = request_json(
        urljoin(SPOOLMAN_URL + "/", "api/v1/spool"),
        headers={"Accept": "application/json"},
    )
    raw_spools = list_payload(payload, ("spools", "items", "data"))
    spools = []
    price_by_id = {}

    for spool in raw_spools:
        if not isinstance(spool, dict):
            continue
        filament = spool.get("filament")
        if not isinstance(filament, dict):
            filament = {}
        spool_id = spool.get("id")
        initial_weight = spool.get("initial_weight", filament.get("weight", 0))
        remaining_weight = spool.get(
            "remaining_weight", spool.get("remaining_grams", 0)
        )
        price = spool.get("price")
        if price is None:
            price = filament.get("price", 0)
        try:
            spool_id = int(spool_id)
            initial_weight = max(0.0, float(initial_weight or 0))
            remaining_weight = max(0.0, float(remaining_weight or 0))
            price = max(0.0, float(price or 0))
        except (TypeError, ValueError):
            continue
        name = filament.get("name") or spool.get("name")
        material = filament.get("material") or "Unknown"
        if not name or initial_weight <= 0:
            continue
        item = {
            "spoolman_id": spool_id,
            "vendor": filament.get("vendor"),
            "material": str(material),
            "name": str(name),
            "color_hex": filament.get("color_hex") or "#CBD5E1",
            "initial_weight_grams": initial_weight,
            "remaining_grams": remaining_weight,
            "price_mmk": price,
            "is_low_stock": remaining_weight < initial_weight * 0.2,
        }
        spools.append(item)
        price_by_id[spool_id] = (price, initial_weight)
    return spools, price_by_id


def archive_items(payload):
    archives = list_payload(payload, ("prints", "archives", "items", "data"))
    for archive in archives:
        if not isinstance(archive, dict):
            continue
        archive_id = archive.get("bambuddy_archive_id", archive.get("archive_id", archive.get("id")))
        nested_runs = archive.get("runs")
        if isinstance(nested_runs, list) and nested_runs:
            for index, run in enumerate(nested_runs):
                if isinstance(run, dict):
                    yield archive_id, run, index
        else:
            yield archive_id, archive, 0


def normalized_status(value):
    status = str(value or "").lower()
    if status in ("printing", "running", "started"):
        return "printing"
    if status in ("completed", "complete", "finished", "success", "succeeded"):
        return "completed"
    if status in ("failed", "error"):
        return "failed"
    # Bambuddy labels user-cancelled prints "aborted".
    if status in ("cancelled", "canceled", "aborted"):
        return "cancelled"
    return None


def archive_run_id(raw, index):
    # Archive list items expose the run id as `id`; an in-progress archive
    # detail has `run_id: null` and the active run under `latest_run_id`.
    for key in ("bambuddy_run_id", "run_id", "latest_run_id", "id"):
        value = raw.get(key)
        if value is not None:
            return int(value)
    return index


def normalize_duration(raw, status, started_at):
    for key in ("duration_sec", "print_duration", "duration_seconds", "actual_time_seconds"):
        value = raw.get(key)
        if value is not None:
            return max(0, int(float(value)))
    if status == "printing":
        # A running archive has no actual duration yet; Bambuddy reports the
        # slicer estimate (the "est. 5h 32m" it shows in its UI).
        for key in ("time_estimate_seconds", "print_time_seconds", "estimate_seconds"):
            value = raw.get(key)
            if value is not None:
                return max(0, int(float(value)))
        if started_at:
            try:
                started = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
            except ValueError:
                return 0
            return max(0, int((datetime.now(timezone.utc) - started).total_seconds()))
    return 0


def normalize_runs(payload, spool_prices):
    runs = []
    archive_times = []
    for archive_id, raw, index in archive_items(payload):
        if not isinstance(raw, dict):
            continue
        try:
            archive_id = int(archive_id)
            run_id = archive_run_id(raw, index)
        except (TypeError, ValueError):
            continue

        filename = (
            raw.get("print_name")
            or raw.get("filename")
            or raw.get("file_name")
            or raw.get("gcode_file")
        )
        status = normalized_status(raw.get("status", raw.get("state")))
        if not filename or not status:
            continue

        started_at = iso_datetime(raw.get("started_at", raw.get("start_time")))
        completed_at = iso_datetime(raw.get("completed_at", raw.get("end_time")))
        try:
            actual_grams = max(
                0.0,
                float(raw.get("actual_grams", raw.get("used_filament_grams", raw.get("filament_used_grams", 0))) or 0),
            )
            duration_sec = normalize_duration(raw, status, started_at)
            spoolman_id = raw.get("spoolman_id", raw.get("spool_id"))
            spoolman_id = int(spoolman_id) if spoolman_id is not None else None
        except (TypeError, ValueError):
            continue

        filament_cost = raw.get("filament_cost")
        if filament_cost is None and spoolman_id in spool_prices:
            price, initial_weight = spool_prices[spoolman_id]
            filament_cost = actual_grams * price / initial_weight if initial_weight > 0 else 0
        if filament_cost is None:
            # Bambuddy reports its own per-print cost when the spool price is known locally.
            filament_cost = raw.get("cost")
        try:
            filament_cost = max(0.0, float(filament_cost or 0))
        except (TypeError, ValueError):
            filament_cost = 0.0

        # Bambuddy keeps electricity and printer wear separate from `cost`
        # (which is filament only); pass them through when measured so the
        # webapp can use the real figures instead of its flat estimate.
        energy_cost = raw.get("energy_cost")
        wear_cost = raw.get("wear_cost")
        try:
            energy_cost = max(0.0, float(energy_cost)) if energy_cost is not None else None
        except (TypeError, ValueError):
            energy_cost = None
        try:
            wear_cost = max(0.0, float(wear_cost)) if wear_cost is not None else None
        except (TypeError, ValueError):
            wear_cost = None

        for run_time in (started_at, completed_at):
            if run_time:
                archive_times.append(run_time)
        runs.append(
            {
                "bambuddy_archive_id": archive_id,
                "bambuddy_run_id": run_id,
                "filename": str(filename),
                "status": status,
                "spoolman_id": spoolman_id,
                "actual_grams": actual_grams,
                "filament_cost": filament_cost,
                "energy_cost": energy_cost,
                "wear_cost": wear_cost,
                "duration_sec": duration_sec,
                "started_at": started_at,
                "completed_at": completed_at,
            }
        )
    return runs, max(archive_times) if archive_times else None


def fetch_printer_statuses():
    endpoint = urljoin(BAMBUDDY_URL + "/", "api/v1/printers/")
    try:
        _, payload = request_json(endpoint, headers={"X-API-Key": BAMBUDDY_API_KEY})
    except (HTTPError, URLError, TimeoutError, ValueError, OSError):
        return []

    try:
        printers = list_payload(payload, ("printers", "items", "data"))
    except ValueError:
        return []

    statuses = []
    for printer in printers:
        if not isinstance(printer, dict):
            continue
        printer_id = printer.get("id")
        if not isinstance(printer_id, (str, int)) or not str(printer_id).strip():
            continue

        status_endpoint = urljoin(
            BAMBUDDY_URL + "/",
            f"api/v1/printers/{quote(str(printer_id), safe='')}/status",
        )
        try:
            _, status = request_json(
                status_endpoint,
                headers={"X-API-Key": BAMBUDDY_API_KEY},
            )
        except (HTTPError, URLError, TimeoutError, ValueError, OSError):
            continue

        if isinstance(status, dict):
            statuses.append(status)
    return statuses


def printer_online(statuses=None):
    if statuses is None:
        statuses = fetch_printer_statuses()
    return any(status.get("connected") is True for status in statuses)


def fetch_active_archives(statuses):
    # Bambuddy's archives list only returns finished prints. The archive that
    # is currently printing is linked from the printer status instead.
    archives = []
    seen = set()
    for status in statuses:
        archive_id = status.get("current_archive_id")
        if archive_id is None:
            continue
        try:
            archive_id = int(archive_id)
        except (TypeError, ValueError):
            continue
        if archive_id in seen:
            continue
        seen.add(archive_id)

        endpoint = urljoin(
            BAMBUDDY_URL + "/",
            f"api/v1/archives/{quote(str(archive_id), safe='')}",
        )
        try:
            _, archive = request_json(
                endpoint,
                headers={"X-API-Key": BAMBUDDY_API_KEY, "Accept": "application/json"},
            )
        except (HTTPError, URLError, TimeoutError, ValueError, OSError) as error:
            LOG.warning("Could not fetch active archive %s (%s).", archive_id, error)
            continue

        if isinstance(archive, dict) and normalized_status(archive.get("status")) == "printing":
            archives.append(archive)
    return archives


def post_batch_with_retry(batch):
    headers = {
        "Authorization": f"Bearer {STUDIO_SYNC_SECRET}",
        "Accept": "application/json",
    }
    for attempt in range(RETRY_ATTEMPTS):
        try:
            status, response = request_json(YEIN_SYNC_URL, headers=headers, payload=batch)
            if status != 200:
                raise RuntimeError(f"Yein sync returned HTTP {status}")
            return response
        except HTTPError as error:
            if 400 <= error.code < 500:
                raise RuntimeError(f"Yein sync rejected the batch with HTTP {error.code}") from error
            last_error = error
        except (URLError, TimeoutError, OSError, ValueError, RuntimeError) as error:
            last_error = error

        if attempt + 1 < RETRY_ATTEMPTS:
            delay = min(60, 2 ** attempt)
            LOG.warning("Sync request failed (%s); retrying in %ss.", last_error, delay)
            time.sleep(delay)
    raise RuntimeError(f"Sync failed after {RETRY_ATTEMPTS} attempts: {last_error}")


def synchronize_once(cursor):
    started_at = datetime.now(timezone.utc).isoformat()
    date_to = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    query = urlencode({"date_from": cursor[:10], "date_to": date_to})
    archives_url = urljoin(BAMBUDDY_URL + "/", "api/v1/archives/prints") + "?" + query
    _, archive_payload = request_json(
        archives_url,
        headers={"X-API-Key": BAMBUDDY_API_KEY, "Accept": "application/json"},
    )
    try:
        spools, spool_prices = fetch_spools()
    except (HTTPError, URLError, TimeoutError, ValueError, OSError) as error:
        # Do not block print-run syncing just because Spoolman is offline.
        LOG.warning("Could not reach Spoolman (%s); syncing print runs without spool data.", error)
        spools, spool_prices = [], {}
    runs, last_archive_time = normalize_runs(archive_payload, spool_prices)
    printer_statuses = fetch_printer_statuses()
    active_archives = fetch_active_archives(printer_statuses)
    if active_archives:
        active_runs, _ = normalize_runs({"items": active_archives}, spool_prices)
        seen_runs = {(run["bambuddy_archive_id"], run["bambuddy_run_id"]) for run in runs}
        for run in active_runs:
            key = (run["bambuddy_archive_id"], run["bambuddy_run_id"])
            if key not in seen_runs:
                seen_runs.add(key)
                runs.append(run)
    batch = {
        "runs": runs,
        "spools": spools,
        "printer_online": printer_online(printer_statuses),
        "last_archive_time": last_archive_time,
    }
    response = post_batch_with_retry(batch)
    if not isinstance(response, dict) or response.get("ok") is not True:
        raise RuntimeError("Yein sync returned an unexpected response.")
    write_cursor(started_at)
    return len(runs), len(spools)


def main():
    once = "--once" in sys.argv[1:] or os.environ.get("SYNC_ONCE") == "1"
    logging.basicConfig(
        level=valid_log_level("LOG_LEVEL"),
        format="%(asctime)s %(levelname)s %(message)s",
    )
    cursor = read_cursor()
    LOG.info("Starting studio sync with cursor %s (interval=%ss)", cursor, SYNC_INTERVAL_SECONDS)
    consecutive_failures = 0
    while True:
        cycle_started = time.monotonic()
        try:
            runs_count, spools_count = synchronize_once(cursor)
            cursor = read_cursor()
            consecutive_failures = 0
            LOG.info("Synchronized %s print runs and %s spools.", runs_count, spools_count)
            if once:
                return 0
        except Exception as error:  # Keep the sidecar alive; cursor advances only after HTTP 200.
            consecutive_failures += 1
            backoff = min(300, SYNC_INTERVAL_SECONDS * (2 ** min(consecutive_failures - 1, 3)))
            LOG.exception(
                "Studio sync failed; retaining cursor %s (failure #%s, next retry in %ss): %s",
                cursor,
                consecutive_failures,
                backoff,
                error,
            )
            if once:
                return 1
            time.sleep(backoff)
            continue

        elapsed = time.monotonic() - cycle_started
        time.sleep(max(0, SYNC_INTERVAL_SECONDS - elapsed))


if __name__ == "__main__":
    sys.exit(main())
