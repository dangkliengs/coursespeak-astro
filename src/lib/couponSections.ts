import type { Deal } from "@/types/deal";
import { dealSnapshot, discountPctOf, formatMoney, formatStudents, isDealExpired, stripTrailingPunctuation } from "./dealStats";
import { slugifyCategory } from "./utils";

/**
 * SEO copy blocks for the coupon detail page.
 *
 * Everything is derived from the deal's recorded fields (price, originalPrice,
 * rating, students, duration, expiresAt, ...). No invented data.
 *
 * The HowTo steps are shared between the visible "How to Redeem" section in
 * `DealPage.tsx` and the HowTo structured data in `pages/deal/[id].astro`,
 * so the schema always matches what a user can actually read on the page
 * (a Google HowTo eligibility requirement).
 */

export interface HowToStep {
  name: string;
  text: string;
}

export interface KeyTakeaway {
  lead: string;
  text: string;
}

export interface CouponDetailRow {
  label: string;
  value: string;
  href?: string;
}

/**
 * Udemy issues Certificates of Completion for *paid* courses, including seats
 * won through a promotional coupon. Natively free courses get no certificate
 * (support.udemy.com: "Do free courses offer certificates of completion? No").
 * A $0 coupon on a paid course (price 0 but originalPrice > 0) is fine.
 */
export function hasCertificate(deal: Deal): boolean {
  return (deal.price ?? 0) > 0 || (deal.originalPrice ?? 0) > 0;
}

function fmtLong(iso?: string): string {
  if (!iso) return "recently";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "recently";
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

/* --------------------------------- HowTo --------------------------------- */

/**
 * Whether a deal URL carries the coupon in its query string. Some records
 * (and a few with a newer code field than the URL) need the code copied from
 * the page and pasted at checkout instead, so the instructions depend on this.
 */
export function couponLinkCarriesCode(url?: string, coupon?: string): boolean {
  let decoded = url || "";
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep the raw URL if it contains a stray percent sign.
  }
  if (!/[?&]couponCode=/i.test(decoded)) return false;
  const code = (coupon || "").trim();
  return !code || decoded.includes(code);
}

export function howToHeading(deal: Pick<Deal, "provider">): string {
  return `How to Use This ${deal.provider || "Udemy"} Coupon (4 Steps)`;
}

export function buildHowToSteps(deal: Deal): HowToStep[] {
  const provider = deal.provider || "Udemy";
  const price = deal.price ?? 0;
  const original = deal.originalPrice && deal.originalPrice > price ? deal.originalPrice : price;
  const discount = discountPctOf(deal);
  const checkoutPrice = price === 0 ? "Free" : formatMoney(price);
  const priceLabel = price === 0 ? "$0.00" : checkoutPrice;
  const expired = isDealExpired(deal);
  const linkCarriesCode = couponLinkCarriesCode(deal.url, deal.coupon);
  const originalNote = original > price ? `the ${formatMoney(original)} price` : "its usual price";
  const expiredClause = expired
    ? ` One thing to know: our notes say this deal ended on ${fmtLong(deal.expiresAt)}, so ${provider} might show ${originalNote} instead. Go ahead and try the link anyway. Sellers sometimes extend these promotions.`
    : discount > 0
      ? ` If ${provider} shows ${formatMoney(original)} instead, the coupon has stopped working.`
      : "";

  return [
    {
      name: `Hit a "Redeem Coupon" button`,
      text: linkCarriesCode
        ? `There's one near the top of this page, plus another in the sticky bar and below these steps. Any of them works. The ${provider} course page opens in a new tab, and the coupon is already included in the link.`
        : `There's one near the top of this page, plus another in the sticky bar and below these steps. Any of them works. The ${provider} course page opens in a new tab. Keep this tab open too, because you'll need the code from the Copy button.`,
    },
    {
      name: "Check the price before you pay",
      text: linkCarriesCode
        ? `No code to type here. Just look at the price box on the ${provider} page. It should say ${priceLabel}.${expiredClause}`
        : `Come back to this page, hit Copy next to the coupon code, then paste it into the coupon box on ${provider} and apply it. The price should drop to ${priceLabel}.${expiredClause}`,
    },
    {
      name: "Log in or make a free account",
      text: `${provider} asks you to log in before you can enroll. If you're new, signing up takes a minute and doesn't cost anything. Stick with the same browser and tab while you do this; switching can make the coupon reset.`,
    },
    {
      name: "Enroll and start watching",
      text: `Once the total says ${priceLabel}, click "Enroll Now"${price > 0 ? ' or "Buy Now"' : ""}. The course shows up in your account right away, and you keep access to it${hasCertificate(deal) ? ", with a certificate once you finish" : ""}.`,
    },
  ];
}

