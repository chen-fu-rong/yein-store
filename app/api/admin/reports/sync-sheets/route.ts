import { syncToGoogleSheets } from "@/lib/google-sheets-sync";
import { parseStudioReportOptions } from "@/lib/studio-reports";
import { getAdminClient } from "@/lib/supabase/admin-auth";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { ok: false, orders: 0, expenses: 0, error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!isRecord(payload)) {
    return Response.json({ ok: false, orders: 0, expenses: 0, error: "Request body must be an object." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  let options;
  try {
    options = parseStudioReportOptions(
      typeof payload.period === "string" ? payload.period : "all",
      typeof payload.month === "string" ? payload.month : null,
    );
  } catch (validationError) {
    return Response.json(
      {
        ok: false,
        orders: 0,
        expenses: 0,
        error: validationError instanceof Error ? validationError.message : "Invalid report period.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await syncToGoogleSheets(supabase, options);
    if (result.skipped) {
      return Response.json({
        ok: false,
        skipped: true,
        orders: 0,
        expenses: 0,
        error: "Google Sheets sync is not configured.",
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ ...result, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (syncError) {
    console.error("Google Sheets report sync failed:", syncError);
    return Response.json(
      {
        ok: false,
        orders: 0,
        expenses: 0,
        error: "Unable to sync Google Sheets.",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
