"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { notifyGoogleSheetsSync } from "@/lib/google-sheets-sync-client";

export type ExpensePeriod = "today" | "30d" | "month" | "all";
export type ExpenseCategory =
  | "packaging"
  | "spare_parts"
  | "accessories"
  | "marketing"
  | "utilities"
  | "delivery"
  | "equipment"
  | "filament_stock"
  | "other";

type StudioExpense = {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  title: string;
  amount_mmk: number;
  vendor: string;
  notes: string;
};

const categories: { value: ExpenseCategory; label: string }[] = [
  { value: "packaging", label: "Packaging" },
  { value: "spare_parts", label: "Spare Parts / Nozzle" },
  { value: "accessories", label: "Accessories" },
  { value: "marketing", label: "Marketing / Ads" },
  { value: "utilities", label: "Utilities / Internet" },
  { value: "delivery", label: "Delivery" },
  { value: "equipment", label: "Equipment" },
  { value: "filament_stock", label: "Filament Stock (Cash-Out Only)" },
  { value: "other", label: "Other" },
];

function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return categories.some((category) => category.value === value);
}

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function getYangonDate(date: Date) {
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
  return `${year}-${month}-${day}`;
}

function getNextMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthNumber, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function getPeriodStart(period: ExpensePeriod, month: string) {
  if (period === "all") return null;
  if (period === "month") return `${month}-01`;
  const now = new Date();
  if (period === "today") return getYangonDate(now);
  return getYangonDate(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000));
}

