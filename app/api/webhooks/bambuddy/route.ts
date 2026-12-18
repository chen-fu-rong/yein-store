import {
  isStudioSyncAuthorized,
  parseStudioPrintRun,
  upsertStudioPrintRun,
} from "@/lib/studio-sync";
import { syncToGoogleSheets } from "@/lib/google-sheets-sync";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringValue(...values: unknown[]) {
  return values.find((value): value is string => typeof value === "string");
}

function numberValue(...values: unknown[]) {
  for (const value of values) {
    const parsed =
      typeof value === "number"
        ? value
        : typeof value === "string" && value.trim()
          ? Number(value)
          : NaN;
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function webhookStatus(value: unknown) {
  if (value === "printing" || value === "completed" || value === "failed" || value === "cancelled") {
    return value;
  }
  if (value === "print_started" || value === "running" || value === "started") return "printing";
  if (
    value === "print_complete" ||
    value === "print_completed" ||
    value === "finished" ||
    value === "success" ||
    value === "succeeded"
  ) {
    return "completed";
  }
  if (value === "print_failed" || value === "error") return "failed";
  // Bambuddy labels user-cancelled prints "aborted".
  if (value === "print_cancelled" || value === "canceled" || value === "aborted") {
    return "cancelled";
  }
  return null;
}

export async function POST(request: Request) {
  if (!isStudioSyncAuthorized(request)) {
    return Response.json({ error: "Unauthorized studio sync request." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return Response.json({ error: "Webhook payload must be an object." }, { status: 400 });
  }

  const run = isRecord(payload.run) ? payload.run : isRecord(payload.data) ? payload.data : payload;
  const event = stringValue(payload.event, payload.event_type, payload.type, run.event, run.type);
  const status = webhookStatus(run.status) ?? webhookStatus(event);
  const normalized = parseStudioPrintRun({
    bambuddy_archive_id: run.bambuddy_archive_id ?? run.archive_id ?? run.archiveId ?? run.id,
    bambuddy_run_id:
      run.bambuddy_run_id ??
      run.run_id ??
      run.runId ??
      run.latest_run_id ??
      run.id ??
      run.index ??
      0,
    filename: stringValue(run.filename, run.file_name, run.gcode_file, run.print_name),
    status,
    spoolman_id: run.spoolman_id ?? run.spool_id ?? null,
    actual_grams: numberValue(run.actual_grams, run.used_filament_grams, run.filament_used_grams) ?? 0,
    filament_cost: numberValue(run.filament_cost, run.cost) ?? 0,
    duration_sec: numberValue(run.duration_sec, run.print_duration, run.duration_seconds) ?? 0,
    started_at: run.started_at ?? run.start_time ?? null,
    completed_at: run.completed_at ?? run.end_time ?? null,
  });

  if (!normalized) {
    return Response.json({ error: "Webhook payload is missing valid archive, filename, status, or run data." }, { status: 400 });
  }

  try {
    const result = await upsertStudioPrintRun(normalized, "webhook");
    const serviceClient = getServiceRoleClient();
    const newestArchiveTime = normalized.completed_at ?? normalized.started_at;
    const healthPayload: Record<string, unknown> = {
      source: "bambuddy",
      last_synced_at: new Date().toISOString(),
      details: { source: "webhook", event: event ?? null, status: normalized.status },
    };
    if (newestArchiveTime) healthPayload.last_archive_time = newestArchiveTime;
    if (normalized.status === "printing") healthPayload.printer_online = true;
    const { error: healthError } = await serviceClient.from("sync_health").upsert(
      healthPayload,
      { onConflict: "source" },
    );
    if (healthError) {
      console.warn("Unable to update sync health after Bambuddy webhook:", healthError.message);
    }
    try {
      await syncToGoogleSheets(serviceClient, { period: "all" });
    } catch (syncError) {
      console.warn("Google Sheets sync after Bambuddy webhook failed:", syncError);
    }
    return Response.json({ ok: true, run: result });
  } catch (error) {
    console.error("Bambuddy webhook sync failed:", error);
    return Response.json({ error: "Unable to synchronize the Bambuddy print run." }, { status: 500 });
  }
}
