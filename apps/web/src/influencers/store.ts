import "server-only";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { INFLUENCERS_MIGRATION } from "./links";

// The store's side of influencer links, as the service role. Nothing here may break a page or a checkout, so every
// function logs and carries on when the database says no.

let warnedMissing = false;

function report(what: string, error: { code?: string; message?: string }): void {
  if (isMissingSchema(error)) {
    if (!warnedMissing) console.warn(`Influencer links need the database migration ${INFLUENCERS_MIGRATION}.`);
    warnedMissing = true;
    return;
  }
  console.error(what, { code: error.code, message: error.message });
}

export async function findInfluencer(code: string): Promise<{ id: string; active: boolean } | null> {
  const { data, error } = await createSupabaseServiceClient().from("influencers").select("id, active").eq("code", code).maybeSingle<{ id: string; active: boolean }>();
  if (error) {
    report("Could not look up an influencer code", error);
    return null;
  }
  return data;
}

export async function countInfluencerVisit(influencerId: string, clientHash: string | null): Promise<void> {
  const { error } = await createSupabaseServiceClient().rpc("count_influencer_visit", { p_influencer_id: influencerId, p_client_hash: clientHash });
  if (error) report("Could not count an influencer visit", error);
}

// Credits a website order to the influencer who sent the customer; the database ignores paused influencers and
// orders that are already credited.
export async function creditWebOrder(accessToken: string, influencerId: string): Promise<void> {
  const { error } = await createSupabaseServiceClient().rpc("credit_web_order", { p_access_token: accessToken, p_influencer_id: influencerId });
  if (error) report("Could not credit a website order to an influencer", error);
}
