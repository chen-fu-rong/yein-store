"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Clock3, MessageCircle, Send, Weight } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import {
  STUDIO_CONTACT,
  calculatePrintPrice,
  formatNumber,
  normalizeSwatchHex,
} from "@/lib/studio-pricing";

type QuoteFilament = {
  id: number;
  name: string;
  pricePerKg: number;
  colorHex: string;
};

const FALLBACK_FILAMENTS: QuoteFilament[] = [
  { id: 1, name: "Standard PLA", pricePerKg: 100000, colorHex: "#71717A" },
  { id: 2, name: "Premium PETG / Silk", pricePerKg: 100000, colorHex: "#A1A1AA" },
];

const inputClassName =
  "h-11 w-full min-w-0 rounded-lg border border-line-strong bg-paper px-3 font-mono text-sm tabular-nums text-ink outline-none transition placeholder:text-ink-faint focus:border-brass focus:ring-1 focus:ring-brass/40";

export function PrintQuoteCalculator() {
  const [filaments, setFilaments] = useState<QuoteFilament[]>([]);
  const [loadingFilaments, setLoadingFilaments] = useState(true);
  const [filamentId, setFilamentId] = useState("");
  const [weight, setWeight] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");

  useEffect(() => {
    let active = true;
    if (!supabase) {
      Promise.resolve().then(() => {
        if (!active) return;
        setFilaments(FALLBACK_FILAMENTS);
        setFilamentId(String(FALLBACK_FILAMENTS[0].id));
        setLoadingFilaments(false);
      });
      return () => { active = false; };
    }

    void supabase
      .from("filament_stock_cache")
      .select("spoolman_id, name, price_mmk, cost_per_gram, color_hex")
      .gt("remaining_grams", 0)
      .order("name", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn("Unable to load cached filament prices:", error.message);
          setFilaments(FALLBACK_FILAMENTS);
          setFilamentId(String(FALLBACK_FILAMENTS[0].id));
          setLoadingFilaments(false);
          return;
        }

        const uniqueFilaments = new Map<string, QuoteFilament>();
        for (const filament of data ?? []) {
          const priceMMK = Number(filament.price_mmk);
          const costPerGram = Number(filament.cost_per_gram);
          if (
            !Number.isFinite(priceMMK) ||
            !Number.isFinite(costPerGram) ||
            priceMMK <= 0 ||
            costPerGram <= 0
          ) {
            continue;
          }

          const name = filament.name.trim();
          const colorHex = normalizeSwatchHex(name, filament.color_hex);
          const key = `${name.toLowerCase()}|${colorHex}|${costPerGram}`;
          if (!uniqueFilaments.has(key)) {
            uniqueFilaments.set(key, {
              id: filament.spoolman_id,
              name,
              pricePerKg: costPerGram * 1000,
              colorHex,
            });
          }
        }

        const loaded = Array.from(uniqueFilaments.values());
        const finalList = loaded.length > 0 ? loaded : FALLBACK_FILAMENTS;
        setFilaments(finalList);
        setFilamentId(String(finalList[0].id));
        setLoadingFilaments(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedFilament = useMemo(
    () => filaments.find((filament) => String(filament.id) === filamentId) ?? filaments[0] ?? null,
    [filamentId, filaments],
  );

  const estimate = useMemo(() => {
    if (!selectedFilament || weight.trim() === "") return null;

    const weightInGrams = Number(weight);
    const printHours = hours.trim() === "" ? 0 : Number(hours);
    const printMinutes = minutes.trim() === "" ? 0 : Number(minutes);
    if (
      !Number.isFinite(weightInGrams) ||
      !Number.isFinite(printHours) ||
      !Number.isFinite(printMinutes) ||
      weightInGrams <= 0 ||
      printHours < 0 ||
      printMinutes < 0 ||
      printMinutes > 59 ||
      (printHours <= 0 && printMinutes <= 0)
    ) {
      return null;
    }

    const result = calculatePrintPrice({
      weightGrams: weightInGrams,
      costPerGram: selectedFilament.pricePerKg / 1000,
      hours: printHours,
      minutes: printMinutes,
    });

    return {
      price: result.finalPrice,
      selectedFilament,
      weightInGrams,
      printHours,
      printMinutes,
    };
  }, [hours, minutes, selectedFilament, weight]);

  function createOrderMessage() {
    if (estimate === null) return null;
    return [
      "Yein Studio custom 3D print estimate",
      `- Material: ${estimate.selectedFilament.name}`,
      `- Weight: ${estimate.weightInGrams}g`,
      `- Print time: ${estimate.printHours}h ${estimate.printMinutes}m`,
      `- Estimated total: ${formatNumber(estimate.price)} MMK`,
    ].join("\n");
  }

  function orderViaTelegram() {
    const message = createOrderMessage();
    if (!message) return;
    window.open(
      `${STUDIO_CONTACT.telegramUrl}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function orderViaViber() {
    const message = createOrderMessage();
    if (!message) return;
    window.open(
      `viber://chat?number=${encodeURIComponent(STUDIO_CONTACT.viberNumber)}&draft=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  const rangeWeight = Math.min(500, Math.max(10, Number(weight) || 10));
  const durationMinutes = Math.min(2880, Math.max(0, (Number(hours) || 0) * 60 + (Number(minutes) || 0)));
  const displayDuration = estimate
    ? `${estimate.printHours}h ${estimate.printMinutes}m`
    : `${Number(hours) || 0}h ${Number(minutes) || 0}m`;

  return (
    <section
      aria-labelledby="quote-calculator-title"
      className="cad-frame min-w-0 overflow-hidden rounded-xl border border-line-strong bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-night px-5 py-3">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
            03 // Quote Estimator
          </p>
          <h2
            id="quote-calculator-title"
            className="mt-0.5 scroll-mt-24 font-display text-xl font-bold tracking-[-0.025em] text-cream sm:text-2xl"
          >
            Estimate your custom print
          </h2>
        </div>
        <div className="hidden items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft sm:flex">
          <span className="inline-flex items-center gap-1">
            <Check size={12} className="text-brass" /> Instant MMK estimate
          </span>
          <span className="inline-flex items-center gap-1">
            <Check size={12} className="text-brass" /> 24–48h turnaround
          </span>
        </div>
      </div>

      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1.25fr)_380px]">
        <div className="min-w-0 space-y-5 p-5 sm:p-6">
          <fieldset>
            <legend className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
              01 · Filament Material
            </legend>
            {loadingFilaments ? (
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-14 animate-pulse rounded-lg border border-line bg-surface-muted" />
                ))}
              </div>
            ) : (
              <div className="mt-2.5 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filaments.map((filament) => {
                  const selected = selectedFilament?.id === filament.id;
                  return (
                    <button
                      key={filament.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setFilamentId(String(filament.id))}
                      className={`flex min-w-0 items-center gap-3 rounded-lg border p-2.5 text-left transition ${
                        selected
                          ? "border-brass bg-brass-soft"
                          : "border-line bg-paper hover:border-line-strong hover:bg-surface-elevated"
                      }`}
                    >
                      <span
                        className="size-7 shrink-0 rounded-md border border-cream/25 shadow-inner"
                        style={{ backgroundColor: filament.colorHex }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-ink">
                          {filament.name}
                        </span>
                        <span className="mt-0.5 block font-mono text-[10px] tabular-nums text-ink-soft">
                          {formatNumber(filament.pricePerKg / 1000)} MMK/g
                        </span>
                      </span>
                      {selected ? (
                        <Check size={14} className="shrink-0 text-brass-strong" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="quote-weight"
                  className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft"
                >
                  <Weight size={13} className="text-brass" aria-hidden="true" />
                  02 · Weight (g)
                </label>
                <span className="font-mono text-xs tabular-nums text-ink">{weight || "—"} g</span>
              </div>
              <input
                id="quote-weight-range"
                aria-label="Estimated weight slider"
                className="studio-slider mt-3"
                type="range"
                min="10"
                max="500"
                step="1"
                value={rangeWeight}
                onChange={(event) => setWeight(event.target.value)}
              />
              <input
                id="quote-weight"
                type="number"
                min="0.1"
                step="0.1"
                inputMode="decimal"
                placeholder="e.g. 120"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
                className={`${inputClassName} mt-3`}
              />
            </div>

            <fieldset>
              <legend className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
                <Clock3 size={13} className="text-brass" aria-hidden="true" />
                03 · Print Duration
              </legend>
              <input
                aria-label="Print duration slider"
                className="studio-slider mt-3"
                type="range"
                min="0"
                max="2880"
                step="15"
                value={durationMinutes}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setHours(String(Math.floor(value / 60)));
                  setMinutes(String(value % 60));
                }}
              />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="min-w-0 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-soft">
                  Hours
                  <input
                    aria-label="Print time in hours"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="0"
                    value={hours}
                    onChange={(event) => setHours(event.target.value)}
                    className={`${inputClassName} mt-1`}
                  />
                </label>
                <label className="min-w-0 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-soft">
                  Minutes
                  <input
                    aria-label="Print time in minutes"
                    type="number"
                    min="0"
                    max="59"
                    step="1"
                    inputMode="numeric"
                    placeholder="0"
                    value={minutes}
                    onChange={(event) => setMinutes(event.target.value)}
                    className={`${inputClassName} mt-1`}
                  />
                </label>
              </div>
              {minutes !== "" && (Number(minutes) < 0 || Number(minutes) > 59) ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-300">
                  Minutes must be 0–59.
                </p>
              ) : null}
            </fieldset>
          </div>
        </div>

        {/* TELEMETRY READOUT PANEL */}
        <aside className="flex flex-col justify-between border-t border-line bg-night p-5 text-cream sm:p-6 lg:border-l lg:border-t-0">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
              Estimated Total
            </p>
            <p
              aria-live="polite"
              className="mt-2 font-mono text-3xl font-bold tracking-[-0.03em] tabular-nums text-cream sm:text-4xl"
            >
              {estimate === null ? "— MMK" : `${formatNumber(estimate.price)} MMK`}
            </p>
            <p className="mt-1 font-mono text-[11px] text-ink-soft">
              {estimate === null
                ? "Enter weight & print time to calculate"
                : "Includes setup, calibration & QA"}
            </p>

            <dl className="mt-5 space-y-2.5 border-t border-line pt-4 font-mono text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-soft">Material</dt>
                <dd className="flex min-w-0 items-center gap-1.5 text-right text-cream">
                  {selectedFilament ? (
                    <span
                      className="size-2.5 shrink-0 rounded-sm border border-cream/30"
                      style={{ backgroundColor: selectedFilament.colorHex }}
                    />
                  ) : null}
                  <span className="truncate">
                    {selectedFilament ? selectedFilament.name : "Loading…"}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-soft">Weight</dt>
                <dd className="tabular-nums text-cream">
                  {estimate ? `${estimate.weightInGrams} g` : `${weight || "—"} g`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-soft">Duration</dt>
                <dd className="tabular-nums text-cream">{displayDuration}</dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 space-y-2">
            <button
              type="button"
              onClick={orderViaTelegram}
              disabled={estimate === null}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brass px-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-night transition hover:bg-brass-bright disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-faint"
            >
              <Send size={14} aria-hidden="true" /> Order via Telegram
            </button>
            <button
              type="button"
              onClick={orderViaViber}
              disabled={estimate === null}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-4 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-cream transition hover:border-cream/30 hover:bg-surface-elevated disabled:cursor-not-allowed disabled:border-line disabled:text-ink-faint"
            >
              <MessageCircle size={14} aria-hidden="true" /> Order via Viber
            </button>
            <p className="pt-1 text-center font-mono text-[10px] text-ink-faint">
              Estimate only · final price confirmed after design review
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
