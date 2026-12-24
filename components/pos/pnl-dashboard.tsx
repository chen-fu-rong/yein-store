"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { notifyGoogleSheetsSync } from "@/lib/google-sheets-sync-client";
import { formatMMK, formatNumber } from "@/lib/studio-pricing";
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
  { label: "30D", value: "30d" },
  { label: "Month", value: "month" },
  { label: "All", value: "all" },
];

const salesChannels: { source: string; label: string }[] = [
  { source: "tiktok", label: "TikTok" },
  { source: "telegram", label: "Telegram" },
  { source: "viber", label: "Viber" },
  { source: "messenger", label: "Messenger" },
  { source: "website", label: "Website" },
  { source: "walk_in", label: "Walk-in" },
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
  ) {
    return null;
  }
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
    const subtotal = finiteNumber(entry.subtotal);
    const discountAmount = finiteNumber(entry.discount_amount);
    const total = finiteNumber(entry.total);
    const paidAmount = finiteNumber(entry.paid_amount);
    const balanceDue = finiteNumber(entry.balance_due);
    const actualCost = finiteNumber(entry.actual_cost);
    const netProfit = finiteNumber(entry.net_profit);
    if (
      typeof entry.id !== "string" ||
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
      id: entry.id,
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

function KpiCard({
  label,
  value,
  detail,
  accent = "text-ink",
}: {
  label: string;
  value: string;
  detail: string;
  accent?: string;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-line bg-surface p-4">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
        {label}
      </p>
      <p className={`mt-2 whitespace-nowrap font-mono text-xl font-bold tracking-tight tabular-nums ${accent}`}>
        {value}
      </p>
      <p className="mt-1.5 text-[11px] leading-4 text-ink-soft">{detail}</p>
    </article>
  );
}

export function PnlDashboard() {
  const { toast } = useToast();
  const [period, setPeriod] = useState<Period>("30d");
  const [month, setMonth] = useState(getCurrentYangonMonth);
  const [summary, setSummary] = useState<PnlSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingOrder, setEditingOrder] = useState<RecentOrder | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<RecentOrder | null>(null);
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
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [sheetsBusy, setSheetsBusy] = useState(false);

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
      paidAmount > newTotal ||
      !Number.isFinite(actualCost) ||
      actualCost < 0
    ) {
      setError("Check customer name, discount, paid amount, and actual cost.");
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
      toast(`Updated ${editingOrder.order_code}`, "success");
      setEditingOrder(null);
      await loadSummary();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to update the order.");
    } finally {
      setOrderEditBusy(false);
    }
  }

  async function confirmDeleteOrder() {
    if (!deletingOrder || !supabase) return;
    setDeleteBusy(true);
    setError("");
    try {
      const { error: rpcError } = await supabase.rpc("delete_pos_order", {
        p_order_id: deletingOrder.id,
      });
      if (rpcError) throw new Error(rpcError.message);
      notifyGoogleSheetsSync();
      toast(`Deleted ${deletingOrder.order_code}`, "success");
      setDeletingOrder(null);
      await loadSummary();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete the order.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function syncGoogleSheets() {
    setSheetsBusy(true);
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
      toast(
        `Synced ${finiteNumber(result.orders) ?? 0} orders & ${finiteNumber(result.expenses) ?? 0} expenses`,
        "success",
      );
    } catch (syncError) {
      toast(syncError instanceof Error ? syncError.message : "Unable to sync Google Sheets.", "error");
    } finally {
      setSheetsBusy(false);
    }
  }

  const productionCost = summary
    ? summary.total_filament_cost + summary.total_power_wear_cost + summary.total_extra_cost
    : 0;
  const profitMargin = summary && summary.total_revenue > 0
    ? (summary.net_profit / summary.total_revenue) * 100
    : 0;
  const totalRuns = summary ? summary.completed_runs + summary.failed_runs : 0;
  const wasteRate = summary && productionCost > 0
    ? (summary.total_failed_waste / productionCost) * 100
    : 0;
  const exportParams = new URLSearchParams({ period });
  if (period === "month") exportParams.set("month", month);

  const maxBreakdown = summary
    ? Math.max(
        1,
        summary.total_revenue,
        productionCost,
        summary.total_operating_expenses,
        Math.abs(summary.net_profit),
      )
    : 1;

  const hasUnlinkedZeroCost = Boolean(
    summary && summary.recent_orders.some((o) => o.actual_cost === 0 && o.total > 0),
  );

  const labelClass = "font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft";
  const inputClass =
    "mt-1 h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-xs text-ink outline-none focus:border-brass";

  return (
    <section className="min-w-0 space-y-5 print:hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
            Financial Telemetry
          </p>
          <h2 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-ink">
            Profit &amp; Loss
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line bg-surface p-0.5" aria-label="Report period">
            {periodOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={period === option.value}
                onClick={() => setPeriod(option.value)}
                className={`rounded-md px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
                  period === option.value
                    ? "bg-brass text-night"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {period === "month" ? (
            <input
              aria-label="Report month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value || getCurrentYangonMonth())}
              className="h-9 rounded-lg border border-line-strong bg-surface px-2.5 font-mono text-xs text-ink"
            />
          ) : null}
          <a
            href={`/api/admin/reports/excel?${exportParams.toString()}`}
            download
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink hover:border-brass"
          >
            <Download size={12} /> Excel
          </a>
          <Button
            type="button"
            variant="accent"
            size="sm"
            onClick={() => void syncGoogleSheets()}
            disabled={sheetsBusy}
            className="h-9 font-mono text-[10px] uppercase tracking-[0.08em]"
          >
            <RefreshCw size={12} className={sheetsBusy ? "animate-spin" : ""} />
            {sheetsBusy ? "Syncing…" : "Sync Sheets"}
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      {loading && !summary ? (
        <p className="rounded-xl border border-line bg-surface p-10 text-center font-mono text-xs text-ink-faint">
          Loading financial summary…
        </p>
      ) : summary ? (
        <>
          {/* KPI Grid — 2x2 on tablet, 4-col on desktop so MMK never wraps */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Revenue & Cashflow"
              value={formatMMK(summary.total_revenue)}
              detail={`${summary.order_count} orders · Collected ${formatNumber(summary.total_collected)} · Due ${formatNumber(summary.total_outstanding)}`}
            />
            <KpiCard
              label="Production Cost (COGS)"
              value={formatMMK(productionCost)}
              detail={`Mat ${formatNumber(summary.total_filament_cost)} · Power ${formatNumber(summary.total_power_wear_cost)} · Waste ${formatNumber(summary.total_failed_waste)}`}
              accent="text-amber-200"
            />
            <KpiCard
              label="Operating Expenses"
              value={formatMMK(summary.total_operating_expenses)}
              detail={
                summary.total_stock_purchases > 0
                  ? `Stock cash-out ${formatNumber(summary.total_stock_purchases)} (excluded)`
                  : `${summary.expenses_by_category.length} active categories`
              }
              accent="text-orange-300"
            />
            <KpiCard
              label="True Net Profit"
              value={formatMMK(summary.net_profit)}
              detail={`Gross ${formatNumber(summary.gross_profit)} · ${profitMargin.toFixed(1)}% margin`}
              accent={summary.net_profit >= 0 ? "text-emerald-300" : "text-rose-300"}
            />
          </div>

          {/* Maker Lab Telemetry Row: Green Line/Area Chart + Circular Health Gauge */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
            <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-ink">
                    Production &amp; Revenue Overview
                  </h3>
                  <p className="font-mono text-[10px] text-ink-faint">
                    {summary.recent_orders.length} recent orders · {totalRuns} print runs
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded border border-brass/35 bg-brass-soft px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-brass-strong">
                  <span className="size-1.5 rounded-full bg-brass" /> Revenue Trend
                </span>
              </div>
              {(() => {
                const ordered = [...summary.recent_orders].reverse();
                const points = ordered.length >= 2
                  ? ordered.map((o) => ({ label: o.order_code.slice(-4), value: o.total }))
                  : [
                      { label: "Start", value: 0 },
                      { label: "Mid", value: Math.round(summary.total_revenue * 0.5) },
                      { label: "Now", value: summary.total_revenue },
                    ];
                const maxVal = Math.max(1, ...points.map((p) => p.value));
                const w = 600;
                const h = 140;
                const padX = 16;
                const padY = 14;
                const coords = points.map((p, i) => {
                  const x = padX + (i / Math.max(1, points.length - 1)) * (w - padX * 2);
                  const y = h - padY - (p.value / maxVal) * (h - padY * 2);
                  return { x, y, ...p };
                });
                const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
                const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${h - padY} L${coords[0].x.toFixed(1)},${h - padY} Z`;
                return (
                  <div className="w-full overflow-hidden">
                    <svg viewBox={`0 0 ${w} ${h}`} className="h-36 w-full" role="img" aria-label="Revenue trend chart">
                      <defs>
                        <linearGradient id="labGreenArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#22c55e" stopOpacity="0.32" />
                          <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      {[0.25, 0.5, 0.75].map((ratio) => {
                        const gy = padY + ratio * (h - padY * 2);
                        return (
                          <line
                            key={ratio}
                            x1={padX}
                            y1={gy}
                            x2={w - padX}
                            y2={gy}
                            stroke="#232926"
                            strokeDasharray="4 4"
                          />
                        );
                      })}
                      <path d={areaPath} fill="url(#labGreenArea)" />
                      <path d={linePath} fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                      {coords.map((c) => (
                        <circle key={`${c.label}-${c.x}`} cx={c.x} cy={c.y} r="3.5" fill="#0b0d0c" stroke="#4ade80" strokeWidth="2" />
                      ))}
                    </svg>
                    <div className="mt-1 flex justify-between px-2 font-mono text-[9px] uppercase text-ink-faint">
                      {coords.map((c, idx) => (
                        <span key={`${c.label}-${idx}`}>{c.label}</span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* Circular Print Success Gauge ("On Track %") */}
            {(() => {
              const successPct = totalRuns > 0 ? Math.round((summary.completed_runs / totalRuns) * 100) : 100;
              const radius = 48;
              const circumference = 2 * Math.PI * radius;
              const dashOffset = circumference * (1 - successPct / 100);
              return (
                <section className="flex flex-col items-center justify-center rounded-lg border border-line bg-surface p-5">
                  <div className="relative grid size-32 place-items-center">
                    <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
                      <circle cx="60" cy="60" r={radius} fill="none" stroke="#1e2321" strokeWidth="10" />
                      <circle
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="none"
                        stroke={successPct >= 80 ? "#22c55e" : "#f59e0b"}
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-brass-strong">
                        {successPct >= 80 ? "On Track" : "Check Runs"}
                      </span>
                      <span className="font-mono text-2xl font-bold tabular-nums text-ink">
                        {successPct}%
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 text-center font-mono text-[10px] text-ink-soft">
                    {summary.completed_runs} done · {summary.failed_runs} failed
                  </p>
                </section>
              );
            })()}
          </div>

          {/* Visual Telemetry Bars */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* P&L Waterfall Bars */}
            <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-line pb-2.5">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink">
                  Revenue vs Cost Breakdown
                </h3>
                <span className="font-mono text-[10px] text-ink-faint">
                  {totalRuns} runs · {wasteRate.toFixed(1)}% waste
                </span>
              </div>
              <div className="space-y-3 font-mono text-[11px]">
                {[
                  { label: "Revenue", value: summary.total_revenue, color: "bg-cream" },
                  { label: "Production COGS", value: productionCost, color: "bg-amber-400" },
                  { label: "Failed Waste", value: summary.total_failed_waste, color: "bg-rose-400" },
                  { label: "Operating Exp", value: summary.total_operating_expenses, color: "bg-orange-400" },
                  {
                    label: "Net Profit",
                    value: summary.net_profit,
                    color: summary.net_profit >= 0 ? "bg-emerald-400" : "bg-rose-500",
                  },
                ].map((bar) => {
                  const pct = Math.min(100, Math.max(0, (Math.abs(bar.value) / maxBreakdown) * 100));
                  return (
                    <div key={bar.label}>
                      <div className="mb-1 flex justify-between gap-2">
                        <span className="text-ink-soft">{bar.label}</span>
                        <span className="font-bold tabular-nums text-ink">{formatMMK(bar.value)}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-sm bg-paper">
                        <div className={`h-full rounded-sm ${bar.color}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Channel Share Bars */}
            <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-line pb-2.5">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink">
                  Sales by Channel
                </h3>
                <span className="font-mono text-[10px] text-ink-faint">
                  {summary.order_count} orders
                </span>
              </div>
              <div className="space-y-3">
                {salesChannels.map((channel, idx) => {
                  const row = summary.by_source.find((item) => item.source === channel.source);
                  const rev = row?.revenue ?? 0;
                  const ordersCount = row?.order_count ?? 0;
                  const pct = summary.total_revenue > 0 ? (rev / summary.total_revenue) * 100 : 0;
                  const barColors = ["bg-green-500", "bg-sky-500", "bg-amber-400", "bg-indigo-400", "bg-emerald-400", "bg-green-400"];
                  return (
                    <div key={channel.source}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-ink">
                          {channel.label}{" "}
                          <span className="font-mono text-[10px] text-ink-faint">({ordersCount})</span>
                        </span>
                        <span className="font-mono text-[11px] font-bold tabular-nums text-ink">
                          {formatMMK(rev)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-sm bg-paper">
                        <div className={`h-full rounded-sm ${barColors[idx % barColors.length]}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <ExpensesManager period={period} month={month} onRefreshSummary={loadSummary} />

          {/* Recent Orders */}
          <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink">
                Recent Orders ({summary.recent_orders.length})
              </h3>
              {hasUnlinkedZeroCost ? (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                  <AlertTriangle size={11} /> Some orders have 0 actual cost (link prints in History)
                </span>
              ) : null}
            </div>

            {summary.recent_orders.length === 0 ? (
              <p className="py-8 text-center font-mono text-xs text-ink-faint">No orders in this period.</p>
            ) : (
              <>
                {/* Mobile stacked cards */}
                <div className="space-y-2 md:hidden">
                  {summary.recent_orders.map((order) => (
                    <article key={order.id} className="rounded-lg border border-line bg-paper p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-brass-strong">{order.order_code}</p>
                          <p className="truncate text-xs text-ink">{order.customer_name || "Walk-in"}</p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-ink">
                          {formatMMK(order.total)}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2 font-mono text-[10px]">
                        <div>
                          <span className="text-ink-faint">Cost: </span>
                          <span className={order.actual_cost === 0 ? "text-amber-300" : "text-ink"}>
                            {formatMMK(order.actual_cost)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-ink-faint">Profit: </span>
                          <span className={order.net_profit >= 0 ? "text-emerald-300" : "text-rose-300"}>
                            {formatMMK(order.net_profit)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2 flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openOrderEdit(order)}
                          className="rounded border border-line-strong bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold text-ink"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingOrder(order)}
                          className="rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-rose-300"
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                      <tr>
                        <th className="pb-2.5 pr-3">Order Code</th>
                        <th className="pb-2.5 pr-3">Customer</th>
                        <th className="pb-2.5 pr-3 text-right">Total</th>
                        <th className="pb-2.5 pr-3 text-right">Due</th>
                        <th className="pb-2.5 pr-3 text-right">Actual Cost</th>
                        <th className="pb-2.5 pr-3 text-right">Net Profit</th>
                        <th className="pb-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {summary.recent_orders.map((order) => (
                        <tr key={order.id} className="hover:bg-paper/60">
                          <td className="whitespace-nowrap py-2.5 pr-3 font-mono font-bold text-brass-strong">
                            {order.order_code}
                            {order.document_type === "quotation" ? (
                              <Badge tone="indigo" className="ml-2">Quote</Badge>
                            ) : null}
                          </td>
                          <td className="max-w-44 truncate py-2.5 pr-3 text-ink">
                            {order.customer_name || "Walk-in"}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right font-mono tabular-nums text-ink">
                            {formatMMK(order.total)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right font-mono tabular-nums text-amber-300">
                            {formatMMK(order.balance_due)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right font-mono tabular-nums">
                            <span className={order.actual_cost === 0 ? "text-amber-300" : "text-ink-soft"}>
                              {formatMMK(order.actual_cost)}
                            </span>
                          </td>
                          <td
                            className={`whitespace-nowrap py-2.5 pr-3 text-right font-mono font-bold tabular-nums ${
                              order.net_profit >= 0 ? "text-emerald-300" : "text-rose-300"
                            }`}
                          >
                            {formatMMK(order.net_profit)}
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => openOrderEdit(order)}
                                aria-label={`Edit ${order.order_code}`}
                                className="rounded border border-line-strong bg-paper p-1.5 text-ink-soft hover:text-ink"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingOrder(order)}
                                aria-label={`Delete ${order.order_code}`}
                                className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      ) : null}

      <Modal
        open={Boolean(editingOrder)}
        onClose={() => setEditingOrder(null)}
        eyebrow="Edit Order"
        title={editingOrder?.order_code ?? ""}
      >
        {editingOrder ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={labelClass}>Customer Name</span>
                <input
                  value={orderEditForm.customerName}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerName: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Phone</span>
                <input
                  value={orderEditForm.customerPhone}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerPhone: e.target.value }))}
                  className={`${inputClass} font-mono`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Social Handle</span>
                <input
                  value={orderEditForm.customerHandle}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerHandle: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Source</span>
                <select
                  value={orderEditForm.orderSource}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, orderSource: e.target.value }))}
                  className={inputClass}
                >
                  {["website", "tiktok", "telegram", "viber", "messenger", "walk_in"].map((src) => (
                    <option key={src} value={src}>
                      {src === "walk_in" ? "Walk-in" : src.charAt(0).toUpperCase() + src.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Address / Notes</span>
                <textarea
                  rows={2}
                  value={orderEditForm.customerAddress}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerAddress: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-line-strong bg-paper p-2.5 text-xs text-ink outline-none focus:border-brass"
                />
              </label>
              <label className="block">
                <span className={labelClass}>Discount (MMK)</span>
                <input
                  type="number"
                  min="0"
                  max={editingOrder.subtotal}
                  value={orderEditForm.discount}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, discount: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Paid (MMK)</span>
                <input
                  type="number"
                  min="0"
                  value={orderEditForm.paidAmount}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, paidAmount: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Actual Cost (MMK)</span>
                <input
                  type="number"
                  min="0"
                  value={orderEditForm.actualCost}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, actualCost: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingOrder(null)}>
                Cancel
              </Button>
              <Button type="button" variant="accent" disabled={orderEditBusy} onClick={() => void saveOrderEdit()}>
                {orderEditBusy ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingOrder)}
        title={`Delete ${deletingOrder?.order_code ?? "order"}?`}
        description="Any deducted ready-made stock will be restored, and linked print runs will be unlinked."
        confirmLabel="Delete Order"
        destructive
        busy={deleteBusy}
        onConfirm={() => void confirmDeleteOrder()}
        onCancel={() => setDeletingOrder(null)}
      />
    </section>
  );
}
