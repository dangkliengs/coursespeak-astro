import { promises as fs } from "fs";
import path from "path";
import type { Deal } from "@/types/deal";

const DEFAULT_DATA_DIR = path.join(process.cwd(), "src", "data");

function resolveDealsFilePath(): string {
  const raw = process.env.DEALS_PATH?.trim();
  if (!raw) {
    return path.join(DEFAULT_DATA_DIR, "deals.json");
  }
  let resolved = path.resolve(raw);
  if (!path.extname(resolved)) {
    resolved = path.join(resolved, "deals.json");
  }
  return resolved;
}

const DEALS_FILE = resolveDealsFilePath();
const DEALS_DIR = path.dirname(DEALS_FILE);

/** Absolute path file deals.json (menghormati env DEALS_PATH). */
export function getDealsFilePath(): string {
  return DEALS_FILE;
}

/**
 * ==================== TIMEZONE HELPER (ASIA/JAKARTA) ====================
 * All date operations now consistently use Asia/Jakarta (WIB) timezone.
 * Day boundary starts at 00:00:00 WIB.
 */
const TIMEZONE = 'Asia/Jakarta';

/**
 * Get start of day (00:00:00) in Asia/Jakarta timezone
 */
function getStartOfDayInJakarta(dateInput: string | Date): Date {
  const date = new Date(dateInput);
  
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  
  const parts = formatter.formatToParts(date);
  const year = parts.find(p => p.type === 'year')!.value;
  const month = parts.find(p => p.type === 'month')!.value;
  const day = parts.find(p => p.type === 'day')!.value;
  
  return new Date(`${year}-${month}-${day}T00:00:00+07:00`);
}

/**
 * Get current date (YYYY-MM-DD) in Asia/Jakarta
 */
function getCurrentDateInJakarta(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });
}

/**
 * Get yesterday's date (YYYY-MM-DD) in Asia/Jakarta
 */
function getYesterdayInJakarta(): string {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return yesterday.toLocaleDateString('en-CA', { timeZone: TIMEZONE });
}

/**
 * Check whether a deal was added today (WIB calendar day).
 * Uses updatedAt (refresh date) first, falling back to createdAt.
 */
export function isDealAddedToday(deal: Pick<Deal, 'updatedAt' | 'createdAt'>): boolean {
  const dt = deal.updatedAt || deal.createdAt || '';
  if (!dt) return false;
  const wibDate = new Date(dt).toLocaleDateString('en-CA', { timeZone: TIMEZONE });
  return wibDate === getCurrentDateInJakarta();
}

/* ==================================================================== */

/** Cache keyed on mtime+size so repeated reads during one build don't re-parse the file. */
let dealsCache: { mtimeMs: number; size: number; deals: Deal[] } | null = null;

