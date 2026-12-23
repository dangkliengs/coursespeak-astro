"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Deal } from "@/types/deal";
import { slugifyCategory, slugifyTopic } from "@/lib/utils";
import { parseInstructors, createInstructorSlug } from "@/lib/instructors";
import { formatDuration, formatMoney, formatStudents, isDealExpired, joinSentenceList, stripTrailingPunctuation } from "@/lib/dealStats";
import { buildFAQs } from "@/lib/faqs";
import { buildCouponDetails, buildKeyTakeaways, buildHowToSteps, hasCertificate } from "@/lib/couponSections";
import { renderMarkdownToHtml } from "@/lib/markdown";

interface Props {
  deal: Deal;
  relatedDeals?: Deal[];
  catStats?: unknown;
  instructorImage?: string;
  instructorImages?: Record<string, string>;
  couponMask?: string;
  /** Kode coupon asli — hanya dipakai tombol Copy, tidak ditampilkan utuh di halaman. */
  couponCode?: string;
  /** Canonical URL halaman ini — dipakai link share X/Facebook agar ikut membawa URL halaman. */
  pageUrl?: string;
}

function timeAgo(iso?: string): string {
  if (!iso) return "recently";
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms) || ms < 0) return "just now";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function fmtDate(iso?: string): string {
  if (!iso) return "recently";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "recently";
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

const STAR = "M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 13.2l7.1-.6z";

function UdemyLogo({ height = 28, loading = "lazy" }: { height?: number; loading?: "lazy" | "eager" }) {
  const width = Math.round((height * 250) / 94);
  return (
    <img src="/providers/udemy-white.svg" alt="Udemy" height={height} width={width} loading={loading} fetchPriority={loading === "eager" ? "high" : undefined} className="clx-provider-img" />
  );
}

function ProviderLogo({ name, height = 28, loading = "lazy" }: { name?: string; height?: number; loading?: "lazy" | "eager" }) {
  if ((name || "").trim().toLowerCase() === "udemy") return <UdemyLogo height={height} loading={loading} />;
  return <span className="clx-provider-fallback">{name}</span>;
}

function MedalIcon() {
  return (
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#f2f4f6" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="9" r="5" />
      <path d="M12 6.5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 8.6l2-.3z" fill="#0a0b0d" stroke="none" />
      <path d="M8.5 13.5L7 21l5-2.5L17 21l-1.5-7.5" strokeLinejoin="round" />
    </svg>
  );
}

function CrownIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="#D4AF37" aria-hidden="true">
      <path d="M3 7l4 4 5-6 5 6 4-4-1.5 11h-15L3 7zm0 13h18v2H3v-2z" />
    </svg>
  );
}

function VerifiedIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M12 1l2.4 2.1 3.1-.5 1.1 3 3 1.1-.5 3.1L23 12l-2.1 2.4.5 3.1-3 1.1-1.1 3-3.1-.5L12 23l-2.4-2.1-3.1.5-1.1-3-3-1.1.5-3.1L1 12l2.1-2.4-.5-3.1 3-1.1 1.1-3 3.1.5z" fill="#D4AF37" />
      <path d="M10.6 15.6l-3.2-3.2 1.4-1.4 1.8 1.8 5-5 1.4 1.4z" fill="#ffffff" />
    </svg>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="clx-stars" role="img" aria-label={`Rated ${value.toFixed(1)} out of 5`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="clx-star" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="#ffffff" opacity="0.55"><path d={STAR} /></svg>
            <span className="clx-star-fill" style={{ width: `${fill * 100}%` }}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="#ffffff"><path d={STAR} /></svg>
            </span>
          </span>
        );
      })}
    </span>
  );
}