/* ------------------------------ Pros and cons ------------------------------ */

/** True when a requirements item just says there is no prerequisite. */
export function isNoPrereqItem(r: string): boolean {
  const t = r.trim();
  return /^(none|n\/?a|-|nothing)\.?$/i.test(t)
    || /^no\s+(requirements?|prerequisites?)\b/i.test(t)
    || /^no\b[^.!?]{0,140}\b(required|needed|necessary)\b/i.test(t)
    || /^no\s+es\s+necesario\b/i.test(t)
    || /^no\s+se\s+(necesitan|requieren|necesita|requiere)\b/i.test(t);
}

/**
 * Pros/cons derived only from this deal's own fields: syllabus highlights
 * for pros, real requirement barriers (plus threshold-based rating/duration
 * caveats) for cons. No generic fallback bullets — an empty side stays
 * empty. Shared by the visible section in DealPage.tsx and the
 * positiveNotes/negativeNotes structured data in deal/[id].astro so the
 * schema always matches what a reader can see.
 */
export function buildProsCons(deal: Deal): { pros: string[]; cons: string[] } {
  const cleanLearn = (deal.learn || [])
    .map((s) => stripTrailingPunctuation(s).replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 12 && s.toLowerCase() !== (deal.title || "").trim().toLowerCase());
  const dedupedLearn = [...new Map(cleanLearn.map((s) => [s.toLowerCase(), s])).values()];
  const PRACTICE_RE = /\b(practice (exam|test|quiz)|hands[- ]on|labs?\b|projects?\b|exercises?\b|coding challenges?\b|assignments?\b)/i;
  const pros: string[] = dedupedLearn.slice(0, 2).map((s) => `“${s}”`);
  const practiceItem = dedupedLearn.slice(pros.length).find((s) => PRACTICE_RE.test(s));
  const thirdPro = practiceItem ?? dedupedLearn[pros.length];
  if (thirdPro) pros.push(`“${thirdPro}”`);

  const cons: string[] = (deal.requirements || [])
    .filter((r) => !isNoPrereqItem(r))
    .map((s) => stripTrailingPunctuation(s).replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => `“${s}” — listed under requirements.`);

  const durStr = typeof deal.duration === "string" ? deal.duration : "";
  const durMatch = /(\d+(?:\.\d+)?)\s*h(?:ours?)?(?:\s*(\d+)\s*m(?:in(?:utes?)?)?)?/i.exec(durStr);
  const durHours = durMatch ? parseFloat(durMatch[1]) + (durMatch[2] ? parseFloat(durMatch[2]) / 60 : 0) : 0;

  if (cons.length < 3 && typeof deal.rating === "number" && deal.rating < 4.0) {
    cons.push(`Rated ${deal.rating.toFixed(1)} out of 5${typeof deal.students === "number" ? ` from ${deal.students.toLocaleString()} students` : ""} — read recent reviews before enrolling.`);
  }
  if (cons.length < 3 && durHours > 20) {
    cons.push(`${durStr} of video — plan a study schedule before you redeem.`);
  }

  return { pros, cons };
}

/* ------------------------------ Key takeaways ----------------------------- */

