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
  { id: 1, name: "Standard PLA", pricePerKg: 100000, colorHex: "#C86D3B" },
  { id: 2, name: "Premium PETG/Silk", pricePerKg: 100000, colorHex: "#7A8B78" },
];

const formatMMK = (amount: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount);

const inputClassName =
  "h-12 w-full min-w-0 rounded-xl border border-black/10 bg-white/70 px-3 text-base text-[#24211d] outline-none transition placeholder:text-[#aaa397] focus:border-[#c86d3b] focus:ring-4 focus:ring-[#c86d3b]/10";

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
      .select("spoolman_id, name, price_mmk, initial_weight_grams, color_hex")
      .gt("remaining_grams", 0)
      .order("name", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn("Unable to load cached filament prices:", error.message);
          return;
        }
        if (!data?.length) return;

        const cachedFilaments = data
          .map((filament) => ({
            id: filament.spoolman_id,
            name: filament.name,
            pricePerKg:
              Number(filament.price_mmk) / Number(filament.initial_weight_grams) * 1000,
            colorHex: /^#[\da-f]{6}$/i.test(filament.color_hex) ? filament.color_hex : "#CBD5E1",
          }))
          .filter((filament) =>
            Number.isFinite(filament.pricePerKg) && filament.pricePerKg >= 0,
          );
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
    if (weight.trim() === "" || hours.trim() === "" || minutes.trim() === "") return null;

    const weightInGrams = Number(weight);
    const printHours = Number(hours);
    const printMinutes = Number(minutes);
    if (
      !Number.isFinite(weightInGrams) ||
      !Number.isFinite(printHours) ||
      !Number.isFinite(printMinutes) ||
      weightInGrams <= 0 ||
      printHours < 0 ||
      printMinutes < 0 ||
      printMinutes > 59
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
      materialCost,
      machineCost,
      selectedFilament,
    };
  }, [filamentId, filaments, hours, minutes, weight]);

  function createOrderMessage() {
    if (estimate === null) return null;
    return [
      "မင်္ဂလာပါ။ 3D Print အပ်ချင်လို့ပါ။",
      `- အမျိုးအစား: ${estimate.selectedFilament.name}`,
      `- အလေးချိန်: ${weight}g`,
      `- ကြာချိန်: ${hours}h ${minutes}m`,
      `- ခန့်မှန်းကုန်ကျငွေ: ${formatMMK(estimate.price)} ကျပ်`,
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

  return (
    <section aria-labelledby="quote-calculator-title" className="glass-card min-w-0 overflow-hidden rounded-[2rem]">
      <div className="grid min-w-0 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="relative isolate overflow-hidden bg-[#24211d] px-6 py-8 text-white sm:px-8 sm:py-10 lg:px-10 lg:py-12">
          <div aria-hidden="true" className="absolute -right-16 -top-16 -z-10 size-64 rounded-full bg-[#c86d3b]/25 blur-3xl" />
          <BrandLogo className="size-12 rounded-2xl ring-1 ring-white/15" />
          <p className="mt-6 font-mono text-[10px] font-semibold tracking-[0.2em] text-[#e2a584]">MADE TO YOUR IDEA</p>
          <h2 id="quote-calculator-title" className="mt-3 max-w-md font-display text-4xl leading-tight tracking-tight sm:text-5xl">
            Estimate your custom print.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">
            Enter your model&apos;s estimated material and print time. We&apos;ll review the design and confirm your final quote.
          </p>
          <div className="mt-7 flex flex-wrap gap-2 text-xs font-medium text-white/80">
            {["Clear estimate", "Custom colors"].map((feature) => (
              <span key={feature} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-2">
                <Check aria-hidden="true" className="size-3.5 text-[#b8c5a7]" />
                {feature}
              </span>
            ))}
          </div>
        </div>

        <div className="min-w-0 p-5 sm:p-8 lg:p-10">
          <div className="space-y-6">
            <fieldset>
              <legend className="text-sm font-semibold text-[#514d46]">Choose a filament</legend>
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
                        selected ? "border-[#c86d3b]/50 bg-[#c86d3b]/[0.08] shadow-sm" : "border-black/10 bg-white/55 hover:bg-white"
                      }`}
                    >
                      <span className="size-8 shrink-0 rounded-full border border-black/10 shadow-inner" style={{ backgroundColor: filament.colorHex }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[#24211d]">{filament.name}</span>
                        <span className="mt-0.5 block font-mono text-[10px] text-[#817b71]">{formatMMK(filament.pricePerKg / 1000)} MMK/g</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="quote-weight" className="flex items-center gap-2 text-sm font-semibold text-[#514d46]">
                  <Weight aria-hidden="true" className="size-4 text-[#a25330]" /> Estimated weight
                </label>
                <span className="font-mono text-xs text-[#817b71]">{weight || "—"} g</span>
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
                <span className="font-mono text-xs text-[#817b71]">grams</span>
              </div>
            </div>

            <fieldset>
              <legend className="flex items-center gap-2 text-sm font-semibold text-[#514d46]">
                <Clock3 aria-hidden="true" className="size-4 text-[#a25330]" /> Estimated print duration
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
                <label className="min-w-0 text-xs text-[#817b71]">Hours
                  <input aria-label="Print time in hours" type="number" min="0" step="1" inputMode="numeric" placeholder="Hours" value={hours} onChange={(event) => setHours(event.target.value)} className={`${inputClassName} mt-1`} />
                </label>
                <label className="min-w-0 text-xs text-[#817b71]">Minutes
                  <input aria-label="Print time in minutes" type="number" min="0" max="59" step="1" inputMode="numeric" placeholder="Minutes" value={minutes} onChange={(event) => setMinutes(event.target.value)} className={`${inputClassName} mt-1`} />
                </label>
              </div>
              {minutes !== "" && (Number(minutes) < 0 || Number(minutes) > 59) && (
                <p role="alert" className="mt-2 text-sm text-red-700">Enter a minute value from 0 to 59.</p>
              )}
            </fieldset>

            <div className="glass-dark rounded-3xl p-5 text-white sm:p-6">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">Estimated Final Price (MMK)</p>
              <p aria-live="polite" className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">
                {estimate === null ? "Add print details" : `${formatMMK(estimate.price)} MMK`}
              </p>
              {estimate && (
                <div className="mt-4 space-y-2 border-t border-white/15 pt-3 font-mono text-[11px] text-white/65">
                  <div className="flex justify-between gap-3"><span>Material</span><span>{formatMMK(estimate.materialCost)} MMK</span></div>
                  <div className="flex justify-between gap-3"><span>Machine & setup</span><span>{formatMMK(estimate.machineCost)} MMK</span></div>
                </div>
              )}
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={orderViaTelegram} disabled={estimate === null} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#d7f0e2] px-4 py-2 text-center text-sm font-semibold text-[#163b2b] transition hover:bg-white disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35">
                  <Send aria-hidden="true" className="size-4" /> Send Quote via Telegram
                </button>
                <button type="button" onClick={orderViaViber} disabled={estimate === null} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#e6dcff] px-4 py-2 text-center text-sm font-semibold text-[#39256c] transition hover:bg-white disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35">
                  <MessageCircle aria-hidden="true" className="size-4" /> Send Quote via Viber
                </button>
              </div>
              <p className="mt-3 text-center text-[11px] leading-5 text-white/45">Estimate only; the final price is confirmed after design review.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
