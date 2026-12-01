import { GeminiError } from "../../ai/gemini";

// What went wrong while reading a photo, in words the owner can act on.
export function describeGeminiFailure(error: unknown): string {
  if (error instanceof GeminiError) {
    if (error.kind === "http" && (error.status === 401 || error.status === 403)) return "Gemini rejected every API key. Check GEMINI_API_KEY.";
    if (error.kind === "http" && error.status === 404) return "Gemini model not found. Check GEMINI_MODEL_PRO.";
    if (error.kind === "http" && error.status === 429) return "All Gemini keys are rate-limited right now. Try again in a minute.";
    if (error.kind === "timeout") return "Gemini took too long. Try again.";
    if (error.kind === "blocked") return "Gemini declined to analyse this image.";
  }
  return "Image analysis failed. Try again.";
}