export function buildKeyTakeaways(deal: Deal): KeyTakeaway[] {
  const out: KeyTakeaway[] = [];
  const provider = deal.provider || "Udemy";
  const price = deal.price ?? 0;
  const original = deal.originalPrice && deal.originalPrice > price ? deal.originalPrice : price;
  const discount = discountPctOf(deal);
  const { checkedLong } = dealSnapshot(deal);

  if (price === 0) {
    out.push({
      lead: "Free with this coupon:",
      text: `you pay $0.00 instead of the usual ${formatMoney(original)} while the offer lasts.`,
    });
  } else if (discount > 0) {
    out.push({
      lead: "Price with coupon:",
      text: `${formatMoney(price)} instead of ${formatMoney(original)}. That's ${discount}% off, or ${formatMoney(original - price)} saved.`,
    });
  } else {
    out.push({
      lead: "Price:",
      text: `${formatMoney(price)} when you use the link on this page.`,
    });
  }

  const expired = isDealExpired(deal);
  if (expired) {
    out.push({
      lead: "Past its listed end date:",
      text: `our notes say it ended ${fmtLong(deal.expiresAt)}, and we last checked on ${checkedLong}. Give the link a try anyway. Sellers sometimes extend these deals.`,
    });
  } else if (deal.expiresAt) {
    out.push({
      lead: "Recently checked:",
      text: `we looked at it on ${checkedLong}, and our notes have it ending ${fmtLong(deal.expiresAt)}.`,
    });
  } else {
    out.push({
      lead: "Recently checked:",
      text: `we looked at it on ${checkedLong}. There's no end date on record, so it could come down at any time.`,
    });
  }

  if (typeof deal.rating === "number" || typeof deal.students === "number") {
    const bits: string[] = [];
    if (typeof deal.rating === "number") bits.push(`${deal.rating.toFixed(1)} stars`);
    if (typeof deal.students === "number") bits.push(`${formatStudents(deal.students)} students`);
    out.push({ lead: "Student feedback:", text: `${bits.join(" from ")} on ${provider}.` });
  }

  if (deal.duration) {
    out.push({
      lead: `${deal.duration} of video:`,
      text: `you can go through it at your own speed and come back to any lesson whenever you want.`,
    });
  }

  const level = (deal.level || "").trim();
  const certClause = hasCertificate(deal) ? ", and you get a certificate when you finish" : "";
  if (level) {
    const langClause = deal.language ? ` Lessons are in ${deal.language}.` : " You can study online at your own pace.";
    out.push({ lead: "Level:", text: `${level}.${langClause}${hasCertificate(deal) ? " You get a certificate when you finish." : ""}` });
  } else if (deal.language) {
    out.push({ lead: "Language:", text: `the lessons are in ${deal.language}. Go at your own pace${certClause}.` });
  }

  const instructors = (deal.instructor || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (instructors.length) {
    out.push({
      lead: "Taught by:",
      text: `${instructors.join(", ")}. You get the same lessons and updates as someone paying full price.`,
    });
  }

  // Udemy refunds apply to *purchases*; a $0 coupon seat has nothing to refund.
  // Paid seats are covered within 30 days, subject to Udemy's refund policy
  // (some payment methods are only refundable as Udemy credits).
  if ((deal.price ?? 0) > 0) {
    out.push({
      lead: "Refunds:",
      text: `paid courses on ${provider} can be refunded within 30 days under its policy. A few payment methods come back as store credit only.`,
    });
  } else {
    out.push({
      lead: "No payment at risk:",
      text: `this coupon brings the seat to $0.00, so there's nothing to refund. Only your study time.`,
    });
  }

  return out;
}

/* ------------------------------ Coupon details ---------------------------- */

export function buildCouponDetails(deal: Deal): CouponDetailRow[] {
  const rows: CouponDetailRow[] = [];
  const price = deal.price ?? 0;
  const original = deal.originalPrice && deal.originalPrice > price ? deal.originalPrice : price;
  const discount = discountPctOf(deal);
  const { checkedLong } = dealSnapshot(deal);

  rows.push({ label: "Price with coupon", value: price === 0 ? "Free" : formatMoney(price) });
  if (discount > 0) {
    rows.push({ label: "Usual price", value: formatMoney(original) });
    rows.push({ label: "You save", value: `${discount}% off (${formatMoney(original - price)})` });
  }
  rows.push({ label: "Checked on", value: checkedLong });
  rows.push({
    label: "Deal ends",
    value: deal.expiresAt
      ? `${fmtLong(deal.expiresAt)}${isDealExpired(deal) ? " (already passed)" : ""}`
      : "No end date listed",
  });
  rows.push({ label: "Platform", value: deal.provider || "Udemy" });
  if (deal.category) {
    rows.push({ label: "Category", value: deal.category, href: `/categories/${slugifyCategory(deal.category)}` });
  }
  const level = (deal.level || "").trim();
  if (level) rows.push({ label: "Level", value: level });
  if (deal.duration) rows.push({ label: "Length", value: `${deal.duration} of video` });
  if (deal.language) rows.push({ label: "Language", value: deal.language });
  if (typeof deal.students === "number") rows.push({ label: "Students so far", value: `${formatStudents(deal.students)} enrolled` });
  if (typeof deal.rating === "number") rows.push({ label: "Rating", value: `${deal.rating.toFixed(1)} / 5` });
  rows.push({ label: "Access", value: "Lifetime access, study at your own pace" });
  rows.push({
    label: "Certificate",
    value: hasCertificate(deal) ? "Included when you finish" : "Not given for free courses",
  });
  return rows;
}
