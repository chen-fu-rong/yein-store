import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildStudioReport,
  type StudioReportOptions,
} from "@/lib/studio-reports";

export type GoogleSheetsSyncResult =
  | { ok: true; skipped: false; orders: number; expenses: number }
  | { ok: false; skipped: true; orders: 0; expenses: 0 };

function getSafeAppsScriptRedirect(current: URL, location: string | null): URL | null {
  if (!location) return null;
  let next: URL;
  try {
    next = new URL(location, current);
  } catch {
    return null;
  }
  if (next.protocol !== "https:" || next.username || next.password) return null;
  // Google Apps Script web apps answer a POST with a 302 to the output host.
  // Allow only that documented hop; every other redirect stays blocked.
  if (current.hostname !== "script.google.com" || next.hostname !== "script.googleusercontent.com") {
    return null;
  }
  return next;
}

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
  const body = JSON.stringify({
    secret,
    periodLabel: report.periodLabel,
    syncedAt: new Date().toISOString(),
    summary: report.summary,
    orders: report.orders,
    expenses: report.expenses,
  });
  const timeoutSignal = AbortSignal.timeout(15_000);
  let response = await fetch(target, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    redirect: "manual",
    signal: timeoutSignal,
  });
  if (response.status >= 300 && response.status < 400) {
    const redirected = getSafeAppsScriptRedirect(target, response.headers.get("location"));
    if (!redirected) {
      throw new Error("Google Sheets webhook attempted to redirect the request.");
    }
    const preservePost = response.status === 307 || response.status === 308;
    response = await fetch(redirected, {
      method: preservePost ? "POST" : "GET",
      headers: preservePost ? { "Content-Type": "application/json" } : undefined,
      body: preservePost ? body : undefined,
      redirect: "manual",
      signal: timeoutSignal,
    });
  }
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
