"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/auth/admin";
import { ROLES_MIGRATION, temporaryPassword } from "@/auth/roles";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { findAccountByEmail, listTeam } from "@/team/admin";

// A temporary password comes back once, to show the owner; it isn't stored anywhere else.
export type TeamActionState = ActionState & { password?: string; email?: string };

const Email = z.email().max(320);

// The owner gives someone a staff account: they sign in with their email and the temporary password shown, and can
// change it under Account.
export async function addStaff(_previous: TeamActionState, formData: FormData): Promise<TeamActionState> {
  await requireAdmin();
  const parsed = Email.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { error: "Enter their email address, like name@gmail.com." };
  const email = parsed.data;

  const service = createSupabaseServiceClient();
  const team = await listTeam(service);
  if (!team.ready) return { error: `Staff accounts need the database migration ${ROLES_MIGRATION}. Apply it in Supabase first.` };
  if (team.members.some((member) => member.email.toLowerCase() === email)) return { error: `${email} is already on the team.` };

  const password = temporaryPassword();
  let userId: string;
  let created = false;
  const result = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (result.data.user) {
    userId = result.data.user.id;
    created = true;
  } else if (result.error?.code === "weak_password") {
    return { error: "Your Supabase password rules turned the temporary password down. Check Authentication → Policies in Supabase." };
  } else if (result.error?.code === "email_exists" || /already/i.test(result.error?.message ?? "")) {
    // The account is left from before (someone removed earlier): give it the new password.
    const existing = await findAccountByEmail(service, email);
    if (!existing) return { error: "Could not create the account. Try again." };
    const { error } = await service.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
    if (error) {
      console.error("Reusing an account for staff failed", { code: error.code, message: error.message });
      return { error: "Could not create the account. Try again." };
    }
    userId = existing.id;
  } else {
    console.error("Creating a staff account failed", { code: result.error?.code, message: result.error?.message });
    return { error: "Could not create the account. Try again." };
  }

  const { error } = await service.from("admin_users").insert({ user_id: userId, role: "staff" });
  if (error) {
    console.error("Adding a staff member failed", { code: error.code, message: error.message });
    if (created) await service.auth.admin.deleteUser(userId);
    return { error: "Could not add them to the team. Try again." };
  }
  revalidatePath("/admin/team");
  return { message: `${email} can sign in now.`, password, email };
}

// Staff members only: the owner's own account is changed under Account.
async function staffMember(userId: string) {
  const service = createSupabaseServiceClient();
  const team = await listTeam(service);
  const member = team.ready ? team.members.find((candidate) => candidate.userId === userId) : undefined;
  return { service, member: member?.role === "staff" ? member : null };
}

// For staff who forgot their password. Supabase also signs them out everywhere, though a sign-in they already have
// keeps working until it runs out (within the hour). Removing them locks them out at once.
export async function resetStaffPassword(userId: string): Promise<TeamActionState> {
  await requireAdmin();
  const { service, member } = await staffMember(userId);
  if (!member) return { error: "Only a staff member's password can be reset here." };
  const password = temporaryPassword();
  const { error } = await service.auth.admin.updateUserById(userId, { password });
  if (error) {
    console.error("Resetting a staff password failed", { code: error.code, message: error.message });
    return { error: "Could not reset the password. Try again." };
  }
  return { message: `New password for ${member.email}.`, password, email: member.email };
}

// Takes them off the team at once: the database stops letting them in, and their account is deleted. Orders they
// handled keep their name in the history.
export async function removeStaff(userId: string): Promise<ActionState> {
  const owner = await requireAdmin();
  if (userId === owner.userId) return { error: "You can't remove yourself." };
  const { service, member } = await staffMember(userId);
  if (!member) return { error: "Only staff can be removed." };
  const { error } = await service.from("admin_users").delete().eq("user_id", userId).eq("role", "staff");
  if (error) {
    console.error("Removing a staff member failed", { code: error.code, message: error.message });
    return { error: "Could not remove them. Try again." };
  }
  const { error: accountError } = await service.auth.admin.deleteUser(userId);
  // They're off the team already (nothing lets them in), so this is only logged.
  if (accountError) console.error("Deleting a removed staff member's account failed", { code: accountError.code, message: accountError.message });
  revalidatePath("/admin/team");
  return { message: `${member.email} was removed and can no longer sign in.` };
}
