import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Editorial guides live in src/content/guides (Markdown).
// Note: the coupon catalogue is NOT a content collection. It is read from
// src/data/deals.json through src/lib/store.ts, so /blog stays a daily coupon feed.
const guides = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/guides' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedAt: z.coerce.date().optional(),
    author: z.string().default('Josh Smith'),
    tags: z.array(z.string()).default([]),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
    status: z.enum(['draft', 'published']).default('published'),
  }),
});

export const collections = { guides };
