import { syncToGoogleSheets } from "@/lib/google-sheets-sync";
import { parseStudioReportOptions } from "@/lib/studio-reports";
import { getAdminClient } from "@/lib/supabase/admin-auth";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const { supabase, error } = await getAdminClient();
  if (error) return Response.json({ error: error.message }, { status: error.status });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ ok: false, orders: 0, expenses: 0, error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return Response.json({ ok: false, orders: 0, expenses: 0, error: "Request body must be an object." }, { status: 400 });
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
      { status: 400 },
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
      });
    }
    return Response.json({ ...result, error: null });
  } catch (syncError) {
    console.error("Google Sheets report sync failed:", syncError);
    return Response.json(
      {
        ok: false,
        orders: 0,
        expenses: 0,
        error: syncError instanceof Error ? syncError.message : "Unable to sync Google Sheets.",
      },
      { status: 502 },
    );
  }
}
