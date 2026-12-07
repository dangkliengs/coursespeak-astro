import type { APIRoute } from 'astro';
import { getAvailableDates } from '../lib/store';

const SITE = 'https://coursespeak.com';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function dateLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
}

/** YYYY-MM-DD is a WIB (UTC+7) day, convert to an RFC-822 pubDate. */
function toRfc822(date: string): string {
  return new Date(`${date}T00:00:00+07:00`).toUTCString();
}

export const GET: APIRoute = async () => {
  const dates = (await getAvailableDates()).slice(0, 50);
  const items = dates.map((date) => {
    const label = dateLabel(date);
    const url = `${SITE}/blog/top-udemy-coupons/${date}/`;
    return `    <item>
      <title>${escapeXml(`Top Udemy Coupons — ${label}`)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${toRfc822(date)}</pubDate>
      <description>${escapeXml(`Verified 100% off Udemy coupons and free courses published on ${label}.`)}</description>
    </item>`;
  }).join('\n');

  const lastBuild = dates[0] ? toRfc822(dates[0]) : new Date().toUTCString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>CourseSpeak Blog — Daily Udemy Coupons</title>
    <link>${SITE}/blog/</link>
    <description>Daily Udemy coupon roundups: verified 100% off codes and free courses.</description>
    <language>en-us</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
    <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
