/** Escape text for use inside SVG/XML. */
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Human-readable label from ISO date yyyy-mm-dd (UTC calendar day). */
export function formatBlogDateLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00.000Z`);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

const W = 1200;
const H = 630;

/** OG-style cover for a daily coupon article. */
export function buildBlogCoverSvg(opts: {
  dateLabel: string;
  count?: number;
}): string {
  const { dateLabel, count } = opts;
  const label = escapeXml(dateLabel);
  const countLabel = typeof count === "number" ? escapeXml(`${count} verified coupons`) : "Verified daily";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Udemy Coupons ${label}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f0e0c"/>
      <stop offset="100%" stop-color="#1a1814"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#D4AF37"/>
      <stop offset="50%" stop-color="#E8C547"/>
      <stop offset="100%" stop-color="#B8860B"/>
    </linearGradient>
    <linearGradient id="warm" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0%" stop-color="#8a7e6a"/>
      <stop offset="100%" stop-color="#6b6050"/>
    </linearGradient>
    <linearGradient id="cool" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a09888"/>
      <stop offset="100%" stop-color="#8a7e6a"/>
    </linearGradient>
    <filter id="blur1"><feGaussianBlur stdDeviation="50"/></filter>
    <filter id="blur2"><feGaussianBlur stdDeviation="30"/></filter>
  </defs>
  
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  
  <circle cx="200" cy="160" r="320" fill="url(#accent)" opacity="0.10" filter="url(#blur1)"/>
  <circle cx="1000" cy="480" r="240" fill="url(#warm)" opacity="0.08" filter="url(#blur1)"/>
  <circle cx="600" cy="540" r="200" fill="url(#cool)" opacity="0.07" filter="url(#blur1)"/>

  <g transform="translate(96, 173)">
    <rect x="0" y="-20" width="80" height="40" rx="20" fill="url(#accent)"/>
    <text x="40" y="6" text-anchor="middle" fill="#1a1814" font-family="system-ui, Segoe UI, sans-serif" font-size="18" font-weight="800" letter-spacing="0.08em">FREE</text>
  </g>
  
  <text x="200" y="212" fill="#f5f0e8" font-family="system-ui, Segoe UI, sans-serif" font-size="64" font-weight="800" letter-spacing="-0.02em">Daily Coupon</text>
  <text x="200" y="284" fill="#f5f0e8" font-family="system-ui, Segoe UI, sans-serif" font-size="64" font-weight="800" letter-spacing="-0.02em">Roundup</text>

  <g transform="translate(200, 316)">
    <rect x="0" y="0" width="60" height="4" rx="2" fill="url(#accent)"/>
  </g>

  <text x="200" y="372" fill="#E8C547" font-family="system-ui, Segoe UI, sans-serif" font-size="38" font-weight="700">${label}</text>

  <text x="200" y="422" fill="#a09888" font-family="system-ui, Segoe UI, sans-serif" font-size="22" font-weight="500">100% off Udemy courses · ${countLabel}</text>

  <text x="${W - 64}" y="${H - 48}" text-anchor="end" fill="#6b6050" font-family="system-ui, Segoe UI, sans-serif" font-size="14" font-weight="600">coursespeak.com</text>
</svg>`;
}

/** Blog index / pagination OG image. */
export function buildBlogFeedCoverSvg(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="CourseSpeak Blog — Daily Udemy Coupons">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f0e0c"/>
      <stop offset="100%" stop-color="#1a1814"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#D4AF37"/>
      <stop offset="50%" stop-color="#E8C547"/>
      <stop offset="100%" stop-color="#B8860B"/>
    </linearGradient>
    <linearGradient id="warm" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0%" stop-color="#8a7e6a"/>
      <stop offset="100%" stop-color="#6b6050"/>
    </linearGradient>
    <linearGradient id="cool" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a09888"/>
      <stop offset="100%" stop-color="#8a7e6a"/>
    </linearGradient>
    <filter id="blur1"><feGaussianBlur stdDeviation="50"/></filter>
  </defs>
  
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  
  <circle cx="200" cy="160" r="320" fill="url(#accent)" opacity="0.10" filter="url(#blur1)"/>
  <circle cx="1000" cy="480" r="240" fill="url(#warm)" opacity="0.08" filter="url(#blur1)"/>
  <circle cx="600" cy="540" r="200" fill="url(#cool)" opacity="0.07" filter="url(#blur1)"/>

  <g transform="translate(96, 173)">
    <rect x="0" y="-20" width="80" height="40" rx="20" fill="url(#accent)"/>
    <text x="40" y="6" text-anchor="middle" fill="#1a1814" font-family="system-ui, Segoe UI, sans-serif" font-size="18" font-weight="800" letter-spacing="0.08em">FREE</text>
  </g>
  
  <text x="200" y="210" fill="#f5f0e8" font-family="system-ui, Segoe UI, sans-serif" font-size="72" font-weight="800" letter-spacing="-0.02em">Udemy Coupons Today</text>

  <g transform="translate(200, 238)">
    <rect x="0" y="0" width="60" height="4" rx="2" fill="url(#accent)"/>
  </g>

  <text x="200" y="290" fill="#a09888" font-family="system-ui, Segoe UI, sans-serif" font-size="30" font-weight="500">Daily free courses &amp; verified codes</text>

  <text x="200" y="340" fill="#8a7e6a" font-family="system-ui, Segoe UI, sans-serif" font-size="20" font-weight="400">Browse by date · Development · Design · Business</text>

  <text x="${W - 64}" y="${H - 48}" text-anchor="end" fill="#6b6050" font-family="system-ui, Segoe UI, sans-serif" font-size="14" font-weight="600">coursespeak.com</text>
</svg>`;
}
