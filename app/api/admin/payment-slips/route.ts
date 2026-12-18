import { getAdminClient } from "@/lib/supabase/admin-auth";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400, headers: NO_STORE });
  }
  if (!isRecord(body) || typeof body.path !== "string") {
    return Response.json({ error: "A private payment slip path is required." }, { status: 400, headers: NO_STORE });
  }
  if (!/^payment-slips\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif)$/i.test(body.path)) {
    return Response.json({ error: "Invalid payment slip path." }, { status: 400, headers: NO_STORE });
  }

  const supabase = getServiceRoleClient();
  const { data, error: signedUrlError } = await supabase.storage
    .from("public-assets")
    .createSignedUrl(body.path, 300);
  if (signedUrlError || !data?.signedUrl) {
    if (signedUrlError) console.error("Unable to sign payment slip URL:", signedUrlError.message);
    return Response.json({ error: "Unable to open the payment slip." }, { status: 404, headers: NO_STORE });
  }
  return Response.json({ url: data.signedUrl }, { headers: NO_STORE });
}
