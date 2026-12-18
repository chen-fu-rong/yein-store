import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export type StudioReportPeriod = "today" | "30d" | "all" | "month";

export type StudioReportOptions = {
  period?: StudioReportPeriod;
  month?: string;
};

type ReportOrder = {
  id: string;
  order_code: string;
  created_at: string;
  created_at_mmt: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  customer_handle: string;
  order_source: string;
  status: string;
  payment_status: string;
  document_type: "quotation" | "receipt";
  quotation_status: string | null;
  subtotal: number;
  discount_amount: number;
  total: number;
  paid_amount: number;
  balance_due: number;
  actual_cost: number;
  net_profit: number;
};

type ReportExpense = {
  id: string;
  expense_date: string;
  category: string;
  title: string;
  vendor: string;
  amount_mmk: number;
  include_in_pnl: boolean;
  notes: string;
};

type ReportRun = {
  status: string;
  filament_cost: number;
  power_wear_cost: number;
  exclude_from_pnl?: boolean;
};

type ReportOrderSource = {
  source: string;
  order_count: number;
  revenue: number;
  net_profit: number;
};

type ReportExpenseCategory = {
  category: string;
  total_mmk: number;
  count: number;
};

type ReportSummary = {
  total_revenue: number;
  total_collected: number;
  total_outstanding: number;
  total_filament_cost: number;
  total_power_wear_cost: number;
  total_extra_cost: number;
  total_failed_waste: number;
  gross_profit: number;
  total_operating_expenses: number;
  net_profit: number;
  total_stock_purchases: number;
  order_count: number;
  completed_runs: number;
  failed_runs: number;
  by_source: ReportOrderSource[];
  expenses_by_category: ReportExpenseCategory[];
};

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function yangonParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error("Unable to determine the current Yangon date.");
  return { year, month, day, date: `${year}-${month}-${day}` };
}

export function currentYangonMonth() {
  const { year, month } = yangonParts(new Date());
  return `${year}-${month}`;
}

export function parseStudioReportOptions(
  periodValue: string | null,
  monthValue: string | null,
): Required<StudioReportOptions> {
  const period = periodValue ?? "all";
  if (period !== "today" && period !== "30d" && period !== "all" && period !== "month") {
    throw new Error("Period must be today, 30d, month, or all.");
  }

  const month = monthValue ?? currentYangonMonth();
  if (period === "month" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("Month must use YYYY-MM format.");
  }
  return { period, month };
}

function getReportRange(options: Required<StudioReportOptions>) {
  const now = new Date();
  if (options.period === "all") {
    return { start: null, end: null, expenseStart: null, expenseEnd: null };
  }

  if (options.period === "today") {
    const today = yangonParts(now).date;
    const start = new Date(`${today}T00:00:00+06:30`);
    return { start: start.toISOString(), end: now.toISOString(), expenseStart: today, expenseEnd: null };
  }

  if (options.period === "month") {
    const [year, month] = options.month.split("-").map(Number);
    const localStartMs = Date.UTC(year, month - 1, 1) - 390 * 60_000;
    const localEndMs = Date.UTC(year, month, 1) - 390 * 60_000;
    const start = new Date(localStartMs);
    const end = new Date(localEndMs);
    const expenseStart = `${options.month}-01`;
    const nextMonth = new Date(Date.UTC(year, month, 1));
    const expenseEnd = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, "0")}-01`;
    return {
      start: start.toISOString(),
      end: end.toISOString(),
      expenseStart,
      expenseEnd,
    };
  }

  const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  return {
    start: start.toISOString(),
    end: now.toISOString(),
    expenseStart: yangonParts(start).date,
    expenseEnd: null,
  };
}

function periodLabel(options: Required<StudioReportOptions>) {
  if (options.period === "all") return "All Time";
  if (options.period === "today") return `Today (${yangonParts(new Date()).date} MMT)`;
  if (options.period === "30d") return "Last 30 Days";
  const [year, month] = options.month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Yangon",
  }).format(new Date(Date.UTC(year, month - 1, 15, 12)));
}

function formatYangonDate(value: string) {
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Yangon",
  }).format(new Date(value))} MMT`;
}

type QueryResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

const REPORT_PAGE_SIZE = 1000;

async function fetchAllReportRows<T>(
  label: string,
  buildQuery: (from: number, to: number) => PromiseLike<QueryResult<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += REPORT_PAGE_SIZE) {
    const { data, error } = await buildQuery(from, from + REPORT_PAGE_SIZE - 1);
    if (error) throw new Error(`Unable to load report ${label}: ${error.message}`);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < REPORT_PAGE_SIZE) break;
  }
  return rows;
}

