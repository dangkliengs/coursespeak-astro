#!/usr/bin/env node
/**
 * Featured/OG image generator for /guides.
 *
 * One layout, one palette (CourseSpeak dark + gold): logo lockup, kicker,
 * two-line headline, category pill and an oversized outline keyword.
 * Keep the text short: the card is read at 300px wide in a search result.
 *
 * Usage:
 *   node scripts/generate-guide-images.mjs          # all guides
 *   node scripts/generate-guide-images.mjs --dry    # list what would be written
 *
 * Output: public/images/guides/<slug>.png (1200x630) and -600.png (600x315).
 * sharp is used only as an authoring tool; the site build never runs this.
 */
import sharp from 'sharp';
import { readdir, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const W = 1200;
const H = 630;
const BG = '#0b0d12';
const GOLD = '#D4AF37';
const GOLD_2 = '#E8C547';
const TEXT = '#f2f4f6';
const MUTED = '#9aa3ab';
const FONT = 'Arial, Helvetica, sans-serif';

const GUIDE_DIR = 'src/content/guides';
const OUT_DIR = 'public/images/guides';

// Short, human labels per guide. Keep the keyword 4-8 characters.
const SPECS = {
  'udemy-coupon-codes': {
    keyword: 'COUPONS',
    lines: ['Udemy Coupon Codes', 'How & Why They Expire'],
    tag: 'UDEMY COUPONS',
  },
  'free-course-vs-coupon-certificate': {
    keyword: 'CERT',
    lines: ['Free Course or Coupon?', 'Which Certificate?'],
    tag: 'CERTIFICATES',
  },
  'udemy-personal-plan-vs-coupons': {
    keyword: 'PLAN',
    lines: ['Personal Plan', 'vs 100% Off Coupons'],
    tag: 'SUBSCRIPTIONS',
  },
  'udemy-sale-calendar': {
    keyword: 'SALE',
    lines: ['Udemy Sale Calendar 2027', 'When Is the Next Sale?'],
    tag: 'SALE DATES',
  },
  'udemy-exam-vouchers-vs-course-coupons': {
    keyword: 'EXAMS',
    lines: ['Exam Vouchers', 'vs Course Coupons'],
    tag: 'CERTIFICATIONS',
  },
  'aws-certification-path': {
    keyword: 'AWS',
    lines: ['AWS Certification', 'Which Path First?'],
    tag: 'AWS CERTIFICATIONS',
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function parseFrontmatter(raw) {
  const match = raw.match(/^---\n([\s\S]*?)\n---/);
  const data = {};
  if (!match) return data;
  for (const line of match[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z]+):\s*(.+)$/);
    if (kv) data[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return data;
}

function wrap(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function buildSvg(spec) {
  const lines = spec.lines.map(esc);
  const keyword = esc(spec.keyword);
  const tag = esc(spec.tag);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="glow" cx="0.85" cy="0.9" r="0.7">
      <stop offset="0" stop-color="${GOLD}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${GOLD}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${GOLD}"/>
      <stop offset="1" stop-color="${GOLD_2}"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="${BG}"/>
  <rect width="${W}" height="8" fill="url(#line)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>

  <!-- Outline keyword: decoration, not copy -->
  <text x="${W - 60}" y="${H - 88}" text-anchor="end" font-family="${FONT}" font-size="190"
        font-weight="800" fill="none" stroke="${GOLD}" stroke-opacity="0.18" stroke-width="2"
        letter-spacing="2">${keyword}</text>

  <!-- Logo lockup -->
  <g transform="translate(80,70)">
    <g transform="scale(1.1)">
      <path d="M24 5L4 16l20 11 16-8.8V33h4V16L24 5zm0 8.5c1.38 0 2.5 1.12 2.5 2.5s-1.12 2.5-2.5 2.5-2.5-1.12-2.5-2.5 1.12-2.5 2.5-2.5zM12.5 25.5L24 32l11.5-6.5V28L24 34.5 12.5 28v-2.5z" fill="${GOLD}"/>
    </g>
    <text x="62" y="26" font-family="${FONT}" font-size="27" font-weight="700" fill="${TEXT}">CourseSpeak</text>
  </g>

  <text x="80" y="176" font-family="${FONT}" font-size="17" font-weight="700"
        letter-spacing="4" fill="${GOLD}">GUIDE · CHECKED DAILY</text>

  ${lines.map((line, i) => `
  <text x="80" y="${280 + i * 78}" font-family="${FONT}" font-size="68" font-weight="800"
        fill="${TEXT}" letter-spacing="-1">${line}</text>`).join('')}

  <rect x="80" y="${H - 150}" width="10" height="10" rx="2" fill="${GOLD}"/>
  <text x="104" y="${H - 139}" font-family="${FONT}" font-size="16" font-weight="700"
        letter-spacing="2.5" fill="${MUTED}">${tag}</text>

  <line x1="80" y1="${H - 92}" x2="${W - 80}" y2="${H - 92}" stroke="#2a2f38" stroke-width="1"/>
  <text x="80" y="${H - 58}" font-family="${FONT}" font-size="18" fill="${MUTED}">coursespeak.com</text>
  <text x="${W - 80}" y="${H - 58}" text-anchor="end" font-family="${FONT}" font-size="18" fill="${MUTED}">Free Udemy courses daily</text>
</svg>`;
}

const dry = process.argv.includes('--dry');

if (!existsSync(GUIDE_DIR)) {
  console.error(`No guides found at ${GUIDE_DIR}`);
  process.exit(1);
}
if (!dry && !existsSync(OUT_DIR)) await mkdir(OUT_DIR, { recursive: true });

const files = (await readdir(GUIDE_DIR)).filter((f) => f.endsWith('.md') || f.endsWith('.mdx'));
for (const file of files) {
  const slug = file.replace(/\.(md|mdx)$/, '');
  const raw = await readFile(path.join(GUIDE_DIR, file), 'utf8');
  const data = parseFrontmatter(raw);
  const spec = SPECS[slug] ?? {
    keyword: (data.tags || 'GUIDE').split(',')[0].replace(/[^a-zA-Z]/g, '').slice(0, 8).toUpperCase() || 'GUIDE',
    lines: wrap(String(data.title || slug).replace(/:.*$/, ''), 26).slice(0, 2),
    tag: 'UDEMY',
  };
  const svg = buildSvg(spec);
  if (dry) {
    console.log(`${slug}: ${spec.lines.join(' / ')} [${spec.keyword}]`);
    continue;
  }
  const full = path.join(OUT_DIR, `${slug}.png`);
  const small = path.join(OUT_DIR, `${slug}-600.png`);
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(full);
  await sharp(Buffer.from(svg)).resize(600, 315).png({ compressionLevel: 9 }).toFile(small);
  console.log(`✓ ${full} + ${small}`);
}
