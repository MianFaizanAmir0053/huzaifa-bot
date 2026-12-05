import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { parseRole, type AdminRole } from "@/auth/roles";
import { isMissingSchema } from "@/catalog/repository";

// The people who can sign in to the admin. Read with the service role (after the owner's check): each member can
// only see their own membership row, and emails live in Supabase Auth.

export type TeamMember = { userId: string; email: string; role: AdminRole; addedAt: string; lastSignInAt: string | null };

// Everyone on the team, the owner first, then staff in the order they were added. ready is false until the roles
// migration is applied.
export async function listTeam(service: SupabaseClient): Promise<{ ready: false } | { ready: true; members: TeamMember[] }> {
  const { data, error } = await service
    .from("admin_users")
    .select("user_id, role, created_at")
    .order("created_at")
    .returns<{ user_id: string; role: unknown; created_at: string }[]>();
  if (error) {
    if (isMissingSchema(error)) return { ready: false };
    throw new Error(`Could not load the team: ${error.message}`);
  }
  const members = await Promise.all(
    data.map(async (row): Promise<TeamMember> => {
      const { data: found } = await service.auth.admin.getUserById(row.user_id);
      return {
        userId: row.user_id,
        email: found.user?.email ?? "Account missing",
        role: parseRole(row.role) ?? "staff",
        addedAt: row.created_at,
        lastSignInAt: found.user?.last_sign_in_at ?? null,
      };
    }),
  );
  return { ready: true, members: members.sort((a, b) => (a.role === b.role ? a.addedAt.localeCompare(b.addedAt) : a.role === "owner" ? -1 : 1)) };
}

// A Supabase Auth account by email (only admin accounts sign in to this app, so the list is short).
export async function findAccountByEmail(service: SupabaseClient, email: string): Promise<User | null> {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Could not look up accounts: ${error.message}`);
    const match = data.users.find((user) => user.email?.toLowerCase() === wanted);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}
