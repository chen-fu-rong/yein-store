import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

export type SyncSource = "webhook" | "sidecar" | "manual";
export type PrintRunStatus = "printing" | "completed" | "failed" | "cancelled";

export type StudioPrintRun = {
  bambuddy_archive_id: number;
  bambuddy_run_id: number;
  filename: string;
  status: PrintRunStatus;
  spoolman_id: number | null;
  actual_grams: number;
  filament_cost: number;
  energy_cost: number | null;
  wear_cost: number | null;
  duration_sec: number;
  started_at: string | null;
  completed_at: string | null;
};

// Flat P&L estimate (MMK/hour) used only when Bambuddy has no measured
// electricity or wear cost for a run.
const ESTIMATED_POWER_WEAR_COST_PER_HOUR = 45 + 300;

export type FilamentSnapshot = {
  spoolman_id: number;
  vendor: string | null;
  material: string;
  name: string;
  color_hex: string;
  initial_weight_grams: number;
  remaining_grams: number;
  price_mmk: number;
  is_low_stock: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function validDate(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function validStatus(value: unknown): value is PrintRunStatus {
  return value === "printing" || value === "completed" || value === "failed" || value === "cancelled";
}

export function isStudioSyncAuthorized(request: Request) {
  const configuredSecret = process.env.STUDIO_SYNC_SECRET;
  const authorization = request.headers.get("authorization");
  if (!configuredSecret || !authorization) return false;

  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  if (!match) return false;

  const providedDigest = createHash("sha256").update(match[1]).digest();
  const configuredDigest = createHash("sha256").update(configuredSecret).digest();
  return timingSafeEqual(providedDigest, configuredDigest);
}

export function parseStudioPrintRun(value: unknown): StudioPrintRun | null {
  if (!isRecord(value)) return null;
  const archiveId = finiteNumber(value.bambuddy_archive_id);
  const runId = finiteNumber(value.bambuddy_run_id ?? 0);
  const actualGrams = finiteNumber(value.actual_grams ?? 0);
  const filamentCost = finiteNumber(value.filament_cost ?? 0);
  const energyCost =
    value.energy_cost === null || value.energy_cost === undefined
      ? null
      : finiteNumber(value.energy_cost);
  const wearCost =
    value.wear_cost === null || value.wear_cost === undefined ? null : finiteNumber(value.wear_cost);
  const durationSec = finiteNumber(value.duration_sec ?? 0);
  const hasSpoolmanId = value.spoolman_id !== null && value.spoolman_id !== undefined;
  const spoolmanId = hasSpoolmanId ? finiteNumber(value.spoolman_id) : null;

  if (
    archiveId === null ||
    !Number.isSafeInteger(archiveId) ||
    archiveId < 0 ||
    runId === null ||
    !Number.isSafeInteger(runId) ||
    runId < 0 ||
    actualGrams === null ||
    actualGrams < 0 ||
    filamentCost === null ||
    filamentCost < 0 ||
    (energyCost !== null && energyCost < 0) ||
    (wearCost !== null && wearCost < 0) ||
    durationSec === null ||
    !Number.isInteger(durationSec) ||
    durationSec < 0 ||
    (hasSpoolmanId &&
      (spoolmanId === null || !Number.isInteger(spoolmanId) || spoolmanId < 0)) ||
    typeof value.filename !== "string" ||
    !value.filename.trim() ||
    !validStatus(value.status)
  ) {
    return null;
  }

  return {
    bambuddy_archive_id: archiveId,
    bambuddy_run_id: runId,
    filename: value.filename.trim(),
    status: value.status,
    spoolman_id: spoolmanId,
    actual_grams: actualGrams,
    filament_cost: filamentCost,
    energy_cost: energyCost,
    wear_cost: wearCost,
    duration_sec: durationSec,
    started_at: validDate(value.started_at),
    completed_at: validDate(value.completed_at),
  };
}

export function parseFilamentSnapshot(value: unknown): FilamentSnapshot | null {
  if (!isRecord(value)) return null;
  const spoolmanId = finiteNumber(value.spoolman_id);
  const initialWeight = finiteNumber(value.initial_weight_grams);
  const remainingWeight = finiteNumber(value.remaining_grams);
  const price = finiteNumber(value.price_mmk ?? 0);

  if (
    spoolmanId === null ||
    !Number.isInteger(spoolmanId) ||
    spoolmanId < 0 ||
    initialWeight === null ||
    initialWeight < 0 ||
    remainingWeight === null ||
    remainingWeight < 0 ||
    price === null ||
    price < 0 ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.material !== "string" ||
    !value.material.trim()
  ) {
    return null;
  }

  return {
    spoolman_id: spoolmanId,
    vendor: typeof value.vendor === "string" ? value.vendor : null,
    material: value.material.trim(),
    name: value.name.trim(),
    color_hex:
      typeof value.color_hex === "string" && /^#?[0-9a-f]{6}$/i.test(value.color_hex)
        ? value.color_hex.startsWith("#")
          ? value.color_hex
          : `#${value.color_hex}`
        : "#CBD5E1",
    initial_weight_grams: initialWeight,
    remaining_grams: remainingWeight,
    price_mmk: price,
    is_low_stock: value.is_low_stock === true,
  };
}

export function parseOrderCode(filename: string) {
  return /\b(ORD-\d+)(?=\b|_)/i.exec(filename)?.[1]?.toUpperCase() ?? null;
}

export function parseReadyMadeStockId(filename: string) {
  const match = /\b(?:STK|SKU)-([0-9a-f-]{36})(?=\b|_)/i.exec(filename);
  return match?.[1] ?? null;
}

// Recompute an order's production cost from its linked print runs. A run that
// is still printing holds an estimate, so it is left out until it finishes,
// matching P&L. Runs excluded from P&L are also left out of the order's cost.
// Only a single-item, single-quantity custom print order auto-completes once
// its linked runs settle. Multi-item orders can mix ready-made, manual, and
// several printed parts, so their status stays under staff control.
export async function recalculateOrderPrintCosts(supabase: SupabaseClient, orderId: string) {
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, total, status, extra_cost, order_items(id, product_id, quantity, needs_3d_printing)")
    .eq("id", orderId)
    .single();
  if (orderError) throw new Error(`Unable to load linked order: ${orderError.message}`);

  const { data: runs, error: runsError } = await supabase
    .from("print_runs")
    .select("status, filament_cost, power_wear_cost, exclude_from_pnl")
    .eq("order_id", orderId);
  if (runsError) throw new Error(`Unable to calculate order costs: ${runsError.message}`);

  const rows = runs ?? [];
  const counted = rows.filter((run) => run.status !== "printing" && run.exclude_from_pnl !== true);
  const runCost = counted.reduce(
    (total, item) =>
      total + (finiteNumber(item.filament_cost) ?? 0) + (finiteNumber(item.power_wear_cost) ?? 0),
    0,
  );
  const actualCost = runCost + (finiteNumber(order.extra_cost) ?? 0);
  const update: { actual_cost: number; net_profit: number; status?: string } = {
    actual_cost: Math.round(actualCost * 100) / 100,
    net_profit: Math.round(((finiteNumber(order.total) ?? 0) - actualCost) * 100) / 100,
  };
  const orderItems = Array.isArray(order.order_items) ? order.order_items : [];
  const isSingleCustomPrint =
    orderItems.length === 1 &&
    orderItems[0]?.product_id == null &&
    orderItems[0]?.needs_3d_printing === true &&
    orderItems[0]?.quantity === 1;
  const hasPrinting = rows.some((run) => run.status === "printing");
  if (hasPrinting && order.status === "pending") update.status = "printing";
  // Multi-item face-to-face orders can mix ready-made, manual, and several
  // printed parts. Linking one finished print must not complete the whole
  // order (that would also convert a deposit-only quotation into a sale), so
  // only single-item custom print orders auto-complete. Everything else stays
  // under staff control via Mark Completed.
  if (
    isSingleCustomPrint &&
    !hasPrinting &&
    rows.length > 0 &&
    (order.status === "pending" || order.status === "printing")
  ) {
    update.status = "completed";
  }

  const { error: updateError } = await supabase
    .from("orders")
    .update(update)
    .eq("id", orderId);
  if (updateError) throw new Error(`Unable to update linked order cost/status: ${updateError.message}`);

  return { actualCost: update.actual_cost, netProfit: update.net_profit, status: update.status ?? order.status };
}

export async function upsertStudioPrintRun(run: StudioPrintRun, syncedVia: SyncSource) {
  const supabase = getServiceRoleClient();
  const orderCode = parseOrderCode(run.filename);
  let linkedOrder: { id: string; total: number; status: string; extra_cost: number } | null = null;
  if (orderCode) {
    const { data, error } = await supabase
      .from("orders")
      .select("id, total, status, extra_cost")
      .eq("order_code", orderCode)
      .maybeSingle();
    if (error) throw new Error(`Unable to match order ${orderCode}: ${error.message}`);
    linkedOrder = data;
  }

  const { data: existingRun, error: existingError } = await supabase
    .from("print_runs")
    .select("order_id, is_internal, status, started_at, completed_at, actual_grams, filament_cost, duration_sec")
    .eq("bambuddy_archive_id", run.bambuddy_archive_id)
    .eq("bambuddy_run_id", run.bambuddy_run_id)
    .maybeSingle();
  if (existingError) throw new Error(`Unable to inspect print run: ${existingError.message}`);

  let filamentCost = run.filament_cost;
  if (filamentCost === 0 && run.actual_grams > 0 && run.spoolman_id !== null) {
    const { data: spool, error: spoolError } = await supabase
      .from("filament_stock_cache")
      .select("cost_per_gram")
      .eq("spoolman_id", run.spoolman_id)
      .maybeSingle();
    if (spoolError) throw new Error(`Unable to load cached filament costs: ${spoolError.message}`);
    const cost = finiteNumber(spool?.cost_per_gram);
    if (cost !== null) filamentCost = run.actual_grams * cost;
  }

  const actualGrams =
    run.actual_grams === 0 ? finiteNumber(existingRun?.actual_grams) ?? 0 : run.actual_grams;
  // Prefer the incoming duration: while printing it is the slicer estimate,
  // and once finished it is the actual duration (which may be shorter).
  const durationSec =
    run.duration_sec > 0 ? run.duration_sec : finiteNumber(existingRun?.duration_sec) ?? 0;
  if (filamentCost === 0) filamentCost = finiteNumber(existingRun?.filament_cost) ?? 0;
  const status =
    existingRun &&
    validStatus(existingRun.status) &&
    existingRun.status !== "printing" &&
    run.status === "printing"
      ? existingRun.status
      : run.status;
  const orderId = linkedOrder?.id ?? existingRun?.order_id ?? null;
  // Use Bambuddy's measured electricity + wear when it has them; only fall
  // back to the flat hourly estimate when neither was recorded. This keeps a
  // future smart-plug energy_cost from being counted on top of the estimate.
  const hasMeteredPowerWear = run.energy_cost !== null || run.wear_cost !== null;
  const powerWearCost = hasMeteredPowerWear
    ? (run.energy_cost ?? 0) + (run.wear_cost ?? 0)
    : (durationSec / 3600) * ESTIMATED_POWER_WEAR_COST_PER_HOUR;
  const { error: upsertError } = await supabase.from("print_runs").upsert(
    {
      bambuddy_archive_id: run.bambuddy_archive_id,
      bambuddy_run_id: run.bambuddy_run_id,
      filename: run.filename,
      status,
      actual_grams: actualGrams,
      order_id: orderId,
      filament_cost: filamentCost,
      power_wear_cost: powerWearCost,
      duration_sec: durationSec,
      synced_via: syncedVia,
      started_at: run.started_at ?? existingRun?.started_at ?? null,
      completed_at: run.completed_at ?? existingRun?.completed_at ?? null,
      is_internal: existingRun?.is_internal ?? false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "bambuddy_archive_id,bambuddy_run_id" },
  );
  if (upsertError) throw new Error(`Unable to save print run: ${upsertError.message}`);

  if (!orderId) {
    return { orderId: null, orderCode, stockProductId: parseReadyMadeStockId(run.filename) };
  }

  await recalculateOrderPrintCosts(supabase, orderId);

  return { orderId, orderCode, stockProductId: parseReadyMadeStockId(run.filename) };
}
