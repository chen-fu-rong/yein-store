import { getAdminClient } from "@/lib/supabase/admin-auth";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

// Lets the POS open the saved quotation/receipt voucher for any order without
// exposing the receipt token in the board payload.
export async function GET(request: Request) {
  const { error } = await getAdminClient(request);
  if (error) {
    return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }

  const orderId = new URL(request.url).searchParams.get("orderId") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return Response.json({ error: "Provide a valid order id." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const supabase = getServiceRoleClient();
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, receipt_token")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) {
    console.error("Unable to load voucher order:", orderError.message);
    return Response.json({ error: "Unable to load the voucher." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  if (!order || typeof order.receipt_token !== "string" || !order.receipt_token) {
    return Response.json({ error: "Voucher not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const destination = new URL(`/receipt/${order.id}`, request.url);
  destination.searchParams.set("token", order.receipt_token);
  return new Response(null, {
    status: 302,
    headers: {
      Location: destination.toString(),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
