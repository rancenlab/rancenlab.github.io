import { visit } from 'unist-util-visit';

const WIKILINK_RE = /(!)?\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function stripCode(markdown = '') {
  return markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/~~~[\s\S]*?~~~/g, '')
    .replace(/`[^`\n]+`/g, '');
}

/**
 * Extract wikilinks from raw markdown (ignoring code blocks and inline code).
 * Returns [{ slug, label, isEmbed, raw }].
 */
export function extractWikilinks(markdown = '') {
  const cleaned = stripCode(markdown);
  const results = [];
  for (const match of cleaned.matchAll(WIKILINK_RE)) {
    const isEmbed = Boolean(match[1]);
    const rawTarget = match[2].trim();
    const label = match[3]?.trim() || null;
    results.push({
      slug: rawTarget,
      label,
      isEmbed,
      validSlug: SLUG_RE.test(rawTarget),
      raw: match[0],
    });
  }
  return results;
}

/**
 * Extract all internal post slugs referenced in a markdown body
 * (both [[slug]] wikilinks and standard ../slug/ or /posts/slug/ links).
 */
export function extractPostReferences(markdown = '') {
  const cleaned = stripCode(markdown);
  const refs = new Set();

  for (const item of extractWikilinks(cleaned)) {
    if (!item.isEmbed && item.validSlug) refs.add(item.slug);
  }

  for (const match of cleaned.matchAll(/\]\((?:\.\.\/|\/posts\/)([a-z0-9]+(?:-[a-z0-9]+)*)\/?(?:#[^)]*)?\)/g)) {
    refs.add(match[1]);
  }

  return [...refs];
}

/**
 * Replace [[slug]] / [[slug|label]] with standard Markdown links for export.
 */
export function replaceWikilinksInMarkdown(markdown = '', { resolveUrl, resolveTitle }) {
  return markdown.replace(WIKILINK_RE, (full, embed, rawTarget, rawLabel) => {
    if (embed) return full;
    const slug = rawTarget.trim();
    if (!SLUG_RE.test(slug)) return full;
    const label = rawLabel?.trim() || resolveTitle?.(slug) || slug;
    const url = resolveUrl(slug);
    return `[${label}](${url})`;
  });
}

/**
 * Remark plugin that transforms [[slug]] and [[slug|label]] into standard links.
 */
export function remarkWikilinks(options = {}) {
  const { base = '/', resolveTitle } = options;
  const normalizedBase = base === '/' ? '' : base.replace(/\/$/, '');

  return (tree) => {
    visit(tree, 'text', (node, index, parent) => {
      if (!parent || index === undefined || typeof node.value !== 'string' || !node.value.includes('[[')) return;
      if (parent.type === 'link' || parent.type === 'linkReference') return;

      const value = node.value;
      const children = [];
      let lastIndex = 0;

      for (const match of value.matchAll(WIKILINK_RE)) {
        const [full, embed, rawTarget, rawLabel] = match;
        if (embed) continue;
        const slug = rawTarget.trim();
        if (!SLUG_RE.test(slug)) continue;

        const start = match.index;
        if (start > lastIndex) {
          children.push({ type: 'text', value: value.slice(lastIndex, start) });
        }

        const label = rawLabel?.trim() || resolveTitle?.(slug) || slug;
        children.push({
          type: 'link',
          url: `${normalizedBase}/posts/${slug}/`,
          data: {
            hProperties: {
              className: ['wikilink'],
              'data-wikilink': slug,
            },
          },
          children: [{ type: 'text', value: label }],
        });
        lastIndex = start + full.length;
      }

      if (children.length > 0) {
        if (lastIndex < value.length) {
          children.push({ type: 'text', value: value.slice(lastIndex) });
        }
        parent.children.splice(index, 1, ...children);
        return index + children.length;
      }
    });
  };
}
