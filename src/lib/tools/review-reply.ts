/**
 * Review replies: the instruction given to the model, and a check of what comes back. A reply must answer this review specifically, stay short, and never
 * contain stock phrases, invented promises (refunds, discounts, fixes) or details the review does not mention. A draft that breaks a rule is rewritten once;
 * one that still invents a promise is not shown.
 */
export type Sentiment = "positive" | "mixed" | "negative";

const NEG = /\b(bad|terrible|awful|worst|rude|slow|late|cold|dirty|broken|never again|disappoint\w*|horrible|poor|overpriced|wrong|waited|waiting|refund|unprofessional|ignored|mistake|complaint|not (good|great|worth|happy|recommend))\b/gi;
const POS = /\b(great|excellent|amazing|love\w*|friendly|helpful|delicious|fantastic|best|recommend|clean|quick|professional|perfect|wonderful|nice|good|happy|awesome)\b/gi;

export function sentimentOf(review: string, stars?: number): Sentiment {
  if (stars !== undefined) return stars >= 4 ? "positive" : stars <= 2 ? "negative" : "mixed";
  const neg = (review.match(NEG) ?? []).length;
  const pos = (review.replace(/\bnot (good|great|worth|happy|recommend)\b/gi, " ").match(POS) ?? []).length;
  if (neg && pos) return /\b(but|however|although|though|except)\b/i.test(review) || Math.abs(neg - pos) <= 1 ? "mixed" : neg > pos ? "negative" : "positive";
  return neg ? "negative" : "positive";
}

const GUIDE: Record<Sentiment, string> = {
  positive: "Thank them and mention one specific thing they praised. No sales pitch.",
  mixed: "Thank them for the specific thing they liked, acknowledge the specific problem plainly, and invite them to contact the business directly about it.",
  negative: "Apologize sincerely for the specific problem they describe, without arguing, blaming or explaining it away, and invite them to contact the business directly.",
};

export function replySystemPrompt(sentiment: Sentiment, tone: string): string {
  return [
    "You write the public reply a local business owner posts under a customer review.",
    `Tone: ${tone}. Length: 2 to 4 short sentences, under 70 words.`,
    GUIDE[sentiment],
    "Refer to what this reviewer actually wrote. Sound like a person, not a company.",
    "Never invent facts, names, causes, offers, refunds, discounts, fixes, changes or promises. Never claim something was investigated or corrected.",
    "Avoid stock phrases such as: we strive, we are thrilled, your feedback is invaluable, valued customer, we take this seriously, don't hesitate, we appreciate you taking the time, delighted to hear.",
    "No hashtags or emojis. Sign with the business name only if one is given. Output only the reply.",
  ].join(" ");
}

const STOCK = [/we strive/i, /we(?: a|')re thrilled|we are thrilled/i, /feedback is (invaluable|important to us)/i, /valued (customer|guest|patron)/i, /we take (this|these|all|such)[^.]{0,30}seriously/i, /(don'?t|do not) hesitate/i, /appreciate you taking the time/i, /delighted to hear/i];
const PROMISE = [/\b(refund|reimburse|discount|coupon|voucher|free of charge|on the house|on us)\b/i, /\bwe(?:'ve| have| will|'ll)\s+(?:already\s+)?(fix\w*|retrain\w*|investigat\w*|address\w*|correct\w*|resolv\w*|chang\w*|ensure\w*|make sure|compensat\w*)/i, /\bguarantee\b/i, /\bnever happen again\b/i];

export function replyProblems(reply: string, review: string): { stock: string[]; promises: string[]; tooLong: boolean } {
  const found = (list: RegExp[]) => list.flatMap((r) => { const m = reply.match(r); return m && !r.test(review) ? [m[0]] : []; });
  return { stock: found(STOCK), promises: found(PROMISE), tooLong: reply.trim().split(/\s+/).length > 90 };
}
