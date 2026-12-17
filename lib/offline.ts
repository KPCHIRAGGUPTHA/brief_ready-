/**
 * Offline mode: a rules-only review computed entirely in the browser.
 * No fetch, no AI, nothing leaves the device. Everything imported here is pure
 * (rules, verifier helpers, questions); `pipeline.ts` only imports a *type*
 * from `llm.ts`, so the Gemini SDK is never bundled into the client by this.
 */
import { rulesOnlyConversation } from "./pipeline";
import type { Review } from "./schema";

export function offlineReview(text: string, replies: string[] = []): Review {
  return rulesOnlyConversation(text.trim(), replies.map((r) => r.trim()), "offline");
}
