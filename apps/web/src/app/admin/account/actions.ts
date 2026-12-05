"use server";

import { requireTeamMember } from "@/auth/admin";
import { newPasswordProblem } from "@/auth/roles";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Anyone on the team changes their own password. Supabase then signs their other phones and computers out.
export async function changePassword(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireTeamMember();
  if (!session.email) return { error: "This account has no email address, so its password can't be changed here." };
  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!current) return { error: "Enter your current password." };
  const problem = newPasswordProblem(password, confirm, session.email);
  if (problem) return { error: problem };
  if (password === current) return { error: "That's your current password. Choose a new one." };

  const supabase = await createSupabaseServerClient();
  // Proves it's them and not someone at a phone left signed in. Signing in again also starts a fresh session,
  // which Supabase's "secure password change" setting asks for.
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: session.email, password: current });
  if (signInError) {
    if (signInError.code === "invalid_credentials") return { error: "Your current password isn't right." };
    if (signInError.status === 429) return { error: "Too many tries. Wait a few minutes, then try again." };
    console.error("Checking the current password failed", { code: signInError.code, message: signInError.message });
    return { error: "Could not check your current password. Try again." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "That's your current password. Choose a new one." };
    // Supabase's own password rules (set under Authentication in Supabase) say what's missing.
    if (error.code === "weak_password") return { error: `That password isn't allowed: ${error.message}` };
    if (error.code === "reauthentication_needed") return { error: "Sign out and in again, then change your password." };
    console.error("Changing a password failed", { code: error.code, message: error.message });
    return { error: "Could not change your password. Try again." };
  }
  return { message: "Password changed. You're still signed in here; other phones and computers are signed out." };
}
