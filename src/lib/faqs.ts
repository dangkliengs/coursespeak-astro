import { stripTrailingPunctuation } from "./dealStats";

export interface FAQ {
  q: string;
  a: string;
}

/**
 * Minimal structural shape of a deal needed to build FAQs.
 * Accepts both the page-local `Deal` interface and `types/deal.d.ts`.
 */
export interface FAQSource {
  title?: string;
  provider?: string;
  price?: number;
  originalPrice?: number;
  expiresAt?: string;
  updatedAt?: string;
  duration?: string;
  language?: string;
  learn?: string[];
  requirements?: string[];
  rating?: number;
  students?: number;
  category?: string;
  subcategory?: string;
  faqs?: { q: string; a: string }[];
}

const fmtDate = (iso?: string): string =>
  iso
    ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : "the date shown on this page";

// Same word-boundary heuristic used by the deal page: a loose /no|.../ pattern also
// matches "no" inside words such as "knowledge", which flips the meaning.
const BEGINNER_HINT = /\b(no|none|without|beginner|basic|familiar|any)\b/i;

/**
 * Returns hand-written FAQs when present, otherwise generates accurate,
 * data-driven FAQs from the deal. Shared by the visible FAQ section and the
 * FAQPage structured data so both always stay in sync.
 *
 * Generated questions are written as natural, keyword-bearing search queries
 * ("How much does <title> cost…") so they can serve as long-tail landing text.
 */
export function buildFAQs(deal: FAQSource): FAQ[] {
  if (deal.faqs && deal.faqs.length > 0) {
    return deal.faqs;
  }

  const generated: FAQ[] = [];
  const provider = deal.provider || "Udemy";
  const title = deal.title || "this course";
  const keyword = (deal.subcategory || deal.category || "").trim();

  if (deal.price !== undefined) {
    const price = deal.price ?? 9.99;
    const original = deal.originalPrice ?? 119.99;
    const discount = original > price ? Math.round(100 - (price / original) * 100) : 0;
    generated.push({
      q: `How much does ${title} cost with this coupon?`,
      a:
        price === 0
          ? `It's usually $${original.toFixed(2)} on ${provider}, but this coupon brings it down to $0.00. ${provider} can put the old price back whenever it likes, so check the total at checkout.`
          : `It's $${price.toFixed(2)} with the coupon on this page, down from $${original.toFixed(2)} on ${provider}${discount > 0 ? `. That saves you $${(original - price).toFixed(2)} (${discount}%)` : ""}. Prices on ${provider} change, so check the total at checkout before you pay.`
    });
  }

  const expired = deal.expiresAt ? new Date(deal.expiresAt).getTime() < Date.now() : false;
  generated.push({
    q: `Is the coupon for ${title} still valid?`,
    a: expired
      ? `We last checked it on ${fmtDate(deal.updatedAt)}, and our notes had it ending ${fmtDate(deal.expiresAt)}, which has now passed. The seller may have extended it, so give the link a try and check the price at checkout.`
      : `We last checked it on ${fmtDate(deal.updatedAt)}${deal.expiresAt ? `, and we have it listed through ${fmtDate(deal.expiresAt)}` : ""}. That doesn't lock it in, though. ${provider} instructors can pull a code early, so if the discount still shows when you click through, you're good to go.`
  });

  if (deal.duration) {
    const hours = parseHours(deal.duration);
    generated.push({
      q: `How long is the ${title} course?`,
      a: `It has about ${deal.duration} of video${deal.language ? `, all in ${deal.language}` : ""}. You get lifetime access, so you can go at your own speed and go back to any lesson later.${deal.price != null && deal.price > 0 && hours > 0 ? ` At the coupon price, that works out to about $${(deal.price / hours).toFixed(2)} per hour of video.` : ""}`
    });
  }

  if (deal.learn && deal.learn.length > 0) {
    const learnSnippets = deal.learn.slice(0, 5).map((item) => `“${stripTrailingPunctuation(item)}”`);
    generated.push({
      q: `What will I learn in ${title}?`,
      a: `The syllabus covers ${learnSnippets.join(", ")}. You can see the full section-by-section outline on the ${provider} course page, which opens when you press Redeem Coupon.`
    });
  }

  if (deal.requirements && deal.requirements.length > 0) {
    const beginnerProof = deal.requirements.find(r => BEGINNER_HINT.test(r));
    const otherReqs = beginnerProof ? deal.requirements.filter(r => r !== beginnerProof) : deal.requirements;
    const quote = (r: string) => `“${stripTrailingPunctuation(r)}”`;
    const startsFresh = beginnerProof ? /\b(no|none|without|nothing)\b/i.test(beginnerProof) : false;
    generated.push({
      q: `Do I need prior experience to take ${title}?`,
      a: beginnerProof
        ? `${startsFresh ? "You can start from scratch." : "You only need the basics."} The instructor's note says: ${quote(beginnerProof)}.${otherReqs.length ? ` There are a couple of other notes too: ${otherReqs.slice(0, 2).map(quote).join(", ")}.` : ""}`
        : `Some background helps here. The instructor's notes say: ${deal.requirements.slice(0, 3).map(quote).join(", ")}. Have a look before you enroll so the ${keyword || provider} lessons don't move too fast.`
    });
  }

  // Mirrors hasCertificate() in couponSections.ts: paid courses (including
  // $0 coupon seats) certify; natively free courses do not.
  const hasCert = (deal.price ?? 0) > 0 || (deal.originalPrice ?? 0) > 0;
  generated.push({
    q: `Will I get a certificate after completing ${title}?`,
    a: hasCert
      ? `Yes. ${provider} gives you a certificate of completion when you finish, and you can add it to LinkedIn or your resume. You also keep access to any updates the instructor makes later.`
      : `No. ${provider} does not offer certificates for courses that are natively free, so this enrollment won't include one. The lessons and lifetime access are the same — if you need a certificate, look for a coupon on a paid course instead.`
  });

  if (deal.rating) {
    generated.push({
      q: `What is the rating of ${title} on ${provider}?`,
      a: `It's rated ${deal.rating.toFixed(1)} out of 5 on ${provider}${deal.students ? `, from ${deal.students.toLocaleString()} student${deal.students === 1 ? "" : "s"}` : ""}. It's a useful sign of whether the course is any good.`
    });
  }

  return generated;
}

/** Parse "5h 30m" / "22.5 hours" style durations into hours for cost-per-hour math. */
function parseHours(duration: string): number {
  const h = duration.match(/(\d+(?:\.\d+)?)\s*h/);
  const m = duration.match(/(\d+)\s*m/);
  let total = 0;
  if (h) total += parseFloat(h[1]);
  if (m) total += parseInt(m[1], 10) / 60;
  return total;
}
