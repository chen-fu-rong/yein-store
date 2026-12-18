import {
  isStudioSyncAuthorized,
  parseFilamentSnapshot,
  parseStudioPrintRun,
  upsertStudioPrintRun,
} from "@/lib/studio-sync";
import { syncToGoogleSheets } from "@/lib/google-sheets-sync";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.runs) ||
    !Array.isArray(payload.spools) ||
    typeof payload.printer_online !== "boolean" ||
    (payload.last_archive_time !== null &&
      payload.last_archive_time !== undefined &&
      (typeof payload.last_archive_time !== "string" ||
        !Number.isFinite(Date.parse(payload.last_archive_time))))
  ) {
    return Response.json({ error: "Provide runs, spools, printer_online, and a valid last_archive_time." }, { status: 400 });
  }

  const runs = payload.runs.map(parseStudioPrintRun);
  const spools = payload.spools.map(parseFilamentSnapshot);
  if (runs.some((run) => run === null) || spools.some((spool) => spool === null)) {
    return Response.json({ error: "The sync batch contains an invalid print run or spool." }, { status: 400 });
  }

  try {
    const supabase = getServiceRoleClient();
    const spoolRows = spools.filter((spool) => spool !== null);
    if (spoolRows.length > 0) {
      const { error } = await supabase
        .from("filament_stock_cache")
        .upsert(spoolRows, { onConflict: "spoolman_id" });
      if (error) throw new Error(`Unable to update filament cache: ${error.message}`);
    }

    const runRows = runs.filter((run) => run !== null);
    for (const run of runRows) {
      await upsertStudioPrintRun(run, "sidecar");
    }

    const { error: healthError } = await supabase.from("sync_health").upsert(
      {
        source: "bambuddy",
        last_synced_at: new Date().toISOString(),
        // A poll with no new archives reports null; keep the newest archive time
        // already on record instead of erasing it.
        ...(payload.last_archive_time ? { last_archive_time: payload.last_archive_time } : {}),
        printer_online: payload.printer_online,
        details: { runs: runRows.length, spools: spoolRows.length },
      },
      { onConflict: "source" },
    );
    if (healthError) throw new Error(`Unable to update sync health: ${healthError.message}`);

    if (runRows.length > 0) {
      try {
        await syncToGoogleSheets(supabase, { period: "all" });
      } catch (syncError) {
        console.warn("Google Sheets sync after studio reconciliation failed:", syncError);
      }
    }

    return Response.json({ ok: true, runs_synced: runRows.length, spools_synced: spoolRows.length });
  } catch (error) {
    console.error("Studio reconciliation failed:", error);
    return Response.json({ error: "Unable to reconcile studio data." }, { status: 500 });
  }
}
