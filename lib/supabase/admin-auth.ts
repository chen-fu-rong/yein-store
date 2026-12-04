import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export async function getAdminClient(request?: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return {
      supabase: null,
      error: { status: 503, message: "Supabase is not configured." },
    } as const;
  }

  let authenticatedClient = supabase;
  const {
    data: { user: cookieUser },
  } = await supabase.auth.getUser();
  let authenticatedUser = cookieUser;

  if (!authenticatedUser) {
    const authorization = request?.headers.get("authorization");
    const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (bearerToken && supabaseUrl && supabaseAnonKey) {
      const bearerClient = createSupabaseClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: `Bearer ${bearerToken}` } },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const {
        data: { user: bearerUser },
        error: bearerError,
      } = await bearerClient.auth.getUser(bearerToken);

      if (!bearerError && bearerUser) {
        authenticatedClient = bearerClient;
        authenticatedUser = bearerUser;
      }
    }
  }

  if (!authenticatedUser) {
    return {
      supabase: null,
      error: { status: 401, message: "Sign in with an administrator account." },
    } as const;
  }

  const { data: profile, error: profileError } = await authenticatedClient
    .from("profiles")
    .select("role")
    .eq("id", authenticatedUser.id)
    .maybeSingle();

  if (profileError) {
    return {
      supabase: null,
      error: { status: 500, message: "Unable to verify administrator access." },
    } as const;
  }

  if (profile?.role !== "admin") {
    return {
      supabase: null,
      error: { status: 403, message: "Administrator access is required." },
    } as const;
  }

  return { supabase: authenticatedClient, error: null } as const;
}
