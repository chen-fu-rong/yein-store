"use client";

import { RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDuration, formatMMK } from "@/lib/studio-pricing";
import { printRunTone, type Order, type PrintRunHistoryItem } from "@/components/pos/types";

type PrintHistoryViewProps = {
  runs: PrintRunHistoryItem[];
  loading: boolean;
  error: string;
  query: string;
  setQuery: (v: string) => void;
  status: "all" | "printing" | "completed" | "failed" | "cancelled";
  setStatus: (v: "all" | "printing" | "completed" | "failed" | "cancelled") => void;
  period: "all" | "today" | "30d";
  setPeriod: (v: "all" | "today" | "30d") => void;
  selectedRunId: string | null;
  setSelectedRunId: (id: string) => void;
  selectedIds: Record<string, boolean>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  busyId: string | null;
  linkTarget: string;
  setLinkTarget: (v: string) => void;
  orders: Order[];
  onRefresh: () => void;
  onTogglePnl: (run: PrintRunHistoryItem, exclude: boolean) => void;
  onBulkSetPnl: (exclude: boolean) => void;
  onLinkOrder: (run: PrintRunHistoryItem) => void;
};

export function PrintHistoryView(props: PrintHistoryViewProps) {
  const selectedRun =
    props.runs.find((item) => item.id === props.selectedRunId) ?? props.runs[0] ?? null;
  const selectedCount = props.runs.filter((r) => props.selectedIds[r.id]).length;

  return (
    <section className="space-y-4 print:hidden">
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
              Bambuddy // Print Telemetry
            </p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-ink">
              Print History ({props.runs.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={props.onRefresh}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-paper px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink hover:border-brass"
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {/* Responsive Filter Bar — avoids Search/Status collision */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <label className="sm:col-span-2 lg:col-span-5">
            <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              Search
            </span>
            <span className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-paper px-3 focus-within:border-brass">
              <Search size={13} className="shrink-0 text-ink-faint" />
              <input
                value={props.query}
                onChange={(e) => {
                  props.setQuery(e.target.value);
                  props.setSelectedIds({});
                }}
                placeholder="Filename or archive ID…"
                className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
              />
            </span>
          </label>
          <label className="lg:col-span-2">
            <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              Status
            </span>
            <select
              value={props.status}
              onChange={(e) => {
                props.setStatus(e.target.value as typeof props.status);
                props.setSelectedIds({});
              }}
              className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-xs text-ink"
            >
              <option value="all">All</option>
              <option value="printing">Printing</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label className="lg:col-span-2">
            <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              Period
            </span>
            <select
              value={props.period}
              onChange={(e) => {
                props.setPeriod(e.target.value as typeof props.period);
                props.setSelectedIds({});
              }}
              className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-xs text-ink"
            >
              <option value="all">All time</option>
              <option value="today">Today</option>
              <option value="30d">30 days</option>
            </select>
          </label>
          <div className="flex items-end gap-1.5 sm:col-span-2 lg:col-span-3">
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => props.onBulkSetPnl(false)}
              className="h-9 flex-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 font-mono text-[10px] font-semibold uppercase text-emerald-200 disabled:opacity-40"
            >
              Include{selectedCount > 0 ? ` (${selectedCount})` : ""}
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => props.onBulkSetPnl(true)}
              className="h-9 flex-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 font-mono text-[10px] font-semibold uppercase text-amber-200 disabled:opacity-40"
            >
              Exclude{selectedCount > 0 ? ` (${selectedCount})` : ""}
            </button>
          </div>
        </div>

        {props.error ? (
          <p role="alert" className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            {props.error}
          </p>
        ) : null}

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_340px]">
          {/* Compact Print List — zero horizontal scroll at 1280px or 390px */}
          <div className="overflow-hidden rounded-lg border border-line bg-paper">
            <div className="flex items-center justify-between border-b border-line bg-night px-3 py-2">
              <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-soft">
                <input
                  type="checkbox"
                  disabled={props.loading || props.runs.length === 0}
                  checked={props.runs.length > 0 && props.runs.every((r) => props.selectedIds[r.id])}
                  onChange={(e) =>
                    props.setSelectedIds(
                      e.target.checked
                        ? Object.fromEntries(props.runs.map((r) => [r.id, true]))
                        : {},
                    )
                  }
                  className="size-3.5 rounded border-line-strong accent-brass"
                />
                Select All
              </label>
              <span className="font-mono text-[10px] text-ink-faint">Cost / P&amp;L</span>
            </div>

            <div className="max-h-[540px] divide-y divide-line overflow-y-auto">
              {props.loading ? (
                <p className="py-10 text-center font-mono text-xs text-ink-faint">Loading print runs…</p>
              ) : props.runs.length === 0 ? (
                <p className="py-10 text-center font-mono text-xs text-ink-faint">No print runs found.</p>
              ) : (
                props.runs.map((run) => {
                  const selected = selectedRun?.id === run.id;
                  return (
                    <div
                      key={run.id}
                      className={`flex items-start gap-2.5 px-3 py-2.5 transition ${
                        selected ? "bg-brass-soft/60" : "hover:bg-surface"
                      }`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${run.filename}`}
                        checked={Boolean(props.selectedIds[run.id])}
                        onChange={(e) =>
                          props.setSelectedIds((cur) => ({ ...cur, [run.id]: e.target.checked }))
                        }
                        className="mt-1 size-3.5 shrink-0 rounded border-line-strong accent-brass"
                      />
                      <button
                        type="button"
                        onClick={() => props.setSelectedRunId(run.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="min-w-0 truncate text-xs font-semibold text-ink">
                            {run.filename}
                          </span>
                          <Badge tone={printRunTone(run.status)}>{run.status}</Badge>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-ink-soft">
                          {run.actual_grams}g · {formatDuration(run.duration_sec)} ·{" "}
                          {run.order_code ? run.order_code : "Unlinked"}
                        </p>
                      </button>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-mono text-xs font-bold tabular-nums text-ink">
                          {formatMMK(run.total_cost)}
                        </span>
                        <button
                          type="button"
                          disabled={props.busyId === run.id}
                          onClick={() => props.onTogglePnl(run, !run.exclude_from_pnl)}
                          className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.06em] disabled:opacity-45 ${
                            run.exclude_from_pnl
                              ? "border border-amber-500/35 bg-amber-500/10 text-amber-200"
                              : "border border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                          }`}
                        >
                          {run.exclude_from_pnl ? "Excluded" : "In P&L"}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Detail Inspector */}
          <aside className="rounded-lg border border-line-strong bg-night p-4">
            {!selectedRun ? (
              <p className="py-10 text-center font-mono text-xs text-ink-faint">
                Select a print run to inspect telemetry.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
                    Selected Run
                  </p>
                  <h3 className="mt-1 break-words font-display text-sm font-bold text-ink">
                    {selectedRun.filename}
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone={printRunTone(selectedRun.status)}>{selectedRun.status}</Badge>
                    <Badge tone={selectedRun.exclude_from_pnl ? "amber" : "emerald"}>
                      {selectedRun.exclude_from_pnl ? "Excluded P&L" : "Included P&L"}
                    </Badge>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 border-y border-line py-3 font-mono text-[11px]">
                  <div>
                    <dt className="text-[9px] uppercase text-ink-faint">Archive / Run</dt>
                    <dd className="text-ink">{selectedRun.bambuddy_archive_id} / {selectedRun.bambuddy_run_id}</dd>
                  </div>
                  <div>
                    <dt className="text-[9px] uppercase text-ink-faint">Source</dt>
                    <dd className="text-ink">{selectedRun.synced_via}</dd>
                  </div>
                  <div>
                    <dt className="text-[9px] uppercase text-ink-faint">Duration</dt>
                    <dd className="text-ink">{formatDuration(selectedRun.duration_sec)}</dd>
                  </div>
                  <div>
                    <dt className="text-[9px] uppercase text-ink-faint">Filament</dt>
                    <dd className="text-ink">{selectedRun.actual_grams} g</dd>
                  </div>
                  <div>
                    <dt className="text-[9px] uppercase text-ink-faint">Mat. Cost</dt>
                    <dd className="text-ink">{formatMMK(selectedRun.filament_cost)}</dd>
                  </div>
                  <div>
                    <dt className="text-[9px] uppercase text-ink-faint">Power / Wear</dt>
                    <dd className="text-ink">{formatMMK(selectedRun.power_wear_cost)}</dd>
                  </div>
                  <div className="col-span-2 flex items-center justify-between border-t border-line pt-2">
                    <dt className="text-[10px] font-bold uppercase text-ink-soft">Total Cost</dt>
                    <dd className="text-sm font-bold text-brass-strong">{formatMMK(selectedRun.total_cost)}</dd>
                  </div>
                </dl>

                <div className="rounded-md border border-line bg-surface p-3">
                  <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Order Profit
                  </p>
                  {selectedRun.order_id ? (
                    <p
                      className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                        (selectedRun.estimated_profit ?? 0) >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {selectedRun.estimated_profit === null ? "—" : formatMMK(selectedRun.estimated_profit)}
                    </p>
                  ) : (
                    <p className="mt-1 font-mono text-xs text-ink-soft">No linked order</p>
                  )}
                </div>

                {!selectedRun.order_id ? (
                  <div className="space-y-2">
                    <select
                      aria-label={`Link order for ${selectedRun.filename}`}
                      value={props.linkTarget}
                      onChange={(e) => props.setLinkTarget(e.target.value)}
                      className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="">Link to POS order…</option>
                      {props.orders.map((order) => (
                        <option key={order.id} value={order.id}>
                          {order.orderCode} · {order.customer}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={props.busyId === selectedRun.id || !props.linkTarget}
                      onClick={() => props.onLinkOrder(selectedRun)}
                      className="h-9 w-full rounded-lg bg-brass font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-night hover:bg-brass-bright disabled:opacity-40"
                    >
                      {props.busyId === selectedRun.id ? "Linking…" : "Link Order"}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
