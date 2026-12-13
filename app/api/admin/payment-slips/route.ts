import { getAdminClient } from "@/lib/supabase/admin-auth";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.path !== "string") {
    return Response.json({ error: "A private payment slip path is required." }, { status: 400 });
  }
  if (!/^payment-slips\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif)$/i.test(body.path)) {
    return Response.json({ error: "Invalid payment slip path." }, { status: 400 });
  }

  const supabase = getServiceRoleClient();
  const { data, error: signedUrlError } = await supabase.storage
    .from("public-assets")
    .createSignedUrl(body.path, 300);
  if (signedUrlError || !data?.signedUrl) {
    return Response.json({ error: "Unable to open the payment slip." }, { status: 404 });
  }
  return Response.json({ url: data.signedUrl });
}
