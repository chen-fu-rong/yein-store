import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { buildStudioReport, parseStudioReportOptions } from "../lib/studio-reports";

type Row = Record<string, unknown>;

type QueryBuilder = {
  _rows: Row[];
  select: () => QueryBuilder;
  order: () => QueryBuilder;
  gte: () => QueryBuilder;
  lt: () => QueryBuilder;
  range: (from: number, to: number) => Promise<{ data: Row[]; error: null }>;
};

function makeSupabase(tables: Record<string, Row[]>): SupabaseClient {
  const builders: Record<string, QueryBuilder> = {};
  return {
    from(table: string) {
      if (!builders[table]) {
        const builder: QueryBuilder = {
          _rows: tables[table] ?? [],
          select: () => builder,
          order: () => builder,
          gte: () => builder,
          lt: () => builder,
          range: async (from, to) => ({ data: builder._rows.slice(from, to + 1), error: null }),
        };
        builders[table] = builder;
      }
      return builders[table];
    },
  } as unknown as SupabaseClient;
}

function order(overrides: Row = {}): Row {
  return {
    id: "order-1",
    order_code: "YEIN-WEB-01-01-ORD-0001",
    created_at: "2026-12-01T00:00:00+06:30",
    customer_name: "Cust",
    customer_phone: "",
    customer_address: "",
    customer_handle: "",
    order_source: "website",
    status: "completed",
    payment_status: "paid",
    document_type: "receipt",
    quotation_status: null,
    subtotal: 10000,
    discount_amount: 0,
    total: 10000,
    paid_amount: 10000,
    balance_due: 0,
    actual_cost: 2000,
    net_profit: 8000,
    extra_cost: 0,
    ...overrides,
  };
}

function run(overrides: Row = {}): Row {
  return {
    id: "run-1",
    status: "completed",
    filament_cost: 1000,
    power_wear_cost: 200,
    exclude_from_pnl: false,
    ...overrides,
  };
}

function expense(overrides: Row = {}): Row {
  return {
    id: "exp-1",
    expense_date: "2026-12-01",
    category: "rent",
    title: "Shop rent",
    vendor: "Landlord",
    amount_mmk: 50000,
    include_in_pnl: true,
    notes: "",
    ...overrides,
  };
}

const empty = { studio_expenses: [] };

describe("parseStudioReportOptions", () => {
  it("defaults to all-time with the current Yangon month", () => {
    const options = parseStudioReportOptions(null, null);
    expect(options.period).toBe("all");
    expect(options.month).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
  });

  it("rejects an unknown period", () => {
    expect(() => parseStudioReportOptions("year", null)).toThrow(/Period must be/);
  });

  it("rejects a malformed month when the period is month", () => {
    expect(() => parseStudioReportOptions("month", "2026-13")).toThrow(/YYYY-MM/);
  });

  it("accepts a valid month", () => {
    expect(parseStudioReportOptions("month", "2026-11")).toEqual({
      period: "month",
      month: "2026-11",
    });
  });
});

describe("buildStudioReport — quotation eligibility", () => {
  it("counts only confirmed/converted quotations and excludes drafts, expired, cancelled and rejected orders", async () => {
    const report = await buildStudioReport(
      makeSupabase({
        orders: [
          order({ id: "q-confirmed", document_type: "quotation", quotation_status: "confirmed", total: 10000, paid_amount: 10000, balance_due: 0, status: "confirmed" }),
          order({ id: "q-draft", document_type: "quotation", quotation_status: "draft", total: 5000 }),
          order({ id: "q-expired", document_type: "quotation", quotation_status: "expired", total: 3000 }),
          order({ id: "cancelled", status: "cancelled", total: 7000 }),
          order({ id: "rejected", payment_status: "rejected", total: 2000 }),
          order({ id: "receipt", status: "pending", total: 4000, paid_amount: 0, balance_due: 4000 }),
        ],
        ...empty,
      }),
      { period: "all" },
    );

    expect(report.summary.order_count).toBe(2);
    expect(report.summary.total_revenue).toBe(14000);
    expect(report.summary.total_collected).toBe(10000);
    expect(report.summary.total_outstanding).toBe(4000);
  });

  it("includes converted quotations", async () => {
    const report = await buildStudioReport(
      makeSupabase({
        orders: [
          order({ id: "q-converted", document_type: "quotation", quotation_status: "converted", total: 25000, paid_amount: 25000 }),
        ],
        ...empty,
      }),
      { period: "all" },
    );

    expect(report.summary.order_count).toBe(1);
    expect(report.summary.total_revenue).toBe(25000);
  });
});

describe("buildStudioReport — print run costs", () => {
  it("excludes printing runs from costed totals and counts failed waste", async () => {
    const report = await buildStudioReport(
      makeSupabase({
        orders: [order()],
        print_runs: [
          run({ id: "done", status: "completed", filament_cost: 1000, power_wear_cost: 200 }),
          run({ id: "printing", status: "printing", filament_cost: 5000, power_wear_cost: 999 }),
          run({ id: "failed", status: "failed", filament_cost: 2000, power_wear_cost: 300 }),
          run({ id: "excluded", status: "completed", filament_cost: 9999, exclude_from_pnl: true }),
        ],
        ...empty,
      }),
      { period: "all" },
    );

    expect(report.summary.total_filament_cost).toBe(3000);
    expect(report.summary.total_power_wear_cost).toBe(500);
    expect(report.summary.total_failed_waste).toBe(2300);
    expect(report.summary.completed_runs).toBe(1);
    expect(report.summary.failed_runs).toBe(1);
  });
});

describe("buildStudioReport — expenses and P&L", () => {
  it("splits operating expenses from stock purchases and nets them correctly", async () => {
    const report = await buildStudioReport(
      makeSupabase({
        orders: [order()],
        print_runs: [run({ filament_cost: 1000, power_wear_cost: 0 })],
        studio_expenses: [
          expense({ id: "op", amount_mmk: 50000, include_in_pnl: true }),
          expense({ id: "stock", category: "filament", amount_mmk: 20000, include_in_pnl: false }),
        ],
      }),
      { period: "all" },
    );

    expect(report.summary.total_operating_expenses).toBe(50000);
    expect(report.summary.total_stock_purchases).toBe(20000);
    expect(report.summary.gross_profit).toBe(9000);
    expect(report.summary.net_profit).toBe(9000 - 50000);
  });
});

describe("buildStudioReport — pagination", () => {
  it("reads every page instead of stopping at the first page", async () => {
    const orders = Array.from({ length: 1005 }, (_, index) =>
      order({ id: `order-${index}`, total: 100, paid_amount: 100, balance_due: 0 }),
    );

    const report = await buildStudioReport(makeSupabase({ orders, ...empty }), { period: "all" });

    expect(report.summary.order_count).toBe(1005);
    expect(report.summary.total_revenue).toBe(100500);
  });
});