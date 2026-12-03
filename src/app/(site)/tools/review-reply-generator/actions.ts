"use server";

import { openRouterChat } from "@/lib/integrations/openrouter";
import { allow, clientKey } from "@/lib/tools/rate-limit";
import { replyProblems, replySystemPrompt, sentimentOf } from "@/lib/tools/review-reply";

export type ReplyResult = { ok: true; reply: string } | { ok: false; error: string };

const TONES = { warm: "warm and friendly", professional: "professional and polite", brief: "short and to the point" } as const;

/**
 * One small model call per request: a few hundred input tokens and about 150 output tokens (well under a tenth of a cent
 * on gpt-4o-mini). Nothing is stored. Per-visitor and global daily caps keep the cost bounded.
 */
export async function generateReplyAction(input: { review: string; businessName?: string; tone?: string }): Promise<ReplyResult> {
  const review = (input.review ?? "").trim().slice(0, 1200);
  if (review.length < 10) return { ok: false, error: "Paste the review text first." };
  if (!allow("review-reply", await clientKey(), { perHour: 6, perDay: 500 })) {
    return { ok: false, error: "Too many replies generated right now. Please try again in a little while." };
  }
  const business = (input.businessName ?? "").trim().slice(0, 80);
  const tone = TONES[(input.tone as keyof typeof TONES) ?? "professional"] ?? TONES.professional;
  const system = replySystemPrompt(sentimentOf(review), tone);
  const ask = (extra: string) =>
    openRouterChat({
      model: "openai/gpt-4o-mini",
      maxTokens: 180,
      temperature: 0.7,
      messages: [
        { role: "system", content: `${system}${extra}` },
        { role: "user", content: `${business ? `Business: ${business}\n` : ""}Review:\n${review}` },
      ],
    });
  let text = await ask("");
  if (text) {
    const first = replyProblems(text, review);
    // one rewrite when a draft breaks a rule; a draft that still makes up a promise is never shown
    if (first.stock.length || first.promises.length || first.tooLong) {
      text = await ask(` Your previous draft broke the rules by using: ${[...first.stock, ...first.promises, ...(first.tooLong ? ["too many words"] : [])].join("; ")}. Write it again without that.`);
      if (text && replyProblems(text, review).promises.length) text = null;
    }
  }
  if (!text) return { ok: false, error: "We could not write a reply right now. Please try again." };
  return { ok: true, reply: text.trim() };
}