export async function buildStudioReport(
  supabase: SupabaseClient,
  options: StudioReportOptions = {},
) {
  const normalizedOptions = parseStudioReportOptions(
    options.period ?? null,
    options.month ?? null,
  );
  const range = getReportRange(normalizedOptions);

  type OrderRow = {
    id: string;
    order_code: string | null;
    created_at: string;
    customer_name: string | null;
    customer_phone: string | null;
    customer_address: string | null;
    customer_handle: string | null;
    order_source: string | null;
    status: string;
    payment_status: string;
    document_type: string | null;
    quotation_status: string | null;
    subtotal: number | string | null;
    discount_amount: number | string | null;
    total: number | string | null;
    paid_amount: number | string | null;
    balance_due: number | string | null;
    actual_cost: number | string | null;
    net_profit: number | string | null;
    extra_cost: number | string | null;
  };
  type ExpenseRow = {
    id: string;
    expense_date: string;
    category: string;
    title: string;
    vendor: string | null;
    amount_mmk: number | string | null;
    include_in_pnl: boolean | null;
    notes: string | null;
  };

  const [orderRows, runRows, expenseRows] = await Promise.all([
    fetchAllReportRows<OrderRow>("orders", (from, to) => {
      let query = supabase
        .from("orders")
        .select("id, order_code, created_at, customer_name, customer_phone, customer_address, customer_handle, order_source, status, payment_status, document_type, quotation_status, subtotal, discount_amount, total, paid_amount, balance_due, actual_cost, net_profit, extra_cost")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      if (range.start) query = query.gte("created_at", range.start);
      if (range.end) query = query.lt("created_at", range.end);
      return query.range(from, to) as unknown as PromiseLike<QueryResult<OrderRow>>;
    }),
    fetchAllReportRows<ReportRun & { id: string }>("print runs", (from, to) => {
      let query = supabase
        .from("print_runs")
        .select("id, status, filament_cost, power_wear_cost, exclude_from_pnl")
        .order("id", { ascending: true });
      if (range.start) query = query.gte("created_at", range.start);
      if (range.end) query = query.lt("created_at", range.end);
      return query.range(from, to) as unknown as PromiseLike<QueryResult<ReportRun & { id: string }>>;
    }),
    fetchAllReportRows<ExpenseRow>("expenses", (from, to) => {
      let query = supabase
        .from("studio_expenses")
        .select("id, expense_date, category, title, vendor, amount_mmk, include_in_pnl, notes")
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      if (range.expenseStart) query = query.gte("expense_date", range.expenseStart);
      if (range.expenseEnd) query = query.lt("expense_date", range.expenseEnd);
      return query.range(from, to) as unknown as PromiseLike<QueryResult<ExpenseRow>>;
    }),
  ]);

  const orders = orderRows.map((row): ReportOrder => ({
    id: String(row.id ?? ""),
    order_code: typeof row.order_code === "string" ? row.order_code : "",
    created_at: String(row.created_at ?? ""),
    created_at_mmt: formatYangonDate(String(row.created_at ?? "")),
    customer_name: typeof row.customer_name === "string" ? row.customer_name : "",
    customer_phone: typeof row.customer_phone === "string" ? row.customer_phone : "",
    customer_address: typeof row.customer_address === "string" ? row.customer_address : "",
    customer_handle: typeof row.customer_handle === "string" ? row.customer_handle : "",
    order_source: typeof row.order_source === "string" && row.order_source ? row.order_source : "website",
    status: String(row.status ?? "pending"),
    payment_status: String(row.payment_status ?? "pending"),
    document_type: row.document_type === "quotation" ? "quotation" : "receipt",
    quotation_status: typeof row.quotation_status === "string" ? row.quotation_status : null,
    subtotal: numberValue(row.subtotal),
    discount_amount: numberValue(row.discount_amount),
    total: numberValue(row.total),
    paid_amount: numberValue(row.paid_amount),
    balance_due: numberValue(row.balance_due),
    actual_cost: numberValue(row.actual_cost),
    net_profit: numberValue(row.net_profit),
  }));
  const runs = runRows.filter((run) => run.exclude_from_pnl !== true);
  const expenses = expenseRows.map((row): ReportExpense => ({
    id: String(row.id ?? ""),
    expense_date: String(row.expense_date ?? ""),
    category: String(row.category ?? ""),
    title: String(row.title ?? ""),
    vendor: typeof row.vendor === "string" ? row.vendor : "",
    amount_mmk: numberValue(row.amount_mmk),
    include_in_pnl: row.include_in_pnl === true,
    notes: typeof row.notes === "string" ? row.notes : "",
  }));

  const eligibleOrders = orderRows.filter((order) => {
    if (order.status === "cancelled" || order.payment_status === "rejected") return false;
    // A quotation is not a sale until the customer commits (deposit paid =
    // confirmed, or fully paid/converted). Draft, open, expired, and cancelled
    // quotes stay out of revenue, outstanding balance, and source totals.
    if ((order.document_type ?? "receipt") === "quotation") {
      const quoteStatus =
        typeof order.quotation_status === "string" && order.quotation_status
          ? order.quotation_status
          : "quoted";
      return quoteStatus === "confirmed" || quoteStatus === "converted";
    }
    return true;
  });
  const totalRevenue = eligibleOrders.reduce((sum, order) => sum + numberValue(order.total), 0);
  const totalCollected = eligibleOrders.reduce((sum, order) => sum + numberValue(order.paid_amount), 0);
  const totalOutstanding = eligibleOrders.reduce((sum, order) => {
    const outstandingStatus = !["completed", "cancelled", "shipped"].includes(order.status);
    return sum + (outstandingStatus ? numberValue(order.balance_due) : 0);
  }, 0);
  const totalExtraCost = eligibleOrders.reduce((sum, order) => sum + numberValue(order.extra_cost), 0);
  // Runs that are still printing carry estimated/partial cost; count them
  // once they finish so P&L never books an unfinished print.
  const costedRuns = runs.filter((run) => run.status !== "printing");
  const totalFilamentCost = costedRuns.reduce((sum, run) => sum + numberValue(run.filament_cost), 0);
  const totalPowerWearCost = costedRuns.reduce((sum, run) => sum + numberValue(run.power_wear_cost), 0);
  const totalFailedWaste = costedRuns.reduce((sum, run) =>
    sum + (run.status === "failed" || run.status === "cancelled"
      ? numberValue(run.filament_cost) + numberValue(run.power_wear_cost)
      : 0), 0);
  const operatingExpenses = expenses.filter((expense) => expense.include_in_pnl);
  const stockPurchases = expenses.filter((expense) => !expense.include_in_pnl);
  const totalOperatingExpenses = operatingExpenses.reduce((sum, expense) => sum + expense.amount_mmk, 0);
  const totalStockPurchases = stockPurchases.reduce((sum, expense) => sum + expense.amount_mmk, 0);
  const grossProfit = totalRevenue - totalFilamentCost - totalPowerWearCost - totalExtraCost;
  const bySourceMap = new Map<string, ReportOrderSource>();
  for (const order of eligibleOrders) {
    const source =
      typeof order.order_source === "string" && order.order_source
        ? order.order_source
        : "website";
    const existing = bySourceMap.get(source) ?? {
      source,
      order_count: 0,
      revenue: 0,
      net_profit: 0,
    };
    existing.order_count += 1;
    existing.revenue += numberValue(order.total);
    existing.net_profit += numberValue(order.net_profit);
    bySourceMap.set(source, existing);
  }
  const categoryMap = new Map<string, ReportExpenseCategory>();
  for (const expense of operatingExpenses) {
    const existing = categoryMap.get(expense.category) ?? {
      category: expense.category,
      total_mmk: 0,
      count: 0,
    };
    existing.total_mmk += expense.amount_mmk;
    existing.count += 1;
    categoryMap.set(expense.category, existing);
  }

  const summary: ReportSummary = {
    total_revenue: totalRevenue,
    total_collected: totalCollected,
    total_outstanding: totalOutstanding,
    total_filament_cost: totalFilamentCost,
    total_power_wear_cost: totalPowerWearCost,
    total_extra_cost: totalExtraCost,
    total_failed_waste: totalFailedWaste,
    gross_profit: grossProfit,
    total_operating_expenses: totalOperatingExpenses,
    net_profit: grossProfit - totalOperatingExpenses,
    total_stock_purchases: totalStockPurchases,
    order_count: eligibleOrders.length,
    completed_runs: runs.filter((run) => run.status === "completed").length,
    failed_runs: runs.filter((run) => run.status === "failed" || run.status === "cancelled").length,
    by_source: [...bySourceMap.values()].sort((a, b) => a.source.localeCompare(b.source)),
    expenses_by_category: [...categoryMap.values()].sort((a, b) => a.category.localeCompare(b.category)),
  };

  return {
    period: normalizedOptions.period,
    month: normalizedOptions.month,
    periodLabel: periodLabel(normalizedOptions),
    summary,
    orders,
    expenses,
  };
}

