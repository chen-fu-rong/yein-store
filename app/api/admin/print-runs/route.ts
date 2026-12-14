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

export async function GET(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "50") || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? "0") || 0, 0);
  const search = (url.searchParams.get("q") ?? "").trim();
  const status = (url.searchParams.get("status") ?? "all").trim();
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
    const safe = search.replace(/[%_,()]/g, " ").trim();
    if (safe) query = query.or(`filename.ilike.%${safe}%,bambuddy_archive_id.eq.${Number(safe) || -1}`);
  }
  if (status !== "all") query = query.eq("status", status);
  if (period === "today") {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    query = query.gte("created_at", start.toISOString());
  } else if (period === "30d") {
    query = query.gte("created_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());
  }

  const { data, error: queryError, count } = await query;
  if (queryError) {
    return Response.json({ error: queryError.message }, { status: 500, headers: { "Cache-Control": "no-store" } });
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
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.id !== "string") {
    return Response.json({ error: "Provide a print run id." }, { status: 400 });
  }

  const supabase = getServiceRoleClient();
  const { data: existing, error: existingError } = await supabase
    .from("print_runs")
    .select("id, order_id")
    .eq("id", body.id)
    .maybeSingle();
  if (existingError) return Response.json({ error: existingError.message }, { status: 500 });
  if (!existing) return Response.json({ error: "Print run not found." }, { status: 404 });

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let targetOrderId: string | null = existing.order_id ?? null;
  if ("exclude_from_pnl" in body) {
    if (typeof body.exclude_from_pnl !== "boolean") {
      return Response.json({ error: "exclude_from_pnl must be boolean." }, { status: 400 });
    }
    updates.exclude_from_pnl = body.exclude_from_pnl;
  }
  if ("is_internal" in body) {
    if (typeof body.is_internal !== "boolean") {
      return Response.json({ error: "is_internal must be boolean." }, { status: 400 });
    }
    updates.is_internal = body.is_internal;
  }
  if ("order_id" in body) {
    if (
      typeof body.order_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.order_id)
    ) {
      return Response.json({ error: "order_id must be an order UUID." }, { status: 400 });
    }
    if (existing.order_id && existing.order_id !== body.order_id) {
      return Response.json({ error: "This print run is already linked to another order." }, { status: 409 });
    }
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id")
      .eq("id", body.order_id)
      .maybeSingle();
    if (orderError) return Response.json({ error: orderError.message }, { status: 500 });
    if (!order) return Response.json({ error: "Order not found." }, { status: 404 });
    updates.order_id = body.order_id;
    targetOrderId = body.order_id;
  }
  if (Object.keys(updates).length === 1) {
    return Response.json({ error: "No supported fields to update." }, { status: 400 });
  }

  const { data, error: updateError } = await supabase
    .from("print_runs")
    .update(updates)
    .eq("id", body.id)
    .select("id, order_id, exclude_from_pnl, is_internal")
    .single();
  if (updateError) return Response.json({ error: updateError.message }, { status: 500 });

  const orderIds = new Set<string>();
  if (existing.order_id) orderIds.add(existing.order_id);
  if (targetOrderId) orderIds.add(targetOrderId);
  try {
    for (const orderId of orderIds) {
      await recalculateOrderPrintCosts(supabase, orderId);
    }
  } catch (recalcError) {
    return Response.json(
      { error: recalcError instanceof Error ? recalcError.message : "Unable to update the linked order." },
      { status: 500 },
    );
  }

  return Response.json({ run: data });
}
