// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';

// Per-URL freshness: a deal's lastmod comes from its own updatedAt instead of
// stamping every URL with today's date on each deploy (which makes Google
// distrust the lastmod signal).
function readDealDates() {
  /** @type {Map<string, number>} */
  const byId = new Map();
  let latest = 0;
  try {
    const deals = JSON.parse(fs.readFileSync(new URL('./src/data/deals.json', import.meta.url), 'utf8'));
    for (const d of deals) {
      const t = Date.parse(d.updatedAt || d.createdAt || '') || 0;
      if (d.id != null) byId.set(String(d.id), t);
      if (t > latest) latest = t;
    }
  } catch { /* keep defaults */ }
  return { byId, latest };
}
const dealDates = readDealDates();

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  compressHTML: true,
  integrations: [react(), sitemap({
    filter: (page) => {
      if (page.includes('/admin/') || page.includes('/api/')) return false;
      if (page.includes('.amp')) return false;
      // Exclude utility pages that must not be indexed (they carry noindex)
      if (page.match(/\/(search|404)(\/|$)/)) return false;
      if (page.endsWith('/sitemap/') || page.endsWith('/sitemap')) return false;
      // Pagination pages carry noindex, follow
      if (page.match(/\/(blog\/page|deals)\/\d+\/?$/)) return false;
      // Category/topic pagination carries noindex, follow
      if (page.match(/\/(categories|topics)\/[^/]+\/\d+\/?$/)) return false;
      const match = page.match(/\/deal\/([^\/]+)/);
      if (match && !/^\d+$/.test(match[1])) return false;
      return true;
    },
    changefreq: 'daily',
    priority: 0.7,
    serialize(item) {
      const match = item.url.match(/\/deal\/([^/]+)\/?$/);
      const t = match ? dealDates.byId.get(match[1]) : dealDates.latest;
      if (t) item.lastmod = new Date(t).toISOString();
      return item;
    },
  })],
  site: 'https://coursespeak.com',
  base: '/',
  // The first guide was briefly published at this URL; keep old links working.
  redirects: {
    '/guides/how-udemy-coupons-work': '/guides/udemy-coupon-codes',
  },
});