/** Minimal integrity check: a deal must at least have an id and a title. */
function isValidDeal(value: unknown): value is Deal {
  if (!value || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  const hasId = typeof o.id === "string" || typeof o.id === "number";
  return hasId && typeof o.title === "string" && o.title.trim().length > 0;
}

export async function readDealsFromFile(): Promise<Deal[]> {
  try {
    const stat = await fs.stat(DEALS_FILE);
    if (dealsCache && dealsCache.mtimeMs === stat.mtimeMs && dealsCache.size === stat.size) {
      return dealsCache.deals;
    }
    const buf = await fs.readFile(DEALS_FILE, "utf-8");
    const data: unknown = JSON.parse(buf.replace(/^\uFEFF/, ""));
    if (!Array.isArray(data)) throw new Error("deals.json is not an array");

    const valid: Deal[] = [];
    const seen = new Set<string>();
    let dropped = 0;
    for (const item of data) {
      if (!isValidDeal(item)) { dropped++; continue; }
      const key = String(item.id);
      if (seen.has(key)) { dropped++; continue; }
      seen.add(key);
      valid.push(item);
    }
    if (dropped > 0) console.warn(`[store] Dropped ${dropped} invalid or duplicate deal entries`);

    dealsCache = { mtimeMs: stat.mtimeMs, size: stat.size, deals: valid };
    return valid;
  } catch (error) {
    console.error('Error reading deals file:', error);
    try {
      const backup = await fs.readFile(DEALS_FILE + ".bak", "utf-8");
      const data: unknown = JSON.parse(backup.replace(/^\uFEFF/, ""));
      if (Array.isArray(data)) {
        console.warn('[store] Recovered deals from .bak backup');
        return data as Deal[];
      }
    } catch { /* no usable backup */ }
    return [];
  }
}

async function writeDealsToFile(all: Deal[]): Promise<void> {
  await fs.mkdir(DEALS_DIR, { recursive: true });
  // Keep the previous version so a corrupt write can be recovered.
  try { await fs.copyFile(DEALS_FILE, DEALS_FILE + ".bak"); } catch { /* first write */ }
  await fs.writeFile(DEALS_FILE, JSON.stringify(all, null, 2), "utf-8");
  dealsCache = null;
}

function sortByRecency(deals: Deal[]): Deal[] {
  return [...deals].sort((a, b) => {
    const timeA = new Date(a.updatedAt ?? a.createdAt ?? a.expiresAt ?? 0).getTime();
    const timeB = new Date(b.updatedAt ?? b.createdAt ?? b.expiresAt ?? 0).getTime();
    return timeB - timeA;  // Newest first
  });
}

export async function readDeals(): Promise<Deal[]> {
  const deals = await readDealsFromFile();
  return sortByRecency(deals);
}

export async function getDealById(idOrSlug: string): Promise<Deal | null> {
  const key = String(idOrSlug);
  const all = await readDealsFromFile();
  return all.find((deal) => deal.id === key) ?? null;
}

export async function createDeal(deal: Deal): Promise<Deal> {
  const all = await readDealsFromFile();
  if (all.some((item) => item.id === deal.id)) {
    throw new Error("ID already exists");
  }

  const now = new Date().toISOString();
  const next: Deal = {
    ...deal,
    createdAt: deal.createdAt ?? now,
    updatedAt: deal.updatedAt ?? now,
  };

  all.unshift(next);
  const sortedAll = sortByRecency(all);
  await writeDealsToFile(sortedAll);
  return next;
}

export async function updateDeal(id: string, patch: Partial<Deal>): Promise<Deal | null> {
  try {
    console.log(`Updating deal ${id} with:`, patch);
    const deals = await readDealsFromFile();
    const index = deals.findIndex((d) => d.id === id);

    if (index === -1) {
      console.error(`Deal with id ${id} not found`);
      return null;
    }

    const updated = {
      ...deals[index],
      ...patch,
      updatedAt: new Date().toISOString()
    };

    deals[index] = updated;
    const sortedDeals = sortByRecency(deals);
    await writeDealsToFile(sortedDeals);

    console.log('File write attempted. Checking if file updated:');
    const afterUpdate = await readDealsFromFile();
    const updatedDeal = afterUpdate.find(d => d.id === id);
    console.log('Deal in file after update:', JSON.stringify(updatedDeal, null, 2));
    console.log(`Successfully updated deal ${id}`);
    return updated;
  } catch (error) {
    console.error(`Error updating deal ${id}:`, error);
    throw error;
  }
}

export async function deleteDeal(id: string): Promise<void> {
  const all = await readDealsFromFile();
  const next = all.filter((deal) => deal.id !== id);
  if (next.length === all.length) {
    throw new Error("Not found");
  }
  const sortedDeals = sortByRecency(next);
  await writeDealsToFile(sortedDeals);
}

export async function writeDeals(all: Deal[]): Promise<void> {
  await writeDealsToFile(all);
}

export async function getDeals(options: {
  date?: string;
  limit?: number;
  sortBy?: 'rating';
} = {}): Promise<Deal[]> {
  let deals = await readDealsFromFile();

  // Filter by date (YYYY-MM-DD format) using Asia/Jakarta timezone
  if (options.date) {
    const targetDate = getStartOfDayInJakarta(options.date);
    const nextDay = new Date(targetDate.getTime() + 24 * 60 * 60 * 1000);

    deals = deals.filter(deal => {
      const dealDate = new Date(deal.updatedAt ?? deal.createdAt ?? deal.expiresAt ?? 0);
      return dealDate >= targetDate && dealDate < nextDay;
    });
  }

  if (options.sortBy === 'rating') {
    deals = deals.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  }

  if (options.limit) {
    deals = deals.slice(0, options.limit);
  }

  return deals;
}

/**
 * Get available dates for blog static generation.
 * Uses Asia/Jakarta timezone consistently.
 */
const MAX_BLOG_DAYS = 90;

export async function getAvailableDates(): Promise<string[]> {
  const deals = await readDealsFromFile();
  const dates = new Set<string>();

  deals.forEach(deal => {
    const date = new Date(deal.updatedAt ?? deal.createdAt ?? deal.expiresAt ?? 0);
    const dateString = date.toLocaleDateString('en-CA', { timeZone: TIMEZONE });
    dates.add(dateString);
  });

  // Always include today and yesterday based on WIB
  dates.add(getCurrentDateInJakarta());
  dates.add(getYesterdayInJakarta());

  const sortedDates = Array.from(dates).sort().reverse().slice(0, MAX_BLOG_DAYS);
  return sortedDates;
}