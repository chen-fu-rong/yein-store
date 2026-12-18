import { getAdminClient } from "@/lib/supabase/admin-auth";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { recalculateOrderPrintCosts } from "@/lib/studio-sync";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: NO_STORE });
}

function startOfYangonDayIso(now = new Date()) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${date}T00:00:00+06:30`).toISOString();
}

export async function GET(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) return errorResponse(error.message, error.status);

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "50") || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? "0") || 0, 0);
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const statusParam = (url.searchParams.get("status") ?? "all").trim();
  const status = ["all", "printing", "completed", "failed", "cancelled"].includes(statusParam)
    ? statusParam
    : "all";
  const period = (url.searchParams.get("period") ?? "all").trim();

  const supabase = getServiceRoleClient();
  let query = supabase
    .from("print_runs")
    .select(
      "id,order_id,bambuddy_archive_id,bambuddy_run_id,filename,status,actual_grams,filament_cost,power_wear_cost,duration_sec,synced_via,started_at,completed_at,created_at,updated_at,is_internal,exclude_from_pnl,orders(order_code,customer_name,total,actual_cost,net_profit)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (search) {
    const safe = search.replace(/[^a-zA-Z0-9 _.\-]/g, " ").trim();
    const archiveId = /^\d{1,12}$/.test(safe) ? Number(safe) : null;
    if (safe) {
      query = query.or(
        archiveId === null
          ? `filename.ilike.%${safe}%`
          : `filename.ilike.%${safe}%,bambuddy_archive_id.eq.${archiveId}`,
      );
    }
  }
  if (status !== "all") query = query.eq("status", status);
  if (period === "today") {
    query = query.gte("created_at", startOfYangonDayIso());
  } else if (period === "30d") {
    query = query.gte("created_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());
  }

  const { data, error: queryError, count } = await query;
  if (queryError) {
    console.error("Unable to load print runs:", queryError.message);
    return errorResponse("Unable to load print runs.", 500);
  }

  const runs = (data ?? []).map((row) => {
    const order = Array.isArray(row.orders) ? row.orders[0] : row.orders;
    const filamentCost = numberValue(row.filament_cost);
    const powerWearCost = numberValue(row.power_wear_cost);
    const actualCost = filamentCost + powerWearCost;
    const revenue = numberValue(order?.total);
    const orderActualCost = numberValue(order?.actual_cost);
    const hasOrder = Boolean(row.order_id && order);
    return {
      id: row.id,
      order_id: row.order_id,
      order_code: order?.order_code ?? null,
      order_customer: order?.customer_name ?? null,
      order_total: hasOrder ? revenue : null,
      bambuddy_archive_id: row.bambuddy_archive_id,
      bambuddy_run_id: row.bambuddy_run_id,
      filename: row.filename,
      status: row.status,
      actual_grams: numberValue(row.actual_grams),
      filament_cost: filamentCost,
      power_wear_cost: powerWearCost,
      total_cost: actualCost,
      duration_sec: Number(row.duration_sec ?? 0),
      synced_via: row.synced_via,
      started_at: row.started_at,
      completed_at: row.completed_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      is_internal: row.is_internal === true,
      exclude_from_pnl: row.exclude_from_pnl === true,
      estimated_profit: hasOrder ? round2(revenue - actualCost) : null,
      order_net_profit: hasOrder ? round2(numberValue(order?.net_profit)) : null,
      order_actual_cost: hasOrder ? round2(orderActualCost) : null,
    };
  });

  return Response.json(
    { runs, count: count ?? runs.length, limit, offset },
    { headers: NO_STORE },
  );
}

export async function PATCH(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) return errorResponse(error.message, error.status);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (!isRecord(body) || typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) {
    return errorResponse("Provide a valid print run id.", 400);
  }

  const supabase = getServiceRoleClient();
  const { data: existing, error: existingError } = await supabase
    .from("print_runs")
    .select("id, order_id")
    .eq("id", body.id)
    .maybeSingle();
  if (existingError) {
    console.error("Unable to load print run:", existingError.message);
    return errorResponse("Unable to load the print run.", 500);
  }
  if (!existing) return errorResponse("Print run not found.", 404);

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let targetOrderId: string | null = existing.order_id ?? null;
  if ("exclude_from_pnl" in body) {
    if (typeof body.exclude_from_pnl !== "boolean") {
      return errorResponse("exclude_from_pnl must be boolean.", 400);
    }
    updates.exclude_from_pnl = body.exclude_from_pnl;
  }
  if ("is_internal" in body) {
    if (typeof body.is_internal !== "boolean") {
      return errorResponse("is_internal must be boolean.", 400);
    }
    updates.is_internal = body.is_internal;
  }
  if ("order_id" in body) {
    if (typeof body.order_id !== "string" || !UUID_PATTERN.test(body.order_id)) {
      return errorResponse("order_id must be an order UUID.", 400);
    }
    if (existing.order_id && existing.order_id !== body.order_id) {
      return errorResponse("This print run is already linked to another order.", 409);
    }
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id")
      .eq("id", body.order_id)
      .maybeSingle();
    if (orderError) {
      console.error("Unable to load order for print run link:", orderError.message);
      return errorResponse("Unable to load the order.", 500);
    }
    if (!order) return errorResponse("Order not found.", 404);
    updates.order_id = body.order_id;
    targetOrderId = body.order_id;
  }
  if (Object.keys(updates).length === 1) {
    return errorResponse("No supported fields to update.", 400);
  }

  const { data, error: updateError } = await supabase
    .from("print_runs")
    .update(updates)
    .eq("id", body.id)
    .select("id, order_id, exclude_from_pnl, is_internal")
    .single();
  if (updateError) {
    console.error("Unable to update print run:", updateError.message);
    return errorResponse("Unable to update the print run.", 500);
  }

  const orderIds = new Set<string>();
  if (existing.order_id) orderIds.add(existing.order_id);
  if (targetOrderId) orderIds.add(targetOrderId);
  try {
    for (const orderId of orderIds) {
      await recalculateOrderPrintCosts(supabase, orderId);
    }
  } catch (recalcError) {
    console.error("Unable to recalculate linked order after print run update:", recalcError);
    return errorResponse("Unable to update the linked order.", 500);
  }

  return Response.json({ run: data }, { headers: NO_STORE });
}
