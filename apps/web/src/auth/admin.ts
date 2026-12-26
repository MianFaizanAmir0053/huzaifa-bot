import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchema } from "@/catalog/repository";
import { getAuthEnvironment } from "@/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedAdminEmail } from "./admin-email";

export type AdminSession = { userId: string; email: string };

type AdminCheck = { ok: true; session: AdminSession } | { ok: false; reason: "signed_out" | "forbidden" };

// Reads the caller's own admin_users row (RLS shows no one else's), so the database has to agree too. Only the owner
// gets in: a staff row left from when there were staff accounts, or a role this code doesn't know, is refused.
async function isOwner(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("admin_users").select("role").eq("user_id", userId).maybeSingle<{ role: unknown }>();
  if (!error) return data?.role === "owner";
  if (!isMissingSchema(error)) return false;
  // Before the roles migration there is no role column, and everyone in admin_users is the owner.
  const { data: row, error: rowError } = await supabase.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
  return !rowError && row !== null;
}

// Once per request while rendering (the layout and the page both ask).
export const checkAdmin = cache(async (): Promise<AdminCheck> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { ok: false, reason: "signed_out" };

  // The owner's account is pinned by ADMIN_EMAIL as well as by the database.
  if (!isAllowedAdminEmail(claims.email, getAuthEnvironment().adminEmail)) return { ok: false, reason: "forbidden" };
  if (!(await isOwner(supabase, claims.sub))) return { ok: false, reason: "forbidden" };

  return { ok: true, session: { userId: claims.sub, email: String(claims.email ?? "") } };
});

// Every admin page, route and action calls this first. The layout's own check isn't enough: it doesn't run again on
// every navigation, and it doesn't guard server actions or route handlers.
export async function requireAdmin(): Promise<AdminSession> {
  const result = await checkAdmin();
  if (!result.ok) redirect(result.reason === "forbidden" ? "/login?error=forbidden" : "/login");
  return result.session;
}
