"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { notifyGoogleSheetsSync } from "@/lib/google-sheets-sync-client";
import { ExpensesManager, type ExpensePeriod } from "@/components/pos/expenses-manager";

type Period = ExpensePeriod;

type RecentOrder = {
  id: string;
  order_code: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  customer_handle: string;
  order_source: string;
  subtotal: number;
  discount_amount: number;
  total: number;
  paid_amount: number;
  balance_due: number;
  actual_cost: number;
  net_profit: number;
  status: string;
  document_type: "quotation" | "receipt";
  created_at: string;
};

type SourceSummary = {
  source: string;
  order_count: number;
  revenue: number;
  net_profit: number;
};

type ExpenseCategorySummary = {
  category: string;
  total_mmk: number;
  count: number;
};

type PnlSummary = {
  total_revenue: number;
  total_collected: number;
  total_outstanding: number;
  total_filament_cost: number;
  total_power_wear_cost: number;
  total_extra_cost: number;
  total_failed_waste: number;
  total_operating_expenses: number;
  total_stock_purchases: number;
  gross_profit: number;
  net_profit: number;
  order_count: number;
  completed_runs: number;
  failed_runs: number;
  recent_orders: RecentOrder[];
  by_source: SourceSummary[];
  expenses_by_category: ExpenseCategorySummary[];
};

const periodOptions: { label: string; value: Period }[] = [
  { label: "Today", value: "today" },
  { label: "30 Days", value: "30d" },
  { label: "Month", value: "month" },
  { label: "All Time", value: "all" },
];

function getCurrentYangonMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  if (!year || !month) throw new Error("Unable to determine the current Yangon month.");
  return `${year}-${month}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function parseSummary(value: unknown): PnlSummary | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.recent_orders) ||
    !Array.isArray(value.by_source) ||
    !Array.isArray(value.expenses_by_category)
  ) return null;
  const numberFields = [
    "total_revenue",
    "total_collected",
    "total_outstanding",
    "total_filament_cost",
    "total_power_wear_cost",
    "total_extra_cost",
    "total_failed_waste",
    "total_operating_expenses",
    "total_stock_purchases",
    "gross_profit",
    "net_profit",
    "order_count",
    "completed_runs",
    "failed_runs",
  ] as const;
  const numbers = numberFields.map((key) => finiteNumber(value[key]));
  if (numbers.some((item) => item === null)) return null;

  const recentOrders: RecentOrder[] = [];
  for (const entry of value.recent_orders) {
    if (!isRecord(entry)) return null;
    const id = entry.id;
    const subtotal = finiteNumber(entry.subtotal);
    const discountAmount = finiteNumber(entry.discount_amount);
    const total = finiteNumber(entry.total);
    const paidAmount = finiteNumber(entry.paid_amount);
    const balanceDue = finiteNumber(entry.balance_due);
    const actualCost = finiteNumber(entry.actual_cost);
    const netProfit = finiteNumber(entry.net_profit);
    if (
      typeof id !== "string" ||
      typeof entry.customer_phone !== "string" ||
      typeof entry.customer_address !== "string" ||
      typeof entry.customer_handle !== "string" ||
      typeof entry.order_source !== "string" ||
      typeof entry.order_code !== "string" ||
      typeof entry.customer_name !== "string" ||
      typeof entry.status !== "string" ||
      typeof entry.created_at !== "string" ||
      total === null ||
      paidAmount === null ||
      balanceDue === null ||
      actualCost === null ||
      netProfit === null ||
      subtotal === null ||
      discountAmount === null
    ) {
      return null;
    }
    recentOrders.push({
      id,
      order_code: entry.order_code,
      customer_name: entry.customer_name,
      customer_phone: entry.customer_phone,
      customer_address: entry.customer_address,
      customer_handle: entry.customer_handle,
      order_source: entry.order_source,
      subtotal,
      discount_amount: discountAmount,
      total,
      paid_amount: paidAmount,
      balance_due: balanceDue,
      actual_cost: actualCost,
      net_profit: netProfit,
      status: entry.status,
      document_type: entry.document_type === "quotation" ? "quotation" : "receipt",
      created_at: entry.created_at,
    });
  }

  const sourceSummaries: SourceSummary[] = [];
  for (const entry of value.by_source) {
    if (!isRecord(entry)) return null;
    const orderCount = finiteNumber(entry.order_count);
    const revenue = finiteNumber(entry.revenue);
    const netProfit = finiteNumber(entry.net_profit);
    if (
      typeof entry.source !== "string" ||
      orderCount === null ||
      revenue === null ||
      netProfit === null
    ) {
      return null;
    }
    sourceSummaries.push({
      source: entry.source,
      order_count: orderCount,
      revenue,
      net_profit: netProfit,
    });
  }

  const expensesByCategory: ExpenseCategorySummary[] = [];
  for (const entry of value.expenses_by_category) {
    if (!isRecord(entry)) return null;
    const total = finiteNumber(entry.total_mmk);
    const count = finiteNumber(entry.count);
    if (typeof entry.category !== "string" || total === null || count === null) return null;
    expensesByCategory.push({ category: entry.category, total_mmk: total, count });
  }

  return {
    total_revenue: numbers[0] ?? 0,
    total_collected: numbers[1] ?? 0,
    total_outstanding: numbers[2] ?? 0,
    total_filament_cost: numbers[3] ?? 0,
    total_power_wear_cost: numbers[4] ?? 0,
    total_extra_cost: numbers[5] ?? 0,
    total_failed_waste: numbers[6] ?? 0,
    total_operating_expenses: numbers[7] ?? 0,
    total_stock_purchases: numbers[8] ?? 0,
    gross_profit: numbers[9] ?? 0,
    net_profit: numbers[10] ?? 0,
    order_count: numbers[11] ?? 0,
    completed_runs: numbers[12] ?? 0,
    failed_runs: numbers[13] ?? 0,
    recent_orders: recentOrders,
    by_source: sourceSummaries,
    expenses_by_category: expensesByCategory,
  };
}

const salesChannels: { source: string; label: string }[] = [
  { source: "tiktok", label: "TikTok" },
  { source: "telegram", label: "Telegram" },
  { source: "viber", label: "Viber" },
  { source: "messenger", label: "Messenger" },
  { source: "website", label: "Website" },
  { source: "walk_in", label: "Walk-in" },
];

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} MMK`;
}

