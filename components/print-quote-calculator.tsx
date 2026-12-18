"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Clock3, MessageCircle, Send, Weight } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { supabase } from "@/lib/supabase/client";

type QuoteFilament = {
  id: number;
  name: string;
  pricePerKg: number;
  colorHex: string;
};

const FALLBACK_FILAMENTS: QuoteFilament[] = [
  { id: 1, name: "Standard PLA", pricePerKg: 100000, colorHex: "#71717A" },
  { id: 2, name: "Premium PETG/Silk", pricePerKg: 100000, colorHex: "#A1A1AA" },
];

const formatMMK = (amount: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount);

const inputClassName =
  "h-12 w-full min-w-0 rounded-xl border border-white/15 bg-[#18181b] px-3 text-base tabular-nums text-white outline-none transition placeholder:text-zinc-500 focus:border-white/30";

export function PrintQuoteCalculator() {
  const [filaments, setFilaments] = useState(FALLBACK_FILAMENTS);
  const [filamentId, setFilamentId] = useState(String(FALLBACK_FILAMENTS[0].id));
  const [weight, setWeight] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");

  useEffect(() => {
    let active = true;
    if (!supabase) return () => { active = false; };

    void supabase
      .from("filament_stock_cache")
      .select("spoolman_id, name, price_mmk, cost_per_gram, color_hex")
      .gt("remaining_grams", 0)
      .order("name", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn("Unable to load cached filament prices:", error.message);
          return;
        }
        if (!data?.length) return;

        const uniqueFilaments = new Map<string, QuoteFilament>();
        for (const filament of data) {
          const priceMMK = Number(filament.price_mmk);
          const costPerGram = Number(filament.cost_per_gram);
          if (
            !Number.isFinite(priceMMK) ||
            !Number.isFinite(costPerGram) ||
            priceMMK <= 0 ||
            costPerGram <= 0
          ) continue;

          const name = filament.name.trim();
          const sourceColor = /^#[\da-f]{6}$/i.test(filament.color_hex)
            ? filament.color_hex.toUpperCase()
            : "#CBD5E1";
          const colorHex =
            name.toLowerCase().includes("gold") && sourceColor === "#CBD5E1"
              ? "#D4AF37"
              : sourceColor;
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
        const cachedFilaments = Array.from(uniqueFilaments.values());
        if (!cachedFilaments.length) return;
        setFilaments(cachedFilaments);
        setFilamentId((selectedId) =>
          cachedFilaments.some((filament) => String(filament.id) === selectedId)
            ? selectedId
            : String(cachedFilaments[0].id),
        );
      });

    return () => {
      active = false;
    };
  }, []);

  const estimate = useMemo(() => {
    if (weight.trim() === "") return null;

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
    ) return null;

    const selectedFilament = filaments.find((filament) => filament.id === Number(filamentId));
    if (!selectedFilament) return null;

    const costPerGram = selectedFilament.pricePerKg / 1000;
    const totalTime = printHours + printMinutes / 60;
    const materialCost = weightInGrams * costPerGram;
    const machineCost = totalTime * (45 + 300) + 1000;
    const exactPrice = (materialCost + machineCost) * 1.1 * 2;
    return {
      price: Math.ceil(exactPrice / 500) * 500,
      selectedFilament,
      weightInGrams,
      printHours,
      printMinutes,
    };
  }, [filamentId, filaments, hours, minutes, weight]);

  function createOrderMessage() {
    if (estimate === null) return null;
    return [
      "Yein Studio custom 3D print estimate",
      `- Material: ${estimate.selectedFilament.name}`,
      `- Weight: ${weight}g`,
      `- Print time: ${estimate.printHours}h ${estimate.printMinutes}m`,
      `- Estimated total: ${formatMMK(estimate.price)}`,
    ].join("\n");
  }

  function orderViaTelegram() {
    const message = createOrderMessage();
    if (message === null) return;
    window.open(`https://t.me/applingg?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  function orderViaViber() {
    const message = createOrderMessage();
    if (message === null) return;
    window.open(`viber://chat?number=%2B9595104519&draft=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  const rangeWeight = Math.min(500, Math.max(10, Number(weight) || 10));
  const durationMinutes = Math.min(2880, Math.max(0, (Number(hours) || 0) * 60 + (Number(minutes) || 0)));
  const displayDuration = estimate
    ? `${estimate.printHours}h ${estimate.printMinutes}m`
    : `${Number(hours) || 0}h ${Number(minutes) || 0}m`;

  return (
    <section aria-labelledby="quote-calculator-title" className="min-w-0 overflow-hidden rounded-[2rem] border border-white/10 bg-[#111114]">
      <div className="grid min-w-0 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="relative isolate overflow-hidden bg-[#111114] px-6 py-8 text-white sm:px-8 sm:py-10 lg:px-10 lg:py-12">
          <div aria-hidden="true" className="absolute -right-16 -top-16 -z-10 size-64 rounded-full bg-amber-500/10 blur-3xl" />
          <BrandLogo className="size-12 rounded-2xl border border-white/10" />
          <p className="mt-6 text-xs font-semibold tracking-[0.2em] text-amber-400">MADE TO YOUR IDEA</p>
          <h2 id="quote-calculator-title" className="mt-3 max-w-md scroll-mt-28 text-4xl font-bold leading-tight tracking-[-0.03em] sm:text-5xl">
            Estimate your custom print.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-zinc-400 sm:text-base">
            Enter your model&apos;s estimated material and print time. We&apos;ll review the design and confirm your final quote.
          </p>
          <div className="mt-7 flex flex-wrap gap-2 text-xs font-medium text-zinc-300">
            {["Clear estimate", "Custom colors"].map((feature) => (
              <span key={feature} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2">
                <Check aria-hidden="true" className="size-3.5 text-amber-400" />
                {feature}
              </span>
            ))}
          </div>
        </div>

        <div className="min-w-0 p-5 sm:p-8 lg:p-10">
          <div className="space-y-6">
            <fieldset>
              <legend className="text-sm font-semibold text-zinc-200">Choose a filament</legend>
              <div className="mt-3 grid max-h-52 min-w-0 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filaments.map((filament) => {
                  const selected = filament.id === Number(filamentId);
                  return (
                    <button
                      key={filament.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setFilamentId(String(filament.id))}
                      className={`flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left transition ${
                        selected ? "border-amber-400/40 bg-amber-500/10" : "border-white/10 bg-[#18181b] hover:border-white/20"
                      }`}
                    >
                      <span className="size-8 shrink-0 rounded-full border border-white/15 shadow-inner" style={{ backgroundColor: filament.colorHex }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-white">{filament.name}</span>
                        <span className="mt-0.5 block text-[10px] tabular-nums text-zinc-400">{formatMMK(filament.pricePerKg / 1000)} MMK/g</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="quote-weight" className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
                  <Weight aria-hidden="true" className="size-4 text-amber-400" /> Estimated weight
                </label>
                <span className="text-xs tabular-nums text-zinc-400">{weight || "—"} g</span>
              </div>
              <input
                id="quote-weight-range"
                aria-label="Estimated weight slider"
                className="studio-slider mt-4"
                type="range"
                min="10"
                max="500"
                step="1"
                value={rangeWeight}
                onChange={(event) => setWeight(event.target.value)}
              />
              <div className="mt-3 flex items-center gap-3">
                <input id="quote-weight" type="number" min="0.1" step="0.1" inputMode="decimal" placeholder="e.g. 120" value={weight} onChange={(event) => setWeight(event.target.value)} className={inputClassName} />
                <span className="text-xs text-zinc-500">grams</span>
              </div>
            </div>

            <fieldset>
              <legend className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Clock3 aria-hidden="true" className="size-4 text-amber-400" /> Estimated print duration
              </legend>
              <input
                aria-label="Print duration slider"
                className="studio-slider mt-4"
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
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="min-w-0 text-xs text-zinc-400">Hours
                  <input aria-label="Print time in hours" type="number" min="0" step="1" inputMode="numeric" placeholder="Hours" value={hours} onChange={(event) => setHours(event.target.value)} className={`${inputClassName} mt-1`} />
                </label>
                <label className="min-w-0 text-xs text-zinc-400">Minutes
                  <input aria-label="Print time in minutes" type="number" min="0" max="59" step="1" inputMode="numeric" placeholder="Minutes" value={minutes} onChange={(event) => setMinutes(event.target.value)} className={`${inputClassName} mt-1`} />
                </label>
              </div>
              {minutes !== "" && (Number(minutes) < 0 || Number(minutes) > 59) && (
                <p role="alert" className="mt-2 text-sm text-rose-300">Enter a minute value from 0 to 59.</p>
              )}
            </fieldset>

            <div className="rounded-3xl border border-white/10 bg-[#18181b] p-5 text-white sm:p-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Estimated Total (MMK)</p>
              <p aria-live="polite" className="mt-2 text-4xl font-bold tracking-[-0.03em] tabular-nums sm:text-5xl">
                {estimate === null ? "Add print details" : `${formatMMK(estimate.price)} MMK`}
              </p>
              <div className="mt-4 space-y-2 border-t border-white/10 pt-3 text-xs text-zinc-400">
                <div className="flex justify-between gap-3"><span>Selected Material</span><span className="text-right text-zinc-200">{estimate?.selectedFilament.name ?? "Choose a material"}</span></div>
                <div className="flex justify-between gap-3"><span>Weight</span><span className="tabular-nums text-zinc-200">{estimate ? `${estimate.weightInGrams} g` : `${weight || "—"} g`}</span></div>
                <div className="flex justify-between gap-3"><span>Print Duration</span><span className="tabular-nums text-zinc-200">{displayDuration}</span></div>
                <p className="pt-1 text-[11px] text-zinc-500">Includes setup, calibration &amp; QA</p>
              </div>
              <div className="mt-5 grid gap-2 lg:grid-cols-2">
                <button type="button" onClick={orderViaTelegram} disabled={estimate === null} className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35">
                  <Send aria-hidden="true" className="size-4 shrink-0" /> Order via Telegram
                </button>
                <button type="button" onClick={orderViaViber} disabled={estimate === null} className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-3 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-zinc-600">
                  <MessageCircle aria-hidden="true" className="size-4 shrink-0" /> Order via Viber
                </button>
              </div>
              <p className="mt-3 text-center text-[11px] leading-5 text-zinc-500">Estimate only; the final price is confirmed after design review.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
