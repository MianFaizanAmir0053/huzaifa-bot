import "server-only";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { isPhotoKey } from "./link";
import { PHOTO_KEY_HEADER, PhotoError } from "./types";

export const refuse = (error: string, status: number) => Response.json({ error }, { status });

// Answers a call of the workers' page. Every call carries the private link's key.
export async function answer(request: Request, work: (params: URLSearchParams) => Promise<Response>): Promise<Response> {
  try {
    if (!(await isPhotoKey(createSupabaseServiceClient(), request.headers.get(PHOTO_KEY_HEADER)))) return refuse("This link doesn't work any more. Ask the shop owner for the new one.", 401);
    return await work(new URL(request.url).searchParams);
  } catch (error) {
    if (error instanceof PhotoError) return refuse(error.message, 422);
    console.error("Photo page request failed", error instanceof Error ? error.message : error);
    return refuse("Something went wrong. Try again.", 500);
  }
}
