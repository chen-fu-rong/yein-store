import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/lib/supabase/admin-auth";

type ProductInput = {
  name: string;
  description: string;
  price: number;
  stock: number;
  image_url: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

function parseProduct(value: unknown): ProductInput | null {
  if (!isRecord(value)) return null;
  const { name, description, price, stock, image_url } = value;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof description !== "string" ||
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price < 0 ||
    typeof stock !== "number" ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    !validImageUrl(image_url)
  ) {
    return null;
  }
  return { name: name.trim(), description: description.trim(), price, stock, image_url };
}

export async function GET(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) {
    return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }

  const { data, error: queryError } = await supabase
    .from("products")
    .select("id, name, description, price, stock, image_url")
    .order("name", { ascending: true });

  if (queryError) {
    console.error("Unable to load products:", queryError.message);
    return Response.json({ error: "Unable to load products." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }

  return Response.json({ products: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const product = parseProduct(body);
  if (!product) {
    return Response.json(
      { error: "Provide a name, description, non-negative price and stock, and an HTTPS Cloudinary image URL." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { data, error: insertError } = await supabase
    .from("products")
    .insert(product)
    .select("id, name, description, price, stock, image_url")
    .single();

  if (insertError) {
    console.error("Unable to create product:", insertError.message);
    return Response.json({ error: "Unable to create the product." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }

  revalidatePath("/", "page");
  revalidatePath("/store", "page");

  return Response.json({ product: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  if (
    !isRecord(body) ||
    typeof body.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)
  ) {
    return Response.json({ error: "Provide a valid product ID." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const updates: Partial<ProductInput> = {};
  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return Response.json({ error: "Product name must not be empty." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    updates.name = body.name.trim();
  }
  if ("description" in body) {
    if (typeof body.description !== "string") {
      return Response.json({ error: "Product description must be text." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    updates.description = body.description.trim();
  }
  if ("price" in body) {
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) {
      return Response.json({ error: "Product price must be a non-negative number." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    updates.price = body.price;
  }
  if ("stock" in body) {
    if (typeof body.stock !== "number" || !Number.isInteger(body.stock) || body.stock < 0) {
      return Response.json({ error: "Product stock must be a non-negative whole number." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    updates.stock = body.stock;
  }
  if ("image_url" in body) {
    if (!validImageUrl(body.image_url)) {
      return Response.json({ error: "Product image must be an HTTPS URL hosted on res.cloudinary.com." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    updates.image_url = body.image_url;
  }
  if (Object.keys(updates).length === 0) {
    return Response.json({ error: "Provide at least one product field to update." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const { data, error: updateError } = await supabase
    .from("products")
    .update(updates)
    .eq("id", body.id)
    .select("id, name, description, price, stock, image_url")
    .maybeSingle();

  if (updateError) {
    console.error("Unable to update product:", updateError.message);
    return Response.json({ error: "Unable to update the product." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  if (!data) return Response.json({ error: "Product not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });

  revalidatePath("/", "page");
  revalidatePath("/store", "page");

  return Response.json({ product: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  if (
    !isRecord(body) ||
    typeof body.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)
  ) {
    return Response.json({ error: "Provide a valid product ID." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const { data, error: deleteError } = await supabase
    .from("products")
    .delete()
    .eq("id", body.id)
    .select("id")
    .maybeSingle();

  if (deleteError) {
    console.error("Unable to delete product:", deleteError.message);
    return Response.json({ error: "Unable to delete the product." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  if (!data) return Response.json({ error: "Product not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });

  revalidatePath("/", "page");
  revalidatePath("/store", "page");

  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
