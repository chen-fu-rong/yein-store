export const STUDIO_PRICING = {
  electricityPerHour: 45,
  machineWearPerHour: 300,
  setupFee: 1000,
  failRate: 1.1,
  profitMargin: 2,
  roundingStep: 500,
} as const;

export const STUDIO_CONTACT = {
  kpayNumber: "095104519",
  kpayAccountName: "Yein Store",
  telegramHandle: "@applingg",
  telegramUrl: "https://t.me/applingg",
  viberNumber: "+9595104519",
  phoneDisplay: "09-5104519",
  domain: "yein.store",
} as const;

export function calculatePrintPrice(params: {
  weightGrams: number;
  purgeGrams?: number;
  costPerGram: number;
  hours: number;
  minutes: number;
  extraCost?: number;
}) {
  const safeWeight = Math.max(0, Number.isFinite(params.weightGrams) ? params.weightGrams : 0);
  const safePurge = Math.max(0, Number.isFinite(params.purgeGrams ?? 0) ? (params.purgeGrams ?? 0) : 0);
  const safeRate = Math.max(0, Number.isFinite(params.costPerGram) ? params.costPerGram : 0);
  const safeHours = Math.max(0, Number.isFinite(params.hours) ? params.hours : 0);
  const safeMinutes = Math.max(0, Number.isFinite(params.minutes) ? params.minutes : 0);
  const safeExtra = Math.max(0, Number.isFinite(params.extraCost ?? 0) ? (params.extraCost ?? 0) : 0);

  const totalHours = safeHours + safeMinutes / 60;
  const materialCost = (safeWeight + safePurge) * safeRate;
  const electricityCost = totalHours * STUDIO_PRICING.electricityPerHour;
  const machineWearCost = totalHours * STUDIO_PRICING.machineWearPerHour;
  const timeCost = electricityCost + machineWearCost;
  const baseCost = materialCost + timeCost + STUDIO_PRICING.setupFee + safeExtra;
  const trueCost = baseCost * STUDIO_PRICING.failRate;
  const unroundedPrice = trueCost * STUDIO_PRICING.profitMargin;
  const finalPrice =
    unroundedPrice > 0
      ? Math.ceil(unroundedPrice / STUDIO_PRICING.roundingStep) * STUDIO_PRICING.roundingStep
      : 0;

  return {
    totalHours,
    materialCost,
    electricityCost,
    machineWearCost,
    timeCost,
    productionCost: (materialCost + timeCost + STUDIO_PRICING.setupFee) * STUDIO_PRICING.failRate,
    baseCost,
    trueCost,
    finalPrice,
  };
}

export function formatMMK(amount: number, maximumFractionDigits = 0) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(amount)} MMK`;
}

export function formatNumber(amount: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(amount);
}

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h <= 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatYangonDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Yangon",
  }).format(date);
}

export function normalizeSwatchHex(name: string, rawHex: string | null | undefined): string {
  const cleaned = (rawHex ?? "").trim();
  const formatted = /^#?[\da-f]{6}$/i.test(cleaned)
    ? cleaned.startsWith("#")
      ? cleaned.toUpperCase()
      : `#${cleaned.toUpperCase()}`
    : "#CBD5E1";

  const lower = name.toLowerCase();
  if (lower.includes("gold") && (formatted === "#CBD5E1" || formatted === "#94A3B8" || formatted === "#A0B0C0")) {
    return "#D4AF37";
  }
  if (lower.includes("silver") && formatted === "#CBD5E1") {
    return "#C0C4CC";
  }
  if (lower.includes("latte") && formatted === "#CBD5E1") {
    return "#C8A986";
  }
  return formatted;
}

export function isCloudinaryUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export function getSpoolDisplayLabel(spool: {
  id: number;
  name: string;
  priceMMK: number;
  weightGrams: number;
  remainingGrams?: number;
}) {
  const rate = spool.weightGrams > 0 ? spool.priceMMK / spool.weightGrams : 0;
  const rem = spool.remainingGrams !== undefined ? `${Math.round(spool.remainingGrams)}g` : null;
  return {
    title: spool.name,
    code: `#${spool.id}`,
    rateLabel: `${formatNumber(rate, rate % 1 === 0 ? 0 : 1)} MMK/g`,
    remainingLabel: rem,
  };
}