function parseExpenses(value: unknown): StudioExpense[] {
  if (!Array.isArray(value)) throw new Error("Expense history returned an unexpected response.");
  return value.map((entry) => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error("Expense history contains an invalid entry.");
    }
    const expense = entry as Record<string, unknown>;
    const amount = numberValue(expense.amount_mmk);
    if (
      typeof expense.id !== "string" ||
      typeof expense.expense_date !== "string" ||
      !isExpenseCategory(expense.category) ||
      typeof expense.title !== "string" ||
      amount === null ||
      (typeof expense.vendor !== "string" && expense.vendor !== null) ||
      (typeof expense.notes !== "string" && expense.notes !== null)
    ) {
      throw new Error("Expense history contains an invalid entry.");
    }
    return {
      id: expense.id,
      expense_date: expense.expense_date,
      category: expense.category,
      title: expense.title,
      amount_mmk: amount,
      vendor: typeof expense.vendor === "string" ? expense.vendor : "",
      notes: typeof expense.notes === "string" ? expense.notes : "",
    };
  });
}

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} MMK`;
}

function formatExpenseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "Asia/Yangon",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function ExpensesManager({
  period,
  month,
  onRefreshSummary,
}: {
  period: ExpensePeriod;
  month: string;
  onRefreshSummary: () => Promise<void>;
}) {
  const [expenseDate, setExpenseDate] = useState(() => getYangonDate(new Date()));
  const [category, setCategory] = useState<ExpenseCategory>("packaging");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [vendor, setVendor] = useState("");
  const [notes, setNotes] = useState("");
  const [expenses, setExpenses] = useState<StudioExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [editingExpense, setEditingExpense] = useState<StudioExpense | null>(null);
  const isFilamentStock = category === "filament_stock";

  const loadExpenses = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured. Expense tracking is unavailable.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      let query = supabase
        .from("studio_expenses")
        .select("id, expense_date, category, title, amount_mmk, vendor, notes")
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false });
      const periodStart = getPeriodStart(period, month);
      if (periodStart) query = query.gte("expense_date", periodStart);
      if (period === "month") query = query.lt("expense_date", getNextMonth(month));
      const { data, error: queryError } = await query;
      if (queryError) throw new Error(queryError.message);
      setExpenses(parseExpenses(data));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load expense history.");
    } finally {
      setLoading(false);
    }
  }, [period, month]);

  useEffect(() => {
    void Promise.resolve().then(loadExpenses);
  }, [loadExpenses]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedAmount = Number(amount);
    if (!title.trim() || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError("Enter an expense title and a valid non-negative amount.");
      return;
    }
    if (!supabase) {
      setError("Supabase is not configured. Expense could not be saved.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw new Error(userError.message);
      const { error: insertError } = await supabase.from("studio_expenses").insert({
        expense_date: expenseDate,
        category,
        title: title.trim(),
        amount_mmk: parsedAmount,
        vendor: vendor.trim() || null,
        notes: notes.trim() || null,
        include_in_pnl: !isFilamentStock,
        created_by: userData.user?.id ?? null,
      });
      if (insertError) throw new Error(insertError.message);
      notifyGoogleSheetsSync();
      setTitle("");
      setAmount("");
      setVendor("");
      setNotes("");
      await Promise.all([loadExpenses(), onRefreshSummary()]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save expense.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteExpense(expense: StudioExpense) {
    if (!window.confirm(`Delete "${expense.title}" (${formatMMK(expense.amount_mmk)})?`)) return;
    if (!supabase) {
      setError("Supabase is not configured. Expense could not be deleted.");
      return;
    }
    setBusyId(expense.id);
    setError("");
    try {
      const { error: deleteError } = await supabase
        .from("studio_expenses")
        .delete()
        .eq("id", expense.id);
      if (deleteError) throw new Error(deleteError.message);
      notifyGoogleSheetsSync();
      await Promise.all([loadExpenses(), onRefreshSummary()]);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete expense.");
    } finally {
      setBusyId(null);
    }
  }

  async function saveExpenseEdit() {
    if (!editingExpense || !supabase) return;
    const amountValue = editingExpense.amount_mmk;
    if (!editingExpense.title.trim() || !Number.isFinite(amountValue) || amountValue < 0) {
      setError("Enter a valid title and non-negative amount.");
      return;
    }
    setBusyId(editingExpense.id);
    setError("");
    try {
      const { error: updateError } = await supabase
        .from("studio_expenses")
        .update({
          expense_date: editingExpense.expense_date,
          category: editingExpense.category,
          title: editingExpense.title.trim(),
          amount_mmk: amountValue,
          vendor: editingExpense.vendor.trim() || null,
          notes: editingExpense.notes.trim() || null,
          include_in_pnl: editingExpense.category !== "filament_stock",
        })
        .eq("id", editingExpense.id);
      if (updateError) throw new Error(updateError.message);
      notifyGoogleSheetsSync();
      setEditingExpense(null);
      await Promise.all([loadExpenses(), onRefreshSummary()]);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update expense.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm sm:p-6">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Expenses &amp; Purchases</h3>
        <p className="mt-1 text-xs text-slate-500">Track operating costs and stock cash-out separately from per-print filament COGS.</p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-slate-700">
          Date
          <input
            required
            type="date"
            value={expenseDate}
            onChange={(event) => setExpenseDate(event.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Category
          <select
            value={category}
            onChange={(event) => {
              const nextCategory = event.target.value;
              if (isExpenseCategory(nextCategory)) setCategory(nextCategory);
            }}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-normal"
          >
            {categories.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Item / Title
          <input
            required
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Packing boxes"
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Amount (MMK)
          <input
            required
            type="number"
            min="0"
            step="1"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700 sm:col-span-1 lg:col-span-2">
          Vendor <span className="font-normal text-slate-400">(optional)</span>
          <input
            maxLength={160}
            value={vendor}
            onChange={(event) => setVendor(event.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700 sm:col-span-1 lg:col-span-2">
          Notes <span className="font-normal text-slate-400">(optional)</span>
          <input
            maxLength={500}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-normal"
          />
        </label>
        <div className="flex flex-col justify-end gap-2 sm:col-span-2 lg:col-span-4 sm:flex-row sm:items-center sm:justify-between">
          {isFilamentStock ? (
            <p className="text-xs text-amber-200">
              Tracked as cash-out only; filament cost is already deducted per print via Spoolman.
            </p>
          ) : <span />}
          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-lg bg-brass px-4 text-xs font-semibold text-night hover:bg-brass-bright disabled:opacity-50"
          >
            {saving ? "Saving…" : "Add Expense"}
          </button>
        </div>
      </form>

      {error ? <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{error}</p> : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Category</th>
              <th className="px-3 py-2.5">Title</th>
              <th className="px-3 py-2.5">Vendor</th>
              <th className="px-3 py-2.5 text-right">Amount</th>
              <th className="px-3 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {expenses.map((expense) => (
              <tr key={expense.id}>
                <td className="whitespace-nowrap px-3 py-3 text-slate-500">{formatExpenseDate(expense.expense_date)}</td>
                <td className="px-3 py-3">
                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                    expense.category === "filament_stock" ? "bg-amber-500/10 text-amber-200" : "bg-brass/10 text-brass-strong"
                  }`}>
                    {categories.find((option) => option.value === expense.category)?.label ?? expense.category}
                  </span>
                </td>
                <td className="max-w-56 truncate px-3 py-3 font-medium text-slate-800">{expense.title}</td>
                <td className="max-w-40 truncate px-3 py-3 text-slate-500">{expense.vendor || "—"}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-slate-800">{formatMMK(expense.amount_mmk)}</td>
                <td className="px-3 py-3 text-right">
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingExpense({ ...expense })}
                      aria-label={`Edit ${expense.title}`}
                      className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === expense.id}
                      onClick={() => void deleteExpense(expense)}
                      className="rounded-md px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
                    >
                      {busyId === expense.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && expenses.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-7 text-center text-slate-500">No expenses in this period.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        {loading ? <p className="py-5 text-center text-xs text-slate-500">Loading expense history…</p> : null}
      </div>

      {editingExpense ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-night/70 p-4" role="dialog" aria-modal="true" aria-label={`Edit ${editingExpense.title}`}>
          <section className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-surface p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brass">Edit expense</p>
                <h3 className="mt-1 text-lg font-bold text-slate-950">{editingExpense.title}</h3>
              </div>
              <button type="button" onClick={() => setEditingExpense(null)} className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">Close</button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Date
                <input type="date" value={editingExpense.expense_date} onChange={(event) => setEditingExpense((expense) => expense ? { ...expense, expense_date: event.target.value } : expense)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Category
                <select value={editingExpense.category} onChange={(event) => {
                  const categoryValue = event.target.value;
                  if (isExpenseCategory(categoryValue)) setEditingExpense((expense) => expense ? { ...expense, category: categoryValue } : expense);
                }} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-surface px-3 text-sm">
                  {categories.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Item / Title
                <input value={editingExpense.title} onChange={(event) => setEditingExpense((expense) => expense ? { ...expense, title: event.target.value } : expense)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Amount (MMK)
                <input type="number" min="0" step="1" value={editingExpense.amount_mmk} onChange={(event) => setEditingExpense((expense) => expense ? { ...expense, amount_mmk: Number(event.target.value) } : expense)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Vendor
                <input value={editingExpense.vendor} onChange={(event) => setEditingExpense((expense) => expense ? { ...expense, vendor: event.target.value } : expense)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Notes
                <input value={editingExpense.notes} onChange={(event) => setEditingExpense((expense) => expense ? { ...expense, notes: event.target.value } : expense)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
              </label>
            </div>
            {editingExpense.category === "filament_stock" ? (
              <p className="mt-3 text-xs text-amber-200">Tracked as cash-out only; filament cost is already deducted per print via Spoolman.</p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingExpense(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancel</button>
              <button type="button" disabled={busyId === editingExpense.id} onClick={() => void saveExpenseEdit()} className="h-10 rounded-lg bg-brass px-4 text-sm font-semibold text-night hover:bg-brass-bright disabled:opacity-50">
                {busyId === editingExpense.id ? "Saving…" : "Save changes"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
