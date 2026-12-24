"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { notifyGoogleSheetsSync } from "@/lib/google-sheets-sync-client";
import { formatMMK } from "@/lib/studio-pricing";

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
  { value: "filament_stock", label: "Filament Stock (Cash-Out)" },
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
  const { toast } = useToast();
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
  const [deletingExpense, setDeletingExpense] = useState<StudioExpense | null>(null);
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
      toast("Expense added", "success");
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

  async function confirmDeleteExpense() {
    if (!deletingExpense || !supabase) return;
    setBusyId(deletingExpense.id);
    setError("");
    try {
      const { error: deleteError } = await supabase
        .from("studio_expenses")
        .delete()
        .eq("id", deletingExpense.id);
      if (deleteError) throw new Error(deleteError.message);
      notifyGoogleSheetsSync();
      toast(`Deleted "${deletingExpense.title}"`, "success");
      setDeletingExpense(null);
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
      toast("Expense updated", "success");
      setEditingExpense(null);
      await Promise.all([loadExpenses(), onRefreshSummary()]);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update expense.");
    } finally {
      setBusyId(null);
    }
  }

  const labelClass = "font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft";
  const inputClass =
    "mt-1 h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-xs text-ink outline-none focus:border-brass";

  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="border-b border-line pb-3">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
          Ledger // Outflows
        </p>
        <h3 className="mt-0.5 font-display text-base font-bold text-ink">
          Expenses &amp; Purchases
        </h3>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-lg border border-line bg-paper p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className={labelClass}>Date</span>
          <input
            required
            type="date"
            value={expenseDate}
            onChange={(event) => setExpenseDate(event.target.value)}
            className={`${inputClass} font-mono`}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Category</span>
          <select
            value={category}
            onChange={(event) => {
              if (isExpenseCategory(event.target.value)) setCategory(event.target.value);
            }}
            className={inputClass}
          >
            {categories.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Item / Title</span>
          <input
            required
            maxLength={160}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Packing boxes"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Amount (MMK)</span>
          <input
            required
            type="number"
            min="0"
            step="1"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={`${inputClass} font-mono tabular-nums`}
          />
        </label>
        <label className="block lg:col-span-2">
          <span className={labelClass}>Vendor (optional)</span>
          <input
            maxLength={160}
            value={vendor}
            onChange={(event) => setVendor(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block lg:col-span-2">
          <span className={labelClass}>Notes (optional)</span>
          <input
            maxLength={500}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={inputClass}
          />
        </label>
        <div className="flex flex-col justify-between gap-2 sm:col-span-2 lg:col-span-4 sm:flex-row sm:items-center">
          {isFilamentStock ? (
            <p className="text-xs text-amber-200">
              Cash-out only — filament COGS is deducted per print via Spoolman.
            </p>
          ) : (
            <span />
          )}
          <Button type="submit" variant="accent" size="sm" disabled={saving}>
            {saving ? "Saving…" : "Add Expense"}
          </Button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="py-6 text-center font-mono text-xs text-ink-faint">Loading expenses…</p>
      ) : expenses.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong py-7 text-center font-mono text-xs text-ink-faint">
          No expenses recorded in this period.
        </p>
      ) : (
        <>
          {/* Mobile stacked cards */}
          <div className="space-y-2 md:hidden">
            {expenses.map((expense) => (
              <article key={expense.id} className="rounded-lg border border-line bg-paper p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">{expense.title}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-ink-soft">
                      {formatExpenseDate(expense.expense_date)}
                      {expense.vendor ? ` · ${expense.vendor}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-ink">
                    {formatMMK(expense.amount_mmk)}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2">
                  <Badge tone={expense.category === "filament_stock" ? "amber" : "brass"}>
                    {categories.find((o) => o.value === expense.category)?.label ?? expense.category}
                  </Badge>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingExpense({ ...expense })}
                      aria-label={`Edit ${expense.title}`}
                      className="rounded border border-line-strong bg-surface p-1.5 text-ink-soft hover:text-ink"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingExpense(expense)}
                      aria-label={`Delete ${expense.title}`}
                      className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                <tr>
                  <th className="pb-2.5 pr-3">Date</th>
                  <th className="pb-2.5 pr-3">Category</th>
                  <th className="pb-2.5 pr-3">Title</th>
                  <th className="pb-2.5 pr-3">Vendor</th>
                  <th className="pb-2.5 pr-3 text-right">Amount</th>
                  <th className="pb-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {expenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-paper/60">
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-ink-soft">
                      {formatExpenseDate(expense.expense_date)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={expense.category === "filament_stock" ? "amber" : "brass"}>
                        {categories.find((o) => o.value === expense.category)?.label ?? expense.category}
                      </Badge>
                    </td>
                    <td className="max-w-56 truncate py-2.5 pr-3 font-medium text-ink">
                      {expense.title}
                    </td>
                    <td className="max-w-40 truncate py-2.5 pr-3 text-ink-soft">
                      {expense.vendor || "—"}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-right font-mono font-bold tabular-nums text-ink">
                      {formatMMK(expense.amount_mmk)}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingExpense({ ...expense })}
                          aria-label={`Edit ${expense.title}`}
                          className="rounded border border-line-strong bg-paper p-1.5 text-ink-soft hover:text-ink"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === expense.id}
                          onClick={() => setDeletingExpense(expense)}
                          aria-label={`Delete ${expense.title}`}
                          className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-45"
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

      <Modal
        open={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        eyebrow="Edit Expense"
        title={editingExpense?.title ?? ""}
      >
        {editingExpense ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={labelClass}>Date</span>
                <input
                  type="date"
                  value={editingExpense.expense_date}
                  onChange={(e) =>
                    setEditingExpense((ex) => (ex ? { ...ex, expense_date: e.target.value } : ex))
                  }
                  className={`${inputClass} font-mono`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Category</span>
                <select
                  value={editingExpense.category}
                  onChange={(e) => {
                    if (isExpenseCategory(e.target.value)) {
                      setEditingExpense((ex) =>
                        ex ? { ...ex, category: e.target.value as ExpenseCategory } : ex,
                      );
                    }
                  }}
                  className={inputClass}
                >
                  {categories.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>Title</span>
                <input
                  value={editingExpense.title}
                  onChange={(e) =>
                    setEditingExpense((ex) => (ex ? { ...ex, title: e.target.value } : ex))
                  }
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Amount (MMK)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={editingExpense.amount_mmk}
                  onChange={(e) =>
                    setEditingExpense((ex) =>
                      ex ? { ...ex, amount_mmk: Number(e.target.value) } : ex,
                    )
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Vendor</span>
                <input
                  value={editingExpense.vendor}
                  onChange={(e) =>
                    setEditingExpense((ex) => (ex ? { ...ex, vendor: e.target.value } : ex))
                  }
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Notes</span>
                <input
                  value={editingExpense.notes}
                  onChange={(e) =>
                    setEditingExpense((ex) => (ex ? { ...ex, notes: e.target.value } : ex))
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingExpense(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="accent"
                disabled={busyId === editingExpense.id}
                onClick={() => void saveExpenseEdit()}
              >
                {busyId === editingExpense.id ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        title={`Delete "${deletingExpense?.title ?? ""}"?`}
        description={`This removes ${deletingExpense ? formatMMK(deletingExpense.amount_mmk) : "this expense"} from your ledger and recalculates P&L totals.`}
        confirmLabel="Delete Expense"
        destructive
        busy={Boolean(deletingExpense && busyId === deletingExpense.id)}
        onConfirm={() => void confirmDeleteExpense()}
        onCancel={() => setDeletingExpense(null)}
      />
    </section>
  );
}
