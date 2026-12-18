import { getAdminClient } from "@/lib/supabase/admin-auth";

type BambuddyMaterial = {
  id: number;
  name: string;
  weightGrams: number;
  priceMMK: number;
  colorHex: string;
  remainingGrams: number;
  isLowStock: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function GET(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) {
    return Response.json({ ok: false, error: error.message }, {
      status: error.status,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const { data: cachedMaterials, error: cacheError } = await supabase
    .from("filament_stock_cache")
    .select("spoolman_id, name, initial_weight_grams, remaining_grams, price_mmk, color_hex, is_low_stock")
    .order("name", { ascending: true });

  if (cacheError) {
    return Response.json({ ok: false, error: cacheError.message }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (cachedMaterials.length > 0) {
    const materials: BambuddyMaterial[] = cachedMaterials.map((spool) => ({
      id: spool.spoolman_id,
      name: spool.name,
      weightGrams: Number(spool.initial_weight_grams),
      priceMMK: Number(spool.price_mmk),
      colorHex: spool.color_hex,
      remainingGrams: Number(spool.remaining_grams),
      isLowStock: spool.is_low_stock,
    }));
    return Response.json({ ok: true, materials }, { headers: { "Cache-Control": "no-store" } });
  }

  const baseUrl = process.env.BAMBUDDY_BASE_URL;
  if (!baseUrl) {
    return Response.json({ ok: true, materials: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  let upstreamUrl: URL;
  try {
    upstreamUrl = new URL("/api/v1/spoolman/spools", baseUrl);
  } catch {
    return Response.json({ ok: false, error: "BAMBUDDY_BASE_URL must be a valid URL." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const apiKey = process.env.BAMBUDDY_API_KEY;
  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(upstreamUrl, {
      cache: "no-store",
      headers: apiKey ? { "X-API-Key": apiKey } : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (fetchError) {
    const message = fetchError instanceof Error ? fetchError.message : "Unknown network error.";
    return Response.json({ ok: false, error: `Unable to reach Bambuddy: ${message}` }, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!upstreamResponse.ok) {
    return Response.json({ ok: false, error: `Bambuddy responded with HTTP ${upstreamResponse.status}.` }, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const payload: unknown = await upstreamResponse.json();
    if (!isRecord(payload) || !Array.isArray(payload.spools)) {
      return Response.json({ ok: false, error: "Bambuddy returned an unexpected spool response." }, {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const materials: BambuddyMaterial[] = payload.spools.flatMap((value) => {
      if (!isRecord(value) || !isRecord(value.filament)) return [];
      const filament = value.filament;
      const initialWeight =
        finiteNumber(value.initial_weight) ?? finiteNumber(filament.weight) ?? 0;
      const remainingGrams =
        finiteNumber(value.remaining_weight) ?? finiteNumber(value.remaining_grams) ?? 0;
      const priceMMK = finiteNumber(value.price) ?? finiteNumber(filament.price) ?? 0;
      const id = finiteNumber(value.id);
      const color = filament.color_hex;
      if (
        id === null ||
        typeof filament.name !== "string" ||
        initialWeight <= 0 ||
        priceMMK < 0
      ) {
        return [];
      }

      return [{
        id,
        name: filament.name,
        weightGrams: initialWeight,
        priceMMK,
        colorHex: typeof color === "string" && /^#?[0-9a-f]{6}$/i.test(color)
          ? color.startsWith("#") ? color : `#${color}`
          : "#CBD5E1",
        remainingGrams,
        isLowStock: remainingGrams < initialWeight * 0.2,
      }];
    });
    return Response.json({ ok: true, materials }, { headers: { "Cache-Control": "no-store" } });
  } catch (parseError) {
    const message = parseError instanceof Error ? parseError.message : "Invalid JSON response.";
    return Response.json({ ok: false, error: `Bambuddy returned invalid data: ${message}` }, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
