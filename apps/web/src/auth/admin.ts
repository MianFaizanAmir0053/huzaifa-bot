import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchema } from "@/catalog/repository";
import { getAuthEnvironment } from "@/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedAdminEmail } from "./admin-email";
import { canUse, parseRole, STAFF_HOME, type AdminRole, type StaffArea } from "./roles";

export type AdminSession = { userId: string; email: string; role: AdminRole };

type AdminCheck = { ok: true; session: AdminSession } | { ok: false; reason: "signed_out" | "forbidden" };

// The caller's own membership row (RLS shows no one else's), so this also proves the database agrees.
async function loadRole(supabase: SupabaseClient, userId: string): Promise<AdminRole | null> {
  const { data, error } = await supabase.from("admin_users").select("role").eq("user_id", userId).maybeSingle<{ role: unknown }>();
  // An unknown role gets the least: staff.
  if (!error) return data ? (parseRole(data.role) ?? "staff") : null;
  if (!isMissingSchema(error)) return null;
  // Before the roles migration everyone in admin_users is the owner.
  const { data: row, error: rowError } = await supabase.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
  return !rowError && row ? "owner" : null;
}

// Once per request while rendering (the layout and the page both ask).
export const checkAdmin = cache(async (): Promise<AdminCheck> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { ok: false, reason: "signed_out" };

  const role = await loadRole(supabase, claims.sub);
  if (!role) return { ok: false, reason: "forbidden" };
  // The owner's account is also pinned by ADMIN_EMAIL, as it was before there were staff.
  if (role === "owner" && !isAllowedAdminEmail(claims.email, getAuthEnvironment().adminEmail)) return { ok: false, reason: "forbidden" };

  return { ok: true, session: { userId: claims.sub, email: String(claims.email ?? ""), role } };
});

// Anyone on the team, the owner or staff: the admin's frame and their own account.
export async function requireTeamMember(): Promise<AdminSession> {
  const result = await checkAdmin();
  if (!result.ok) redirect(result.reason === "forbidden" ? "/login?error=forbidden" : "/login");
  return result.session;
}

// A page or action for the owner, or, when it names an area staff look after (orders, photos), for staff too.
// Staff who reach the owner's pages are sent to the orders.
export async function requireAdmin(area?: StaffArea): Promise<AdminSession> {
  const session = await requireTeamMember();
  if (!canUse(session.role, area)) redirect(STAFF_HOME);
  return session;
}