function KpiCard({
  label,
  value,
  detail,
  color = "text-slate-950",
}: {
  label: string;
  value: string;
  detail: string;
  color?: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-3 text-2xl font-bold tracking-tight ${color}`}>{value}</p>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
    </article>
  );
}

export function PnlDashboard() {
  const [period, setPeriod] = useState<Period>("30d");
  const [month, setMonth] = useState(getCurrentYangonMonth);
  const [summary, setSummary] = useState<PnlSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingOrder, setEditingOrder] = useState<RecentOrder | null>(null);
  const [orderEditForm, setOrderEditForm] = useState({
    customerName: "",
    customerPhone: "",
    customerHandle: "",
    customerAddress: "",
    orderSource: "walk_in",
    discount: "0",
    paidAmount: "0",
    actualCost: "0",
  });
  const [orderEditBusy, setOrderEditBusy] = useState(false);
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [sheetsNotice, setSheetsNotice] = useState("");

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ period });
      if (period === "month") params.set("month", month);
      const response = await fetch(`/api/admin/reports?${params.toString()}`, { cache: "no-store" });
      const data: unknown = await response.json();
      if (!response.ok) {
        const message =
          isRecord(data) && typeof data.error === "string"
            ? data.error
            : "Unable to load the financial report.";
        throw new Error(message);
      }
      if (!isRecord(data) || !isRecord(data.summary) || !Array.isArray(data.orders)) {
        throw new Error("The financial report returned an invalid response.");
      }
      const reportOrders = data.orders.filter((entry) => {
        if (!isRecord(entry)) return false;
        if (entry.document_type !== "quotation") return true;
        const quoteStatus =
          typeof entry.quotation_status === "string" && entry.quotation_status
            ? entry.quotation_status
            : "quoted";
        return quoteStatus === "confirmed" || quoteStatus === "converted";
      });
      const parsed = parseSummary({
        ...data.summary,
        recent_orders: reportOrders.slice(0, 15),
      });
      if (!parsed) throw new Error("The financial report returned an invalid response.");
      setSummary(parsed);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load the financial report.");
    } finally {
      setLoading(false);
    }
  }, [period, month]);

  useEffect(() => {
    void Promise.resolve().then(loadSummary);
  }, [loadSummary]);

  function openOrderEdit(order: RecentOrder) {
    setEditingOrder(order);
    setOrderEditForm({
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      customerHandle: order.customer_handle,
      customerAddress: order.customer_address,
      orderSource: order.order_source,
      discount: String(order.discount_amount),
      paidAmount: String(order.paid_amount),
      actualCost: String(order.actual_cost ?? 0),
    });
  }

  async function saveOrderEdit() {
    if (!editingOrder || !supabase) return;
    const discount = Number(orderEditForm.discount);
    const paidAmount = Number(orderEditForm.paidAmount);
    const actualCost = Number(orderEditForm.actualCost);
    const newTotal = editingOrder.subtotal - discount;
    if (
      !orderEditForm.customerName.trim() ||
      !Number.isFinite(discount) ||
      discount < 0 ||
      discount > editingOrder.subtotal ||
      !Number.isFinite(paidAmount) ||
      paidAmount < 0 ||
      paidAmount > newTotal
    ) {
      setError("Check the customer name, discount, and paid amount.");
      return;
    }
    if (!Number.isFinite(actualCost) || actualCost < 0) {
      setError("Actual cost must be 0 or more.");
      return;
    }
    setOrderEditBusy(true);
    setError("");
    try {
      const { error: rpcError } = await supabase.rpc("update_pos_order_details", {
        p_order_id: editingOrder.id,
        p_customer_name: orderEditForm.customerName.trim(),
        p_customer_phone: orderEditForm.customerPhone.trim() || null,
        p_customer_address: orderEditForm.customerAddress.trim() || null,
        p_customer_handle: orderEditForm.customerHandle.trim() || null,
        p_order_source: orderEditForm.orderSource,
        p_discount: discount,
        p_paid_amount: paidAmount,
        p_actual_cost: actualCost,
      });
      if (rpcError) throw new Error(rpcError.message);
      notifyGoogleSheetsSync();
      setEditingOrder(null);
      await loadSummary();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to update the order.");
    } finally {
      setOrderEditBusy(false);
    }
  }

  async function deleteOrder(order: RecentOrder) {
    if (!window.confirm(
      `Delete ${order.order_code}? Any deducted ready-made stock will be restored, and linked print runs will be unlinked.`,
    )) return;
    if (!supabase) return;
    setError("");
    try {
      const { error: rpcError } = await supabase.rpc("delete_pos_order", { p_order_id: order.id });
      if (rpcError) throw new Error(rpcError.message);
      notifyGoogleSheetsSync();
      await loadSummary();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete the order.");
    }
  }

  const productionCost = summary
    ? summary.total_filament_cost + summary.total_power_wear_cost + summary.total_extra_cost
    : 0;
  const profitMargin = summary && summary.total_revenue > 0
    ? (summary.net_profit / summary.total_revenue) * 100
    : 0;
  const exportParams = new URLSearchParams({ period });
  if (period === "month") exportParams.set("month", month);

  async function syncGoogleSheets() {
    setSheetsBusy(true);
    setSheetsNotice("");
    try {
      const response = await fetch("/api/admin/reports/sync-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period, ...(period === "month" ? { month } : {}) }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result) || result.ok !== true) {
        throw new Error(
          isRecord(result) && typeof result.error === "string"
            ? result.error
            : "Unable to sync Google Sheets.",
        );
      }
      const orderCount = finiteNumber(result.orders) ?? 0;
      const expenseCount = finiteNumber(result.expenses) ?? 0;
      setSheetsNotice(`Synced ${orderCount} orders & ${expenseCount} expenses to Google Sheets.`);
    } catch (syncError) {
      setSheetsNotice(syncError instanceof Error ? syncError.message : "Unable to sync Google Sheets.");
    } finally {
      setSheetsBusy(false);
    }
  }

  return (
    <section className="min-w-0 space-y-6 overflow-x-hidden print:hidden">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Financial overview</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Profit &amp; Waste (P&amp;L)</h2>
          <p className="mt-1 text-sm text-slate-500">Revenue, collections, production costs, and failed print waste.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-surface p-1 shadow-sm" aria-label="Report period">
            {periodOptions.map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={period === option.value}
                onClick={() => setPeriod(option.value)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                  period === option.value ? "bg-cream text-night" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {period === "month" ? (
            <label className="sr-only" htmlFor="pnl-report-month">Report month</label>
          ) : null}
          {period === "month" ? (
            <input
              id="pnl-report-month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value || getCurrentYangonMonth())}
              className="h-10 rounded-xl border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 shadow-sm"
            />
          ) : null}
          <a
            href={`/api/admin/reports/excel?${exportParams.toString()}`}
            download
            className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Export Excel (.xlsx)
          </a>
          <button
            type="button"
            onClick={() => void syncGoogleSheets()}
            disabled={sheetsBusy}
            className="inline-flex h-10 items-center rounded-xl bg-brass px-3 text-xs font-semibold text-night shadow-sm hover:bg-brass-bright disabled:cursor-wait disabled:opacity-60"
          >
            {sheetsBusy ? "Syncing…" : "Sync Google Sheets"}
          </button>
        </div>
      </div>

      {error ? <p role="alert" className="rounded-xl bg-rose-500/10 p-4 text-sm text-rose-300">{error}</p> : null}
      {sheetsNotice ? (
        <p
          role={sheetsNotice.startsWith("Synced ") ? "status" : "alert"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            sheetsNotice.startsWith("Synced ")
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {sheetsNotice}
        </p>
      ) : null}
      {loading && !summary ? (
        <p className="rounded-xl border border-slate-200 bg-surface p-8 text-center text-sm text-slate-500">Loading financial summary…</p>
      ) : summary ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              label="Revenue"
              value={formatMMK(summary.total_revenue)}
              detail={`${summary.order_count} orders in period`}
            />
            <KpiCard
              label="Production Cost (COGS)"
              value={formatMMK(productionCost)}
              detail={`Filament ${formatMMK(summary.total_filament_cost)} · Power/wear ${formatMMK(summary.total_power_wear_cost)} · Extra ${formatMMK(summary.total_extra_cost)} · Waste ${formatMMK(summary.total_failed_waste)}`}
              color="text-amber-200"
            />
            <KpiCard
              label="Operating Expenses"
              value={formatMMK(summary.total_operating_expenses)}
              detail={`Collected ${formatMMK(summary.total_collected)} · Outstanding ${formatMMK(summary.total_outstanding)}`}
              color="text-orange-300"
            />
            <KpiCard
              label="Gross Profit"
              value={formatMMK(summary.gross_profit)}
              detail="Revenue less production costs (COGS)"
              color={summary.gross_profit >= 0 ? "text-emerald-300" : "text-rose-300"}
            />
            <KpiCard
              label="True Net Profit"
              value={formatMMK(summary.net_profit)}
              detail={`${profitMargin.toFixed(1)}% margin after operating expenses`}
              color={summary.net_profit >= 0 ? "text-emerald-300" : "text-rose-300"}
            />
          </div>

          {summary.total_stock_purchases > 0 ? (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
              Stock Purchases (Cash-Out): <strong>{formatMMK(summary.total_stock_purchases)}</strong>
              <span className="ml-1">· excluded from P&amp;L because filament is expensed per print via Spoolman.</span>
            </p>
          ) : null}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">Operating Expenses by Category</h3>
            </div>
            {summary.expenses_by_category.length ? (
              <div className="flex flex-wrap gap-2 p-4">
                {summary.expenses_by_category.map((item) => (
                  <span key={item.category} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-700">
                    <span className="font-semibold">{item.category.replaceAll("_", " ")}</span>
                    <span className="ml-1.5 text-slate-500">{item.count} · {formatMMK(item.total_mmk)}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="px-5 py-5 text-xs text-slate-500">No operating expenses recorded in this period.</p>
            )}
          </section>

          <ExpensesManager period={period} month={month} onRefreshSummary={loadSummary} />

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">Sales by Channel</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Platform</th>
                    <th className="px-5 py-3 text-right">Orders</th>
                    <th className="px-5 py-3 text-right">Revenue</th>
                    <th className="px-5 py-3 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesChannels.map((channel) => {
                    const row = summary.by_source.find((item) => item.source === channel.source);
                    const profit = row?.net_profit ?? 0;
                    return (
                      <tr key={channel.source}>
                        <td className="px-5 py-3 font-medium text-slate-800">{channel.label}</td>
                        <td className="px-5 py-3 text-right text-slate-600">{row?.order_count ?? 0}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">{formatMMK(row?.revenue ?? 0)}</td>
                        <td className={`whitespace-nowrap px-5 py-3 text-right font-semibold ${profit >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                          {formatMMK(profit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">Recent orders</h3>
            </div>
            {summary.recent_orders.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Order Code</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3 text-right">Total</th>
                      <th className="px-5 py-3 text-right">Balance Due</th>
                      <th className="px-5 py-3 text-right">Actual Cost</th>
                      <th className="px-5 py-3 text-right">Net Profit</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.recent_orders.map((order) => (
                      <tr key={order.order_code}>
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-brass">
                          {order.order_code}
                          {order.document_type === "quotation" ? (
                            <span className="ml-2 rounded-full bg-indigo-500/10 px-2 py-0.5 font-sans text-[10px] font-semibold text-indigo-300 ring-1 ring-inset ring-indigo-500/30">
                              Quotation
                            </span>
                          ) : null}
                        </td>
                        <td className="px-5 py-3 text-slate-700">{order.customer_name || "Walk-in customer"}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">{formatMMK(order.total)}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-amber-300">{formatMMK(order.balance_due)}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-slate-600">{formatMMK(order.actual_cost)}</td>
                        <td className={`whitespace-nowrap px-5 py-3 text-right font-semibold ${order.net_profit >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                          {formatMMK(order.net_profit)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => openOrderEdit(order)} aria-label={`Edit ${order.order_code}`} className="rounded-md p-2 text-slate-600 hover:bg-slate-100">
                              <Pencil size={14} />
                            </button>
                            <button type="button" onClick={() => void deleteOrder(order)} aria-label={`Delete ${order.order_code}`} className="rounded-md p-2 text-rose-300 hover:bg-rose-500/10">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-8 text-center text-sm text-slate-500">No orders in this period.</p>
            )}
          </section>
        </>
      ) : null}
      {editingOrder ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-night/70 p-4" role="dialog" aria-modal="true" aria-label={`Edit ${editingOrder.order_code}`}>
          <section className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-surface p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brass">Edit order</p>
                <h2 className="mt-1 font-mono text-lg font-bold text-slate-950">{editingOrder.order_code}</h2>
              </div>
              <button type="button" onClick={() => setEditingOrder(null)} className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">Close</button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Customer Name
                <input value={orderEditForm.customerName} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerName: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Phone
                <input value={orderEditForm.customerPhone} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerPhone: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Social Handle
                <input value={orderEditForm.customerHandle} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerHandle: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Order Source
                <select value={orderEditForm.orderSource} onChange={(event) => setOrderEditForm((form) => ({ ...form, orderSource: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-3 text-sm">
                  {["website", "tiktok", "telegram", "viber", "messenger", "walk_in"].map((source) => (
                    <option key={source} value={source}>{source === "walk_in" ? "Walk-in" : source.charAt(0).toUpperCase() + source.slice(1)}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                Address / Delivery Notes
                <textarea rows={2} value={orderEditForm.customerAddress} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerAddress: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 p-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Discount (MMK)
                <input type="number" min="0" max={editingOrder.subtotal} step="1" value={orderEditForm.discount} onChange={(event) => setOrderEditForm((form) => ({ ...form, discount: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Paid Amount (MMK)
                <input type="number" min="0" step="1" value={orderEditForm.paidAmount} onChange={(event) => setOrderEditForm((form) => ({ ...form, paidAmount: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Actual Cost (MMK)
                <input type="number" min="0" step="1" value={orderEditForm.actualCost} onChange={(event) => setOrderEditForm((form) => ({ ...form, actualCost: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingOrder(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancel</button>
              <button type="button" disabled={orderEditBusy} onClick={() => void saveOrderEdit()} className="h-10 rounded-lg bg-brass px-4 text-sm font-semibold text-night hover:bg-brass-bright disabled:opacity-50">
                {orderEditBusy ? "Saving…" : "Save changes"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
