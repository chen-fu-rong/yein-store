import { buildStudioReport, parseStudioReportOptions } from "@/lib/studio-reports";
import { getAdminClient } from "@/lib/supabase/admin-auth";

export async function GET(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  const url = new URL(request.url);
  let options;
  try {
    options = parseStudioReportOptions(
      url.searchParams.get("period"),
      url.searchParams.get("month"),
    );
  } catch (validationError) {
    return Response.json(
      { error: validationError instanceof Error ? validationError.message : "Invalid report period." },
      { status: 400 },
    );
  }

  try {
    const report = await buildStudioReport(supabase, options);
    return Response.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (reportError) {
    console.error("Unable to build admin studio report:", reportError);
    return Response.json({ error: "Unable to build the studio report." }, { status: 500 });
  }
}
