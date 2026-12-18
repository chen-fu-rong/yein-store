import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildStudioReport,
  type StudioReportOptions,
} from "@/lib/studio-reports";

export type GoogleSheetsSyncResult =
  | { ok: true; skipped: false; orders: number; expenses: number }
  | { ok: false; skipped: true; orders: 0; expenses: 0 };

export async function syncToGoogleSheets(
  supabase: SupabaseClient,
  options: StudioReportOptions = { period: "all" },
): Promise<GoogleSheetsSyncResult> {
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const secret = process.env.GOOGLE_SHEETS_SYNC_SECRET;
  if (!webhookUrl || !secret) {
    return { ok: false, skipped: true, orders: 0, expenses: 0 };
  }

  let target: URL;
  try {
    target = new URL(webhookUrl);
  } catch {
    throw new Error("GOOGLE_SHEETS_WEBHOOK_URL must be a valid URL.");
  }
  if (target.protocol !== "https:" || target.username || target.password) {
    throw new Error("GOOGLE_SHEETS_WEBHOOK_URL must be an HTTPS URL without embedded credentials.");
  }

  const report = await buildStudioReport(supabase, options);
  const response = await fetch(target, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      secret,
      periodLabel: report.periodLabel,
      syncedAt: new Date().toISOString(),
      summary: report.summary,
      orders: report.orders,
      expenses: report.expenses,
    }),
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status >= 300 && response.status < 400) {
    throw new Error("Google Sheets webhook attempted to redirect the request.");
  }
  if (!response.ok) {
    throw new Error(`Google Sheets webhook responded with HTTP ${response.status}.`);
  }

  return {
    ok: true,
    skipped: false,
    orders: report.orders.length,
    expenses: report.expenses.length,
  };
}