function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="clx-checklist">
      {items.map((item, idx) => (
        <li key={idx}>
          <span className="clx-check-icon" aria-hidden="true">✓</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Best for" labels for the comparison table (row 0 is the current deal).
 * Each alternative gets the candidate reason that actually distinguishes it —
 * a unique superlative among the shown alternatives when one applies, otherwise
 * its strongest advantage over this deal with the metric spelled out. Labels
 * are picked first-unused, so the column never repeats the same text three
 * times when every alternative beats this deal on the same metric.
 */
function comparisonBestForLabels(current: Deal, rows: Deal[]): string[] {
  const alternatives = rows.slice(1);
  const priceOf = (d: Deal) => (typeof d.price === "number" ? d.price : 0);

  const uniqueExtremumId = (get: (d: Deal) => number | null, isMax: boolean): string | null => {
    let bestId: string | null = null;
    let bestVal: number | null = null;
    let tied = false;
    for (const d of alternatives) {
      const v = get(d);
      if (v == null || !isFinite(v)) continue;
      if (bestVal == null || (isMax ? v > bestVal : v < bestVal)) {
        bestVal = v;
        bestId = d.id;
        tied = false;
      } else if (v === bestVal) {
        tied = true;
      }
    }
    return tied ? null : bestId;
  };

  const highestRatedId = uniqueExtremumId((d) => (typeof d.rating === "number" ? d.rating : null), true);
  const mostEnrolledId = uniqueExtremumId((d) => (typeof d.students === "number" ? d.students : null), true);
  const cheapestId = uniqueExtremumId(priceOf, false);

  const used = new Set<string>();
  return rows.map((c, i) => {
    if (i === 0) {
      const label = "This deal — verified on this page";
      used.add(label);
      return label;
    }
    const cp = priceOf(c);
    const candidates: string[] = [];
    const push = (s?: string | null) => {
      if (s && !candidates.includes(s)) candidates.push(s);
    };
    if (c.id === highestRatedId && typeof c.rating === "number") push("Highest-rated alternative");
    if (c.id === mostEnrolledId && typeof c.students === "number") push("Most enrolled alternative");
    if (c.id === cheapestId) push("Cheapest alternative with coupon");
    if (typeof c.rating === "number" && typeof current.rating === "number" && c.rating > current.rating) {
      push(`Higher rated (${c.rating.toFixed(1)} / 5)`);
    }
    if (cp < priceOf(current)) push(cp === 0 ? "Free with coupon" : `Cheaper with coupon (${formatMoney(cp)})`);
    if (typeof c.students === "number" && typeof current.students === "number" && c.students > current.students) {
      push(`More enrolled students (${formatStudents(c.students)})`);
    }
    if (typeof c.rating === "number") push(`Rated ${c.rating.toFixed(1)} / 5`);
    if (c.duration) push(`${c.duration} alternative`);
    push(`${c.subcategory || c.category || "Same-topic"} alternative`);
    push("Closest same-topic alternative");

    let label = candidates.find((s) => !used.has(s));
    if (!label) {
      const tiebreak = c.duration
        ? c.duration
        : typeof c.students === "number"
          ? `${formatStudents(c.students)} students`
          : formatMoney(cp);
      label = `${candidates[candidates.length - 1]} · ${tiebreak}`;
      if (used.has(label)) label = `${label} · ${formatMoney(cp)}`;
      if (used.has(label)) label = `${label} (${c.subcategory || c.category || "alternative"})`;
    }
    used.add(label);
    return label;
  });
}

export default function DealPage({ deal, relatedDeals = [], instructorImages = {}, couponMask, couponCode = "", pageUrl }: Props) {
  const instructorsList = useMemo(() => parseInstructors(deal.instructor), [deal.instructor]);

  const bodyContent = deal.content || deal.description || "";
  const isHtml = bodyContent.includes("<") && bodyContent.includes(">");
  const htmlContent = useMemo(() => {
    if (isHtml) {
      return bodyContent
        .replace(/style="[^"]*"/gi, "")
        .replace(/class="[^"]*"/gi, "")
        .replace(/data-[^=]*="[^"]*"/gi, "");
    }
    return renderMarkdownToHtml(bodyContent);
  }, [bodyContent, isHtml]);

  const faqs = useMemo(() => buildFAQs(deal), [deal]);
  const instructorImageFor = (name: string) => instructorImages[createInstructorSlug(name)];
  const hasRating = typeof deal.rating === "number" && isFinite(deal.rating);

  const [expandedFAQ, setExpandedFAQ] = useState<number | null>(null);
  const [qnOpen, setQnOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [currentUrl, setCurrentUrl] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Coupon expired");
  const [reportDetail, setReportDetail] = useState("");
  const trackRef = useRef<HTMLDivElement>(null);
  const pauseRef = useRef(false);
  const [countdown, setCountdown] = useState<{ days: number; hours: number; minutes: number; seconds: number } | null>(null);

  const markdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (markdownRef.current && htmlContent) markdownRef.current.innerHTML = htmlContent;
  }, [htmlContent]);

  // Share targets use the URL the visitor is actually on (see resolvedShareUrl below).
  useEffect(() => {
    setCurrentUrl(window.location.href.split("#")[0]);
  }, []);

  useEffect(() => {
    if (!deal.expiresAt) return;
    const tick = () => {
      const diff = new Date(deal.expiresAt as string).getTime() - Date.now();
      if (diff <= 0) { setCountdown(null); return; }
      setCountdown({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deal.expiresAt]);

  useEffect(() => {
    if (shownRelated.length <= 1) return;
    const id = setInterval(() => {
      const el = trackRef.current;
      if (!el || pauseRef.current) return;
      const card = el.querySelector<HTMLElement>("[data-card]");
      const step = card ? card.offsetWidth + 20 : el.clientWidth;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 10) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollBy({ left: step, behavior: "smooth" });
      }
    }, 3000);
    return () => clearInterval(id);
  }, [relatedDeals.length]);

  useEffect(() => {
    if (!qnOpen && !reportOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setQnOpen(false); setReportOpen(false); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [qnOpen, reportOpen]);

  const price = deal.price ?? 0;
  const originalPrice = deal.originalPrice && deal.originalPrice > price ? deal.originalPrice : price;
  const discountPct = originalPrice > price && price >= 0 ? Math.round(100 - (price / originalPrice) * 100) : 0;
  const savings = Math.max(originalPrice - price, 0);

  const learnPoints = (deal.learn || []).map((s) => s.replace(/\r/g, "").trim()).filter(Boolean);
  const reqPoints = (deal.requirements || []).map((s) => s.replace(/\r/g, "").trim()).filter(Boolean);
  // Source items usually end with "." (sometimes ".;" / ".."): normalize to exactly one
  // terminal period for checklist display so punctuation never doubles.
  const asSentences = (items: string[]) =>
    items.map((s) => stripTrailingPunctuation(s)).filter(Boolean).map((s) => `${s}.`);
  const learnListItems = asSentences(learnPoints);
  const reqListItems = asSentences(reqPoints);
  const levelLabel = (deal.level || "").trim() || "All levels";

  // ── "Is this coupon worth it?" verdict (coursespeak-style, fully dynamic) ──
  const worthCat = (deal.category || "course").trim();
  const durStr = typeof deal.duration === "string" ? deal.duration : "";
  const durMatch = /(\d+(?:\.\d+)?)\s*h(?:ours?)?(?:\s*(\d+)\s*m(?:in(?:utes?)?)?)?/i.exec(durStr);
  const durHours = durMatch ? parseFloat(durMatch[1]) + (durMatch[2] ? parseFloat(durMatch[2]) / 60 : 0) : 0;
  const perHour = durHours > 0 && price > 0 ? price / durHours : 0;
  const learnHighlights = learnPoints.slice(0, 3);
  const reqHighlights = reqPoints.filter((r) => !/^(none|n\/?a|-|nothing)\.?$/i.test(r)).slice(0, 2);
  const beginnerFriendly = /beginner|all levels/i.test(levelLabel) && reqHighlights.length === 0;
  const updatedShort = (() => { try { return new Date(deal.updatedAt || deal.createdAt || Date.now()).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); } catch { return "recently"; } })();
  const urgencyText = countdown
    ? countdown.days > 0
      ? `Our records show it runs out in ${countdown.days} day${countdown.days !== 1 ? "s" : ""}${countdown.hours > 0 ? ` and ${countdown.hours} hour${countdown.hours !== 1 ? "s" : ""}` : ""}.`
      : countdown.hours > 0
        ? `Our records show it runs out in ${countdown.hours} hour${countdown.hours !== 1 ? "s" : ""}${countdown.minutes > 0 ? ` and ${countdown.minutes} minute${countdown.minutes !== 1 ? "s" : ""}` : ""}.`
        : "Our records show it runs out very soon."
    : "";

  // ── Sidebar "More Info" (demand signal from enrollment) ──
  const demand: string = typeof deal.students === "number" && deal.students >= 50000 ? "High" : typeof deal.students === "number" && deal.students >= 5000 ? "Medium" : "Growing";

  // Tampilkan hanya awalan kode; kode lengkap tidak diperlihatkan di halaman.
  const displayCode = couponMask || (couponCode ? `${couponCode.slice(0, 4)}••••` : "AUTO-APPLY");

  // ── SEO sections: coupon overview, key takeaways, how-to redeem ──
  const dealExpired = isDealExpired(deal);
  const couponDetails = useMemo(() => buildCouponDetails(deal), [deal]);
  const keyTakeaways = useMemo(() => buildKeyTakeaways(deal), [deal]);
  const howToSteps = useMemo(() => buildHowToSteps(deal), [deal]);

  const priceText = price === 0 ? "Free" : formatMoney(price);
  const originalText = formatMoney(originalPrice);
  const expiresLong = deal.expiresAt ? fmtDate(deal.expiresAt) : null;
  const topicName = (deal.subcategory || "").trim();
  const audiencePhrase = /^all\s*levels?$/i.test(levelLabel)
    ? "suitable for learners at every level"
    : `suitable for ${levelLabel.toLowerCase()} learners`;
  const instructorHref = instructorsList.length ? `/instructor/${createInstructorSlug(instructorsList[0])}` : null;

  // Inline CTA: keyword-rich anchor ("{title} coupon code") + price/scarcity line.
  // Judul ditampilkan utuh (tanpa elipsis) — teks potong terlihat aneh dan
  // mengurangi nilai SEO dari anchor teks ini.
  const ctaTitle = (deal.title || "").trim();
  const ctaSub = [
    price === 0
      ? `Free with coupon${originalPrice > price ? ` (list ${formatMoney(originalPrice)})` : ""}`
      : `$${price.toFixed(2)} with coupon`,
    ...(price > 0 && discountPct > 0 ? [`${discountPct}% off`] : []),
    `verified ${updatedShort}`,
    ...(dealExpired ? ["recorded end date has passed"] : expiresLong ? [`ends ${expiresLong}`] : []),
  ].join(" · ");

  const tocLinks = [
    { id: "coupon-overview-heading", label: "Coupon Overview" },
    { id: "key-takeaways-heading", label: "Key Takeaways" },
    { id: "worth-it-heading", label: "Is It Worth It?" },
    ...(learnPoints.length ? [{ id: "learn-heading", label: "What You'll Learn" }] : []),
    ...(reqPoints.length ? [{ id: "requirements-heading", label: "Requirements" }] : []),
    { id: "about-heading", label: "About This Course" },
    ...(relatedDeals.length ? [{ id: "comparison-heading", label: "Course Comparison" }] : []),
    { id: "how-to-redeem-heading", label: "How to Redeem" },
    ...(hasRating ? [{ id: "ratings-heading", label: "Rating & Reviews" }] : []),
    { id: "personal-plan-heading", label: "Personal Plan" },
    ...(instructorsList.length ? [{ id: "instructor-heading", label: "Instructor" }] : []),
    ...(faqs.length ? [{ id: "faq-heading", label: "FAQs" }] : []),
    { id: "author-profile-heading", label: "About the author" },
  ];

  // Salin kode ASLI, bukan versi yang ditampilkan. Tampilan sengaja disamarkan
  // supaya kode tidak mudah dikopi competitor dari halaman statis.
  const copyCoupon = () => {
    const text = couponCode || displayCode;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        }).catch(() => {});
      }
    } catch {}
  };

  const copyLink = () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(window.location.href).then(() => {
          setLinkCopied(true);
          setTimeout(() => setLinkCopied(false), 2500);
        }).catch(() => {});
      }
    } catch {}
  };

  const related = relatedDeals.filter((d) => d.id !== deal.id);
  const shownRelated = related.slice(0, 6);
  const compareTopic = deal.subcategory || deal.category || "online courses";
  const compareHubHref = deal.subcategory
    ? `/topics/${slugifyTopic(deal.subcategory)}`
    : `/categories/${slugifyCategory(deal.category || "online-course")}`;
  const updatedLong = fmtDate(deal.updatedAt);
  const reportHref = `/contact?issue=${encodeURIComponent(reportReason)}&coupon=${encodeURIComponent(deal.id)}&detail=${encodeURIComponent(reportDetail)}`;

  const comparisonRows = [deal, ...related.slice(0, 3)];
  const comparisonLabels = comparisonBestForLabels(deal, comparisonRows);
  // Share targets must carry the page URL. Prefer the URL the visitor is actually on:
  // the hardcoded canonical can 404 for deals that exist locally but are not deployed
  // yet (Facebook's scraper then shows an error dialog). Canonical is the SSR/no-JS fallback.
  const shareUrl = pageUrl || `https://coursespeak.com/deal/${deal.id}/`;
  const resolvedShareUrl = currentUrl || shareUrl;
  const shareText = `${deal.title} — ${deal.provider || "Udemy"} coupon`;

  return (
    <div className="clx">
      <div className="clx-wrap">

        {/* Urutan harus identik dengan breadcrumbItems di src/pages/deal/[slug].astro (JSON-LD). */}
        <nav aria-label="Breadcrumb" className="clx-crumb">
          <p>
            <a href="/">Home</a><span> &gt; </span>
            <a href="/deals">Coupons</a>
            {deal.category ? <><span> &gt; </span><a href={`/categories/${slugifyCategory(deal.category)}`}>{deal.category}</a></> : null}
            {deal.subcategory && deal.subcategory !== deal.category
              ? <><span> &gt; </span><a href={`/topics/${slugifyTopic(deal.subcategory)}`}>{deal.subcategory}</a></>
              : null}
            <span> &gt; </span><span aria-current="page">{deal.title}</span>
          </p>
        </nav>

        {/* ── Hero: media | info ── */}
        <div className="clx-hero">
          <div className="clx-media">
            {deal.image && (
              <img src={deal.image} alt={deal.title} title={deal.title} width="640" height="360" loading="eager" fetchPriority="high" decoding="async" className="clx-poster" />
            )}
            <a href={deal.url} target="_blank" rel="noopener noreferrer nofollow" className="clx-enroll clx-enroll-desktop" aria-label={`Redeem coupon for ${deal.title} on ${deal.provider || "Udemy"}`}>
              <span className="clx-enroll-text">REDEEM COUPON</span>
              <span className="clx-enroll-icon" aria-hidden="true">
                <svg viewBox="0 0 512 512" width="16" height="16" fill="currentColor"><path d="M432,320H400a16,16,0,0,0-16,16V448H64V128H208a16,16,0,0,0,16-16V80a16,16,0,0,0,16-16H48A48,48,0,0,0,0,112V464a48,48,0,0,0,48,48H400a48,48,0,0,0,48-48V336A16,16,0,0,0,432,320ZM488,0h-128c-21.37,0-32.05,25.91-17,41l35.73,35.73L135,320.37a24,24,0,0,0,0,34L157.67,377a24,24,0,0,0,34,0L435.28,133.32,471,169c15,15,41,4.5,41-17V24A24,24,0,0,0,488,0Z" /></svg>
              </span>
            </a>
            {countdown && (
              <div className="clx-timer clx-timer-media" role="timer" aria-live="polite" aria-label="Coupon countdown">
                <span className="clx-timer-label">Offers end in</span>
                {[
                  { v: countdown.days, l: "Days" },
                  { v: countdown.hours, l: "Hrs" },
                  { v: countdown.minutes, l: "Min" },
                  { v: countdown.seconds, l: "Sec" },
                ].map(({ v, l }) => (
                  <span key={l} className="clx-tbox">
                    <strong>{String(v).padStart(2, "0")}</strong>
                    <small>{l}</small>
                  </span>
                ))}
              </div>
            )}
            <div className="clx-coderow clx-coderow-media" aria-label="Coupon code">
              <span className="clx-code-label">Code</span>
              <code>{displayCode}</code>
              <button onClick={copyCoupon} type="button" aria-label="Copy full coupon code to clipboard">{copied ? "✓ Copied" : "Copy"}</button>
            </div>
          </div>

          <div className="clx-info">
            <span className="clx-provider"><ProviderLogo name={deal.provider} height={28} loading="eager" /></span>
            <h1 className="clx-h1">{deal.title}</h1>
            {deal.description && (
              <p className="clx-desc">{deal.description}</p>
            )}
            {instructorsList.length > 0 && (
              <h2 className="clx-taught">
                Taught by ⋮<b> {instructorsList.map((name, i) => (
                  <span key={name}>
                    {i > 0 && <>, </>}
                    <a href={`/instructor/${createInstructorSlug(name)}`}>{name}</a>
                  </span>
                ))}</b>{" "}
                <button className="clx-qmark" onClick={() => setQnOpen(true)} aria-label="About CourseSpeak data" title="About this data">
                  <span className="clx-qmark-text">?</span>
                </button>
              </h2>
            )}

            <div className="clx-pills">
              {typeof deal.students === "number" && (
                <span className="clx-pill">Total Enrolments : <b>{deal.students.toLocaleString()}</b></span>
              )}
              {deal.category && (
                <span className="clx-pill clx-pill-link"><a href={`/categories/${slugifyCategory(deal.category)}`} rel="tag">{deal.category}</a></span>
              )}
            </div>

            {typeof deal.rating === "number" && (
              <div className="clx-ratingrow">
                <Stars value={deal.rating} />
                <span className="clx-ratingbadge">
                  <span className="clx-rating-number">{deal.rating.toFixed(1)}</span>
                  <span className="clx-rating-label">rating</span>
                  {typeof deal.students === "number" && (
                    <span className="clx-rating-reviews">({deal.students.toLocaleString()} student{deal.students === 1 ? "" : "s"} enrolled)</span>
                  )}
                  <span className="clx-info-tip" tabIndex={0} aria-label="More information">
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 20a8 8 0 1 0 0-16a8 8 0 0 0 0 16m0 2C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10s-4.477 10-10 10m-1-11v6h2v-6zm0-4h2v2h-2z" /></svg>
                    <span className="clx-tooltip" role="tooltip">Available on <strong>{deal.provider || "Udemy"}</strong></span>
                  </span>
                </span>
              </div>
            )}

            <p className="clx-price">
              {price === 0 ? (
                <><strong>Free</strong> with coupon</>
              ) : (
                <><strong>${price.toFixed(2)}</strong> with coupon{discountPct > 0 ? <> (list ${originalPrice.toFixed(2)} — save ${savings.toFixed(2)}, {discountPct}% off)</> : null}</>
              )}
            </p>
            <p className="clx-checked">
              Coupon Verified: <strong>{updatedLong}</strong> · click Redeem Coupon to apply the discount code
            </p>
          </div>
        </div>

        {/* ── Info card + content ── */}
        <div className="clx-cols">
          <aside className="clx-side" aria-label="Course info">
            <div className="clx-sidecard">
              <h2 className="clx-side-h2">Course Info</h2>
              <div className="clx-iconbox">
                <MedalIcon />
                <div>
                  <span className="clx-iconbox-title">{hasCertificate(deal) ? "Shareable Badge" : "No Certificate"}</span>
                  <p className="clx-iconbox-desc">{hasCertificate(deal) ? "Certificate of completion" : "Udemy only certifies paid seats"}</p>
                </div>
              </div>
              <div className="clx-providerline">
                <span className="clx-pl-item"><CrownIcon /><span>{deal.provider || "Udemy"}</span></span>
                <span className="clx-pl-sep" aria-hidden="true" />
                <span className="clx-pl-item"><VerifiedIcon /><span>{price === 0 ? "Free" : "Premium"}</span></span>
              </div>
              <hr className="clx-side-hr" />
              <ul className="clx-postinfo">
                {deal.duration && (
                  <li><span className="clx-gicon" aria-hidden="true">◷</span><span>{deal.duration}</span></li>
                )}
                <li><span className="clx-gicon" aria-hidden="true">▅</span><span>{levelLabel}</span></li>
                {deal.language && (
                  <li><span className="clx-gicon" aria-hidden="true">▶</span><span>{deal.language}</span></li>
                )}
                <li><span className="clx-gicon" aria-hidden="true">◉</span><span>Self-Paced Online Course · Lifetime Access</span></li>
              </ul>
              <hr className="clx-side-hr" />
              <h2 className="clx-side-h2">More Info</h2>
              <ul className="clx-postinfo">
                <li><span className="clx-gicon" aria-hidden="true">▲</span><span>Course Demand Is <strong>{demand}</strong></span></li>
                <li className="clx-guarantee"><span className="clx-gicon" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10v12" /><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></svg></span><span>{price === 0 ? <><strong>Free Seat</strong> — Nothing to Refund</> : <>Under <strong>30 Days</strong> Refund Policy</>}</span><span className="clx-info-tip" tabIndex={0} aria-label="About the refund policy"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 20a8 8 0 1 0 0-16a8 8 0 0 0 0 16m0 2C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10s-4.477 10-10 10m-1-11v6h2v-6zm0-4h2v2h-2z" /></svg><span className="clx-tooltip" role="tooltip">{price === 0 ? "This coupon brings the price to $0.00, so there is no payment that could be refunded." : "Udemy refunds eligible purchases within 30 days under its refund policy. A few payment methods are refundable as Udemy credits only."}</span></span></li>
              </ul>
              <div className="clx-sidetopics">
                <div className="clx-sidetopics-title">Explore related topics</div>
                <div className="clx-sidepills">
                  {deal.category && (<a className="clx-sidepill" href={`/categories/${slugifyCategory(deal.category)}`}>{deal.category}</a>)}
                  {deal.subcategory && deal.subcategory !== deal.category && (<a className="clx-sidepill" href={`/topics/${slugifyTopic(deal.subcategory)}`}>{deal.subcategory}</a>)}
                </div>
              </div>
              <p>
                <button type="button" onClick={() => setReportOpen(true)} className="clx-report-btn" aria-haspopup="dialog">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></svg>
                  Report
                </button>
              </p>
            </div>
          </aside>

          <div className="clx-main">
            {/* ── Jump links ── */}
            {tocLinks.length > 2 && (
              <nav className="clx-toc" aria-label="On this page">
                <div className="clx-toc-head">
                  <span className="clx-toc-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></svg>
                  </span>
                  <span className="clx-toc-headtext">
                    <span className="clx-toc-title">On this page</span>
                    <span className="clx-toc-sub">· {tocLinks.length} sections</span>
                  </span>
                </div>
                <p className="clx-toc-desc">
                  Jump directly to any section of this {deal.title} coupon guide — verified {deal.provider || "Udemy"} price and validity, key takeaways, what you&apos;ll learn, requirements, how to redeem step by step, ratings, instructor profile and FAQs.
                </p>
                <ol className="clx-toc-list">
                  {tocLinks.map((t, i) => (
                    <li key={t.id}>
                      <a href={`#${t.id}`}>
                        <span className="clx-toc-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                        <span className="clx-toc-linklabel">{t.label}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}

            {/* ── Coupon Overview: keyword-rich summary + details table ── */}
            <section aria-labelledby="coupon-overview-heading">
              <h2 id="coupon-overview-heading" className="clx-sec-title">Coupon Overview</h2>
              <p className="clx-sec-intro">
                The short version of this deal — what the coupon covers, what it costs, and when our team last checked it.
              </p>
              <div className="clx-ov">
                <p>
                  This page tracks a verified <strong>{deal.provider || "Udemy"}</strong> coupon for <strong>{deal.title}</strong>
                  {instructorsList.length > 0 ? (
                    <> — a course from{" "}
                      {instructorHref ? <a href={instructorHref}>{instructorsList.join(", ")}</a> : instructorsList.join(", ")}{", "}{audiencePhrase}.</>
                  ) : (
                    <> — a course{", "}{audiencePhrase}.</>
                  )} Enrolling through this page takes the price from <strong>{originalText}</strong> down to <strong>{priceText}</strong>
                  {discountPct > 0 ? <> — that&apos;s {discountPct}% off, or {formatMoney(savings)} saved</> : null}.
                </p>
                <p>
                  What you get is the same as any full-price seat: lifetime access to the on-demand lessons{deal.duration ? <> ({deal.duration})</> : null}, every future update the instructor publishes, and a certificate of completion once you finish.{" "}
                  {typeof deal.students === "number" ? (
                    <>It has already been taken by <strong>{deal.students.toLocaleString()} learners</strong>{typeof deal.rating === "number" ? <> and holds a <strong>{deal.rating.toFixed(1)}-star</strong> average on {deal.provider || "Udemy"}</> : ""}, and the lessons are delivered in {deal.language || "English"}.</>
                  ) : (
                    <>The course is self-paced and delivered in {deal.language || "English"}, so you can work through it around your own schedule.</>
                  )}
                </p>
                <p>
                  The listing was last verified by hand on <strong>{updatedLong}</strong>
                  {expiresLong ? (
                    <> and is recorded valid through <strong>{expiresLong}</strong> — redeem it before then, or while redemptions last.</>
                  ) : (
                    <> with no fixed end date recorded. {deal.provider || "Udemy"} coupons are still retired without notice, so the checkout price is the final source of truth.</>
                  )}
                </p>
                {dealExpired ? (
                  <p className="clx-ov-alert">
                    <strong>Heads up:</strong> the recorded end date for this coupon ({expiresLong || "recently"}) has already passed, so {deal.provider || "Udemy"} may show the standard {originalText} price at checkout. We keep this page live because the course details, syllabus and redemption steps below stay useful — and a fresh coupon often gets recorded here later.
                  </p>
                ) : null}
                <p>
                  Best suited to {beginnerFriendly ? "beginners and career switchers" : "learners with some footing in the subject"}
                  {reqHighlights.length > 0 ? ` — prerequisites as listed by the instructor: ${joinSentenceList(reqHighlights)}` : " — no prerequisites are listed"}. Browse more coupons while you are here:{" "}
                  {deal.category ? <a href={`/categories/${slugifyCategory(deal.category)}`}>{deal.category} coupons</a> : null}
                  {topicName && topicName !== deal.category ? <> · <a href={`/topics/${slugifyTopic(topicName)}`}>{topicName} courses</a></> : null}
                  {" · "}<a href="/blog">today&apos;s free Udemy coupons</a>.
                </p>
              </div>
              <dl className="clx-tk-grid clx-ov-table">
                {couponDetails.map((row) => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.href ? <a href={row.href}>{row.value}</a> : row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* ── Key Takeaways ── */}
            {keyTakeaways.length > 0 && (
              <section aria-labelledby="key-takeaways-heading">
                <h2 id="key-takeaways-heading" className="clx-sec-title">Key Takeaways</h2>
                <p className="clx-tk-intro">Everything that matters about this coupon in one scan — price, validity, and what you walk away with.</p>
                <div className="clx-takeaways">
                  <ul>
                    {keyTakeaways.map((t, i) => (
                      <li key={i}>
                        <span aria-hidden="true">✓</span>
                        <span><strong>{t.lead}</strong> {t.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {/* ── Is this coupon worth it? Full verdict: meta + analysis + curriculum + prereqs + urgency + pros/cons ── */}
            <section aria-labelledby="worth-it-heading">
              <h2 id="worth-it-heading" className="clx-sec-title">Is the {deal.title} Coupon Worth It?</h2>
              <div className="clx-worth-box">
                <div className="clx-worth-meta">
                  <span>Expert review by <strong>Josh Smith</strong>, Lead Course Reviewer at CourseSpeak</span>
                  <span>Updated {updatedShort}</span>
                </div>
                <div className="clx-worth-body">
                  <p>
                    Our verdict: <strong>worth it</strong> — as long as the <strong>{worthCat} skills</strong> on the syllabus match what you actually want to learn. The <strong>regular price</strong> for <em>{deal.title}</em> on {deal.provider || "Udemy"} is <strong>{formatMoney(originalPrice)}</strong>. With the <u>coupon code on this page</u>, that falls to {price === 0 ? (<><strong>free</strong> — $0.00 out of pocket</>) : (<><strong>{formatMoney(price)}</strong> — a saving of <strong>{formatMoney(savings)}</strong>, or <strong>{discountPct}% off</strong> the standard rate</>)}
                    {price > 0 && durHours > 0 && <> Spread across <strong>{durStr} of on-demand video</strong>, that works out to roughly <strong>{formatMoney(perHour)} per hour</strong> of content — cheaper than a single chapter of most printed textbooks.</>}
                  </p>
                  {learnHighlights.length > 0 && (
                    <p>
                      A cheap price means nothing if the material is thin — here the syllabus is organized around usable outcomes.{" "}
                      {instructorsList.length > 0 ? `${instructorsList.join(" and ")} ${instructorsList.length > 1 ? "walk" : "walks"} you through ` : "The course walks you through "}
                      {learnHighlights.map((item, i, arr) => {
                        const text = item.charAt(0).toLowerCase() + item.slice(1).replace(/\.+$/, "");
                        return i === arr.length - 1 ? `and ${text}` : text;
                      }).join(", ")}
                      {" — skills meant to be used, not just watched."}
                      {typeof deal.students === "number" ? ` It has already been taken by ${deal.students.toLocaleString()} students${typeof deal.rating === "number" ? ` and holds a ${deal.rating.toFixed(1)}-star average on ${deal.provider || "Udemy"}` : ""}, which suggests the content holds up once learners actually apply it.` : ""}
                    </p>
                  )}
                  {(reqHighlights.length > 0 || deal.duration || deal.language) && (
                    <p>
                      {reqHighlights.length > 0 ? (
                        beginnerFriendly ? (
                          <>Getting started is easy: {joinSentenceList(reqHighlights)}. That keeps it realistic even when the subject is new to you.</>
                        ) : (
                          <>Check the prerequisites before you commit: {joinSentenceList(reqHighlights)}. Best suited to learners who already have footing in the subject.</>
                        )
                      ) : (
                        <>No prerequisites are listed, so it stays approachable even when the subject is new to you.</>
                      )}
                      {deal.duration && <> Plan for roughly {typeof deal.duration === "string" ? deal.duration : deal.duration} of on-demand video at your own pace.</>}
                      {deal.language && <> Lessons are delivered in {deal.language}.</>}
                    </p>
                  )}
                  {urgencyText && (
                    <p>
                      One timing note: this coupon will not stay live forever. {urgencyText} {deal.provider || "Udemy"} instructors can change or retire a code at any time, so if the math works for you, redeem it sooner rather than later.
                    </p>
                  )}
                  <div className="clx-worth-grid">
                    <div className="clx-worth-pros">
                      <h3><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>Pros</h3>
                      <ul>
                        <li><span>✓</span>Confirmed{discountPct > 0 ? ` ${discountPct}%` : ""} price cut, checked by hand.</li>
                        {typeof deal.rating === "number" && (<li><span>✓</span>Strong learner feedback ({deal.rating.toFixed(1)} out of 5).</li>)}
                        {typeof deal.students === "number" && (<li><span>✓</span>Taken by {deal.students.toLocaleString()} students so far.</li>)}
                        <li><span>✓</span>Completion certificate plus lifetime access.</li>
                      </ul>
                    </div>
                    <div className="clx-worth-cons">
                      <h3><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>Cons</h3>
                      <ul>
                        {discountPct > 0 && (<li><span>!</span>The coupon can expire without warning — after that, expect something close to the standard {formatMoney(originalPrice)}.</li>)}
                        <li><span>!</span>Lifetime access depends on {deal.provider || "Udemy"} itself; platform policies can always change.</li>
                        {deal.duration && (<li><span>!</span>Set aside extra hours for exercises and quizzes beyond the {typeof deal.duration === "string" ? deal.duration : deal.duration} of video.</li>)}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </section>
            {learnPoints.length > 0 && (
              <>
                <h2 id="learn-heading" className="clx-sec-title">What You&apos;ll Learn</h2>
                <p className="clx-sec-intro">Practical skills and outcomes you&apos;ll gain from {deal.title} — taken from the official {deal.provider || "Udemy"} syllabus.</p>
                <div className="clx-cardlist"><CheckList items={learnListItems} /></div>
              </>
            )}

            {reqPoints.length > 0 && (
              <>
                <h2 id="requirements-heading" className="clx-sec-title">Requirements</h2>
                <p className="clx-sec-intro">What you need before enrolling in {deal.title} — prerequisites as listed by the instructor on {deal.provider || "Udemy"}.</p>
                <div className="clx-cardlist"><CheckList items={reqListItems} /></div>
              </>
            )}

            <h2 id="about-heading" className="clx-sec-title">About This Course</h2>
            <p className="clx-sec-intro">The full official description of {deal.title} — curriculum, teaching approach, and everything included with this {deal.provider || "Udemy"} coupon.</p>
            <div className="clx-prose" ref={markdownRef} />

            {/* ── Course Rating & Reviews (real Udemy data only) ── */}
            {hasRating && (
              <section aria-labelledby="ratings-heading" className="clx-rating-section">
                <h2 id="ratings-heading" className="clx-sec-title">Course Rating &amp; Reviews</h2>
                <p className="clx-sec-intro">Figures below come from the public Udemy listing for this course. They are not a CourseSpeak review score.</p>
                <div className="clx-rating-card">
                  <div className="clx-rating-score">
                    <span className="clx-rating-score-num">{deal.rating?.toFixed(1)}</span>
                    {typeof deal.rating === "number" && <Stars value={deal.rating} />}
                    <span className="clx-rating-score-label">/ 5 · Udemy rating</span>
                  </div>
                  <dl className="clx-rating-stats">
                    {typeof deal.students === "number" && (
                      <div><dt>Students enrolled</dt><dd>{deal.students.toLocaleString()}</dd></div>
                    )}
                    {typeof deal.rating === "number" && (
                      <div><dt>Rating</dt><dd>{deal.rating.toFixed(1)} / 5</dd></div>
                    )}
                    {deal.duration && (
                      <div><dt>Course length</dt><dd>{deal.duration}</dd></div>
                    )}
                    {deal.language && (
                      <div><dt>Language</dt><dd>{deal.language}</dd></div>
                    )}
                  </dl>
                  <p className="clx-rating-note">
                    Student count shows enrollment, not how many learners left a rating — we do not present it as a review count. Ratings and prices can change on Udemy, so confirm the current course page before enrolling.
                  </p>
                </div>
              </section>
            )}

            {/* ── Personal Plan CTA ── */}
            <section id="personal-plan-heading" aria-labelledby="personal-plan-title" style={{ border: "1px solid rgba(212,167,55,0.28)", background: "linear-gradient(135deg, rgba(212,167,55,0.10), var(--card))", borderRadius: "16px", padding: "1.5rem", marginBottom: "2rem" }}>
              <span style={{ display: "inline-block", fontSize: "0.68rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--brand)", marginBottom: "0.4rem" }}>Udemy Personal Plan</span>
              <h2 id="personal-plan-title" style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--text)", margin: "0 0 0.5rem", lineHeight: 1.3 }}>
                Unlimited access, or one course you keep?
              </h2>
              <p style={{ color: "var(--muted)", fontSize: "0.9rem", lineHeight: 1.65, margin: "0 0 1rem", maxWidth: "70ch" }}>
                The Personal Plan is a subscription: access while you pay. A coupon gives you this one course for life. We compare the cost and the catches so you can choose.
              </p>
              <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <a href="/udemy-personal-plan" style={{ padding: "0.7rem 1.4rem", borderRadius: "8px", background: "var(--brand)", color: "#080b12", fontWeight: 800, fontSize: "0.85rem", textDecoration: "none" }}>
                  Compare the Personal Plan →
                </a>
                <a href="/guides/udemy-personal-plan-vs-coupons" style={{ padding: "0.7rem 1.4rem", borderRadius: "8px", border: "1px solid var(--brand)", color: "var(--brand)", fontWeight: 800, fontSize: "0.85rem", textDecoration: "none" }}>
                  Read the full breakdown
                </a>
              </div>
            </section>

            {/* ── Instructor Profile ── */}
            {instructorsList.length > 0 && (
              <section aria-labelledby="instructor-heading" style={{ borderTop: "1px solid var(--border)", paddingTop: "2rem", marginBottom: "2rem" }}>
                <h2 id="instructor-heading" className="clx-sec-title">Instructor Profile{instructorsList.length > 1 ? "s" : ""}</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  {instructorsList.map((name) => {
                    const img = instructorImageFor(name);
                    const initials = name.split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();
                    return (
                      <div key={name} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: "14px", padding: "1.2rem 1.4rem" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.9rem", flexWrap: "wrap" }}>
                          <div style={{ width: "52px", height: "52px", borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: "1px solid var(--border)", background: "var(--brand-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            {img ? <img src={img} alt={name} width={52} height={52} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontWeight: 800, color: "var(--brand)" }}>{initials}</span>}
                          </div>
                          <div style={{ flex: 1, minWidth: "180px" }}>
                            <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--text)" }}>{name}</div>
                            <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>{deal.provider || "Udemy"} instructor</div>
                          </div>
                          <a href={`/instructor/${createInstructorSlug(name)}`} style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", padding: "0.4rem 0.9rem", background: "rgba(212,167,55,0.1)", border: "1px solid rgba(212,167,55,0.25)", borderRadius: "8px", fontSize: "0.8rem", color: "var(--brand)", textDecoration: "none", fontWeight: 700 }}>
                            Full profile ↗
                          </a>
                        </div>
                        <div style={{ borderTop: "1px solid var(--border)", marginTop: "1rem", paddingTop: "0.85rem", display: "flex", gap: "1.25rem", flexWrap: "wrap", fontSize: "0.85rem", color: "var(--muted)" }}>
                          {typeof deal.students === "number" && <span>{deal.students.toLocaleString()} students enrolled</span>}
                          {hasRating && <span>{deal.rating?.toFixed(1)} / 5 rating</span>}
                          {deal.duration && <span>{deal.duration} of content</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}


            {/* ── Course comparison: decision-stage content, before the redemption CTA ── */}
            {related.length > 0 && (
              <section aria-labelledby="comparison-heading" className="clx-compare">
                <h2 id="comparison-heading" className="clx-sec-title">{compareTopic} Course Comparison</h2>
                <p>
                  Compare <strong>{deal.title}</strong> with similar {compareTopic.toLowerCase()} courses — current coupon price, rating, enrollment and
                  duration side by side.
                </p>
                <div className="clx-compare-scroll">
                  <table className="clx-compare-table">
                    <caption>
                      Head-to-head comparison of {deal.title} and the closest {compareTopic.toLowerCase()} alternatives
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Course</th>
                        <th scope="col">Rating</th>
                        <th scope="col">Students</th>
                        <th scope="col">Duration</th>
                        <th scope="col">Coupon price</th>
                        <th scope="col">Best for</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparisonRows.map((c, i) => {
                        const cp = typeof c.price === "number" ? c.price : 0;
                        const co = typeof c.originalPrice === "number" && c.originalPrice > cp ? c.originalPrice : cp;
                        const cd = co > cp && cp >= 0 ? Math.round(100 - (cp / co) * 100) : 0;
                        const bestFor = comparisonLabels[i] ?? "Closest same-topic alternative";
                        return (
                          <tr key={c.id} className={i === 0 ? "clx-compare-current" : undefined}>
                            <th scope="row">
                              <a href={`/deal/${c.id}/`}>{c.title}</a>
                              {i === 0 && <span className="clx-compare-badge">This deal</span>}
                            </th>
                            <td data-label="Rating">{typeof c.rating === "number" ? `${c.rating.toFixed(1)} / 5` : "—"}</td>
                            <td data-label="Students">{typeof c.students === "number" ? c.students.toLocaleString() : "—"}</td>
                            <td data-label="Duration">{c.duration || "—"}</td>
                            <td data-label="Coupon price">
                              <strong>{cp === 0 ? "FREE" : formatMoney(cp)}</strong>
                              {cd > 0 && <small>{cd}% off · was {formatMoney(co)}</small>}
                            </td>
                            <td data-label="Best for"><span className="clx-compare-bestfor">{bestFor}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="clx-compare-foot">
                  <a href={compareHubHref}>See all {compareTopic.toLowerCase()} coupon deals →</a>
                </p>
              </section>
            )}

            {/* ── How to redeem — placed right before the action zone (kept in sync with HowTo schema) ── */}
            <section aria-labelledby="how-to-redeem-heading">
              <h2 id="how-to-redeem-heading" className="clx-sec-title">How to Redeem This {deal.provider || "Udemy"} Coupon</h2>
              <p className="clx-sec-intro">Four steps, roughly two minutes. The discount travels with our link, so there is no code to copy and paste.</p>
              <ol className="clx-steps">
                {howToSteps.map((s, i) => (
                  <li key={i}>
                    <span className="clx-step-num" aria-hidden="true">{i + 1}</span>
                    <div className="clx-step-body">
                      <span className="clx-step-title">{s.name}</span>
                      <p className="clx-step-text">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="clx-warningbox">
                <strong>Important:</strong> this coupon may not function properly in private/incognito browsing mode. Please use a standard browser window and consider temporarily disabling any ad blockers or VPN services.
                {deal.provider === "Udemy" ? <> If the Udemy app opens instead of the browser, switch to a browser tab — Udemy does not support coupon codes inside its mobile app.</> : null}
              </p>
              <a href={deal.url} target="_blank" rel="noopener noreferrer nofollow" className="clx-enroll clx-cta-inline" aria-label={`Get the ${discountPct > 0 ? `${discountPct}% off` : "discounted"} coupon code for ${deal.title} on ${deal.provider || "Udemy"}`}>
                <span className="clx-enroll-text">
                  <span className="clx-cta-title">Redeem {ctaTitle} Coupon Code</span>
                  <span className="clx-cta-sub">{ctaSub}</span>
                </span>
                <span className="clx-enroll-icon" aria-hidden="true">
                  <svg viewBox="0 0 512 512" width="16" height="16" fill="currentColor"><path d="M432,320H400a16,16,0,0,0-16,16V448H64V128H208a16,16,0,0,0,16-16V80a16,16,0,0,0,16-16H48A48,48,0,0,0,0,112V464a48,48,0,0,0,48,48H400a48,48,0,0,0,48-48V336A16,16,0,0,0,432,320ZM488,0h-128c-21.37,0-32.05,25.91-17,41l35.73,35.73L135,320.37a24,24,0,0,0,0,34L157.67,377a24,24,0,0,0,34,0L435.28,133.32,471,169c15,15,41,4.5,41-17V24A24,24,0,0,0,488,0Z" /></svg>
                </span>
              </a>
              <p className="clx-steps-foot">
                Prefer screenshots? Follow our full <a href="/how-to-redeem-coupon">how to redeem a Udemy coupon</a> guide. Curious how each code gets confirmed? Read <a href="/how-we-verify-udemy-coupons">how we test and verify Udemy coupons</a>.
              </p>
            </section>

            <div className="clx-share">
              <span>Share:</span>
              <a href={`https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(resolvedShareUrl)}`} target="_blank" rel="noopener noreferrer" aria-label="Share on X">𝕏</a>
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(resolvedShareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Share on Facebook"
                onClick={(e) => {
                  // sharer.php is Meta's legacy endpoint: it errors whenever Facebook's
                  // scraper cannot fetch the target (localhost, not-yet-deployed pages)
                  // and is broken on iOS Safari. Where the native share sheet exists,
                  // use it instead — no scrape, works in every context. Desktop/no-share
                  // browsers fall through to the sharer.php href above.
                  if (typeof navigator !== "undefined" && "share" in navigator) {
                    e.preventDefault();
                    navigator.share({ title: deal.title, text: shareText, url: resolvedShareUrl }).catch(() => {});
                  }
                }}
              >f</a>
              <button onClick={copyLink}>{linkCopied ? "✓ Copied" : "Copy link"}</button>
            </div>

            {faqs.length > 0 && (
              <>
                <h2 id="faq-heading" className="clx-sec-title">Frequently Asked Questions</h2>
                <p>Common queries about this coupon, pricing, and enrollment. Answers reflect our last check on {updatedLong}.</p>
                <div className="clx-faqs">
                  {faqs.map((faq, idx) => (
                    <div key={idx} className="clx-faq">
                      <button
                        onClick={() => setExpandedFAQ(expandedFAQ === idx ? null : idx)}
                        aria-expanded={expandedFAQ === idx}
                        aria-controls={`faq-answer-${idx}`}
                        id={`faq-question-${idx}`}
                        className="clx-faq-q"
                      >
                        <span>{faq.q}</span>
                        <span aria-hidden="true" className={expandedFAQ === idx ? "clx-caret open" : "clx-caret"}>▼</span>
                      </button>
                      {/* Jawaban tetap dirender di HTML awal (SSR) agar terbaca tanpa JS;
                          hanya disembunyikan dengan atribut `hidden` saat tertutup. */}
                      <div
                        id={`faq-answer-${idx}`}
                        role="region"
                        aria-labelledby={`faq-question-${idx}`}
                        className="clx-faq-a"
                        hidden={expandedFAQ !== idx}
                      >
                        <p>{faq.a}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {/* ── About the Author ── */}
            <section aria-labelledby="author-profile-heading" className="clx-author">
              <h2 id="author-profile-heading" className="clx-sec-title">About the Author</h2>
              <div className="clx-author-card">
                <div className="clx-author-avatar">
                  <img src="/images/author.jpg" alt="Josh Smith" width={72} height={72} loading="lazy" />
                </div>
                <div className="clx-author-body">
                  <div className="clx-author-name">Josh Smith</div>
                  <div className="clx-author-role">Udemy Coupon Specialist</div>
                  <p className="clx-author-bio">
                    8+ years finding and verifying Udemy deals. Every CourseSpeak listing carries a checked date, and we never invent ratings or student counts.
                  </p>
                  <div className="clx-author-links">
                    <a href="/author/josh-smith" className="clx-author-link clx-author-link-primary">Full profile →</a>
                    <a href="/how-we-verify-udemy-coupons" className="clx-author-link">How we verify</a>
                    <a href="/blog" className="clx-author-link">Daily coupons →</a>
                  </div>
                </div>
              </div>
            </section>

          </div>
        </div>

        {/* ── Related ── */}
        {related.length > 0 && (
          <>
            <h2 id="related-heading" className="clx-sec-title">You Might Also Like</h2>
            <hr className="clx-divider" />
            <div
              className="clx-carousel"
              ref={trackRef}
              onMouseEnter={() => { pauseRef.current = true; }}
              onMouseLeave={() => { pauseRef.current = false; }}
              onTouchStart={() => { pauseRef.current = true; }}
              onTouchEnd={() => { pauseRef.current = false; }}
            >
              <div className="clx-track">
              {shownRelated.map((r) => {
                const rp = typeof r.price === "number" ? r.price : 0;
                const ro = typeof r.originalPrice === "number" && r.originalPrice > rp ? r.originalPrice : rp;
                const rd = ro > rp && rp >= 0 ? Math.round(100 - (rp / ro) * 100) : 0;
                return (
                  <article key={r.id} className="clx-card" data-card itemScope itemType="https://schema.org/Course">
                    <a href={`/deal/${r.id}`} className="clx-card-media" tabIndex={-1} aria-hidden="true">
                      {r.image && (<img src={r.image} alt="" width="400" height={225} loading="lazy" decoding="async" />)}
                      <span className="clx-card-flag">{rd > 0 ? `${rd}% OFF` : "FREE"}</span>
                    </a>
                    <div className="clx-card-provider"><ProviderLogo name={r.provider} height={24} /></div>
                    <h3 className="clx-card-title"><a href={`/deal/${r.id}`}>{r.title}</a></h3>
                    <p className="clx-card-cert">★ {typeof r.rating === "number" ? `${r.rating.toFixed(1)} rated` : "Certificate"} · {formatMoney(rp)}</p>
                    <p className="clx-card-meta">{r.subcategory || r.category || "Course"}</p>
                  </article>
                );
              })}
              </div>
            </div>

            {/* ── CourseSpeak: keep reading ── */}
            <div className="clx-banner">
              <div className="clx-banner-left">
                <span className="clx-banner-label"><span className="clx-banner-dot" />CourseSpeak guides</span>
                <h3 className="clx-banner-heading">Know the deal before<br /><em>you redeem it.</em></h3>
                <p className="clx-banner-sub">How coupons work, when free codes expire, and how we check every listing before you see it.</p>
              </div>
              <div className="clx-banner-right">
                <a className="clx-nl-submit clx-rss-btn" href="/guides/udemy-coupon-codes">Read the coupon guide →</a>
                <p className="clx-nl-trust">Also: <a href="/how-we-verify-udemy-coupons">How we verify</a> · <a href="/faq">FAQ</a> · <a href="/author/josh-smith">About the author</a></p>
              </div>
            </div>
          </>
        )}

        <p className="clx-affiliate">We may earn a commission when you purchase through our links. <a href="/affiliate-disclosure">Learn more</a></p>
      </div>

      {/* Sticky mobile redeem */}
      <div className="clx-stickybar" aria-label="Redeem this coupon">
        <div className="clx-stickybar-main">
          <div className="clx-stickybar-price">{price === 0 ? "Free" : `$${price.toFixed(2)}`}{discountPct > 0 && <span> · {discountPct}% off</span>}</div>
          <div className="clx-stickybar-sub">Checked {deal.updatedAt ? timeAgo(deal.updatedAt) : "recently"}</div>
        </div>
        <a href={deal.url} target="_blank" rel="noopener noreferrer nofollow" className="clx-enroll clx-stickybar-cta" aria-label={`Redeem coupon for ${deal.title}`}>
          <span className="clx-enroll-text">Redeem Coupon</span>
        </a>
      </div>

      {/* Quick note — CourseSpeak data policy */}
      {qnOpen && (
        <div className="clx-overlay" onClick={() => setQnOpen(false)}>
          <div className="clx-modal" role="dialog" aria-modal="true" aria-labelledby="clx-qn-heading" onClick={(e) => e.stopPropagation()}>
            <div className="clx-stripe" aria-hidden="true" />
            <button className="clx-close" onClick={() => setQnOpen(false)} aria-label="Close">
              <svg viewBox="0 0 12 12" width="14" height="14" fill="none"><line x1="1" y1="1" x2="11" y2="11" stroke="#333333" strokeWidth="2.5" strokeLinecap="round" /><line x1="11" y1="1" x2="1" y2="11" stroke="#333333" strokeWidth="2.5" strokeLinecap="round" /></svg>
            </button>
            <div className="clx-inner">
              <p className="clx-label">Quick note</p>
              <p className="clx-qn-heading" id="clx-qn-heading">How CourseSpeak checks coupons</p>
              <p className="clx-body-text">We list public Udemy course data and instructor coupon campaigns. Each deal carries a checked or updated date, and we never invent ratings or student numbers — if Udemy does not supply a figure, we show nothing. The checkout on Udemy is always the final word on price.</p>
              <div className="clx-divider-sm" aria-hidden="true" />
              <div className="clx-disclosure">
                <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="#9b8f82" strokeWidth="1.5" aria-hidden="true"><circle cx="10" cy="10" r="8.5" /><line x1="10" y1="9" x2="10" y2="14" /><circle cx="10" cy="6.5" r="0.9" fill="#9b8f82" stroke="none" /></svg>
                <p>Some links are affiliate links. They never change which courses we list or how we rank them.</p>
              </div>
              <div className="clx-footer">
                <a href="/how-we-verify-udemy-coupons" className="clx-link">
                  Our verification process
                  <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="#D4AF37" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 1H2a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7M8 1h3m0 0v3m0-3L5 7" /></svg>
                </a>
                <a href="/faq" className="clx-link" onClick={() => setQnOpen(false)}>
                  FAQs
                  <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="#D4AF37" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 1H2a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7M8 1h3m0 0v3m0-3L5 7" /></svg>
                </a>
                <a href="/author/josh-smith" className="clx-link" onClick={() => setQnOpen(false)}>
                  About the author
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report modal persis courselegend */}
      {reportOpen && (
        <div role="dialog" aria-modal="true" aria-labelledby="clx-report-title" className="clx-report-overlay" onClick={() => setReportOpen(false)}>
          <div className="clx-report-dialog" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setReportOpen(false)} aria-label="Close" className="clx-report-close">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>
            <div className="clx-report-header">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></svg>
              <h2 id="clx-report-title">Report This Coupon</h2>
            </div>
            <p className="clx-report-sub">What&apos;s the issue with this coupon?</p>
            <div className="clx-report-categories" role="radiogroup" aria-label="Report reason">
              {["Coupon expired", "Wrong price at checkout", "Broken Udemy link", "Wrong course details", "Inappropriate or misleading content", "Other issue"].map((opt) => (
                <label key={opt} className={reportReason === opt ? "clx-report-option selected" : "clx-report-option"}>
                  <input type="radio" name="report-reason" checked={reportReason === opt} onChange={() => setReportReason(opt)} />
                  <span className="clx-report-option-label">{opt}</span>
                  <svg className="clx-report-option-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
                </label>
              ))}
            </div>
            <div className="clx-report-detail">
              <label className="clx-report-detail-label" htmlFor="clx-report-text">Additional details (optional)</label>
              <textarea id="clx-report-text" rows={3} value={reportDetail} onChange={(e) => setReportDetail(e.target.value)} placeholder="Add any extra context…" />
            </div>
            <div className="clx-report-actions">
              <a href={reportHref} className="clx-report-submit">Submit Report</a>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
