import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import { loadEnv } from 'vite';
import { remarkWikilinks } from './src/lib/wikilinks.mjs';
import { parseFrontmatter } from './scripts/frontmatter.mjs';

const environment = { ...loadEnv(process.env.NODE_ENV || 'production', process.cwd(), ''), ...process.env };
const base = environment.BASE_PATH || '/';

function loadPostTitles() {
  const titles = new Map();
  const postsDir = path.resolve(process.cwd(), 'src/content/posts');
  if (!fs.existsSync(postsDir)) return titles;
  for (const entry of fs.readdirSync(postsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(postsDir, entry.name, 'index.md');
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = parseFrontmatter(fs.readFileSync(file, 'utf8'));
      if (parsed.data?.slug && parsed.data?.title) {
        titles.set(parsed.data.slug, parsed.data.title);
      }
    } catch {}
  }
  return titles;
}

const postTitles = loadPostTitles();

export default defineConfig({
  site: environment.SITE_URL || 'http://localhost:4321',
  base,
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap({ filter: (page) => !page.endsWith('/404/') })],
  markdown: {
    shikiConfig: { theme: 'github-dark' },
    processor: satteri({
      mdastPlugins: [remarkWikilinks({ base, resolveTitle: (slug) => postTitles.get(slug) })],
    }),
  },
});
