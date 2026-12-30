import { buildConceptLookup } from './content-schema.mjs';
import { extractPostReferences } from './wikilinks.mjs';

export function inferPostDomain(post) {
  const data = post.data ?? post;
  if (data.series?.startsWith('electricity') || (data.tags || []).some((t) => t.includes('电力'))) {
    return 'electricity';
  }
  if (data.series === 'internet-of-things' || (data.tags || []).some((t) => t.includes('物联网'))) {
    return 'iot';
  }
  return 'general';
}

function normalizeBase(base = '/') {
  return base === '/' ? '' : base.replace(/\/$/, '');
}

/**
 * Build the full Knowledge Graph data structure from posts, series, and concepts.
 * @param {{ posts?: any[], series?: any[], concepts?: any[], base?: string }} [options]
 */
export function buildKnowledgeGraph({ posts = [], series = [], concepts = [], base = '/' } = {}) {
  const prefix = normalizeBase(base);
  const seriesMap = new Map(series.map((s) => [s.data ? s.data.slug : s.slug, s.data ?? s]));
  const conceptDataList = concepts.map((c) => c.data ?? c);
  const conceptLookup = buildConceptLookup(conceptDataList);

  const nodes = [];
  const nodeMap = new Map();
  const edges = [];
  const edgeKeys = new Set();

  const addEdge = (source, target, type, label = '') => {
    if (source === target) return;
    if (!nodeMap.has(source) || !nodeMap.has(target)) return;
    const key = type === 'concept'
      ? `${type}:${[source, target].sort().join('::')}`
      : `${type}:${source}->${target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, type, label });
  };

  // 1. Add post nodes
  const postItems = posts.map((p) => ({
    data: p.data ?? p,
    body: p.body ?? '',
  }));

  for (const { data, body } of postItems) {
    const id = `post:${data.slug}`;
    const seriesInfo = data.series ? seriesMap.get(data.series) : null;
    const resolvedConcepts = [...new Set(
      (data.concepts || [])
        .map((c) => conceptLookup.get(c)?.slug)
        .filter(Boolean),
    )];
    const node = {
      id,
      kind: 'post',
      slug: data.slug,
      title: data.title,
      shortTitle: data.title.split('：')[0],
      description: data.description,
      url: `${prefix}/posts/${data.slug}/`,
      domain: inferPostDomain(data),
      series: data.series || null,
      seriesTitle: seriesInfo?.title || null,
      order: data.order || null,
      tags: data.tags || [],
      concepts: resolvedConcepts,
      draft: Boolean(data.draft),
      readingTime: Math.max(1, Math.ceil(body.length / 450)),
      degree: 0,
      inDegree: 0,
      outDegree: 0,
    };
    nodes.push(node);
    nodeMap.set(id, node);
  }

  // 2. Track domains connected to each concept so we can auto-detect bridge concepts
  const conceptDomains = new Map();
  const conceptPostCounts = new Map();
  for (const { data } of postItems) {
    const domain = inferPostDomain(data);
    const seen = new Set();
    for (const raw of data.concepts || []) {
      const concept = conceptLookup.get(raw);
      if (!concept || seen.has(concept.slug)) continue;
      seen.add(concept.slug);
      conceptPostCounts.set(concept.slug, (conceptPostCounts.get(concept.slug) || 0) + 1);
      if (!conceptDomains.has(concept.slug)) conceptDomains.set(concept.slug, new Set());
      conceptDomains.get(concept.slug).add(domain);
    }
  }

  // 3. Add concept nodes (only concepts that have at least one published post)
  for (const concept of conceptDataList) {
    const postCount = conceptPostCounts.get(concept.slug) || 0;
    if (postCount === 0) continue;
    const domains = conceptDomains.get(concept.slug) || new Set();
    const effectiveDomain = domains.has('electricity') && domains.has('iot')
      ? 'bridge'
      : concept.domain;
    const id = `concept:${concept.slug}`;
    const node = {
      id,
      kind: 'concept',
      slug: concept.slug,
      title: concept.title,
      shortTitle: concept.title,
      description: concept.description,
      url: `${prefix}/concepts/${concept.slug}/`,
      domain: effectiveDomain,
      postCount,
      degree: 0,
      inDegree: 0,
      outDegree: 0,
    };
    nodes.push(node);
    nodeMap.set(id, node);
  }

  // 4. Add edges
  for (const { data, body } of postItems) {
    const postId = `post:${data.slug}`;

    // Concept membership edges
    for (const raw of data.concepts || []) {
      const concept = conceptLookup.get(raw);
      if (concept) addEdge(postId, `concept:${concept.slug}`, 'concept', '核心概念');
    }

    // Prerequisite edges (prereq -> post)
    for (const prereq of data.prerequisites || []) {
      addEdge(`post:${prereq}`, postId, 'prerequisite', '前置知识');
    }

    // Explicit related edges
    for (const rel of data.related || []) {
      addEdge(postId, `post:${rel}`, 'reference', '延伸关联');
    }

    // Body references ([[slug]] or ../slug/ or /posts/slug/)
    for (const refSlug of extractPostReferences(body)) {
      addEdge(postId, `post:${refSlug}`, 'reference', '正文引用');
    }
  }

  // 5. Series sequence edges (subtle learning order within series, if not already prerequisite)
  const bySeries = new Map();
  for (const { data } of postItems) {
    if (!data.series) continue;
    if (!bySeries.has(data.series)) bySeries.set(data.series, []);
    bySeries.get(data.series).push(data);
  }
  for (const list of bySeries.values()) {
    list.sort((a, b) => (a.order || 0) - (b.order || 0));
    for (let i = 0; i < list.length - 1; i++) {
      const a = `post:${list[i].slug}`;
      const b = `post:${list[i + 1].slug}`;
      if (!edgeKeys.has(`prerequisite:${a}->${b}`)) {
        addEdge(a, b, 'sequence', '系列顺序');
      }
    }
  }

  // 6. Compute degrees (excluding pure sequence edges for semantic prominence)
  for (const edge of edges) {
    if (edge.type === 'sequence') continue;
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (src) { src.degree++; src.outDegree++; }
    if (tgt) { tgt.degree++; tgt.inDegree++; }
  }

  const stats = {
    posts: nodes.filter((n) => n.kind === 'post').length,
    concepts: nodes.filter((n) => n.kind === 'concept').length,
    bridges: nodes.filter((n) => n.kind === 'concept' && n.domain === 'bridge').length,
    edges: edges.filter((e) => e.type !== 'sequence').length,
    prerequisites: edges.filter((e) => e.type === 'prerequisite').length,
    references: edges.filter((e) => e.type === 'reference').length,
  };

  return { nodes, edges, stats };
}

/**
 * Extract a local k-hop subgraph around a center nodeId.
 * @param {{ nodes: any[], edges: any[] }} graph
 * @param {string} centerId
 * @param {{ depth?: number, includeSequence?: boolean, maxNodes?: number }} [options]
 */
export function getLocalGraph(graph, centerId, { depth = 1, includeSequence = false, maxNodes = 24 } = {}) {
  const allowedEdges = graph.edges.filter((e) => includeSequence || e.type !== 'sequence');
  const visited = new Set([centerId]);
  let frontier = [centerId];

  for (let d = 0; d < depth; d++) {
    const next = [];
    for (const edge of allowedEdges) {
      if (frontier.includes(edge.source) && !visited.has(edge.target)) {
        visited.add(edge.target);
        next.push(edge.target);
      } else if (frontier.includes(edge.target) && !visited.has(edge.source)) {
        visited.add(edge.source);
        next.push(edge.source);
      }
      if (visited.size >= maxNodes) break;
    }
    frontier = next;
    if (!frontier.length || visited.size >= maxNodes) break;
  }

  const nodes = graph.nodes.filter((n) => visited.has(n.id));
  const edges = allowedEdges.filter((e) => visited.has(e.source) && visited.has(e.target));
  return { centerId, nodes, edges };
}

/**
 * Extract backlinks with surrounding text context snippets.
 * @param {string} targetSlug
 * @param {any[]} [posts]
 */
export function getBacklinksWithContext(targetSlug, posts = []) {
  const results = [];
  for (const post of posts) {
    const data = post.data ?? post;
    const body = post.body ?? '';
    if (data.slug === targetSlug || data.draft) continue;

    const refs = extractPostReferences(body);
    const hasExplicitRel = (data.related || []).includes(targetSlug);
    const hasPrereq = (data.prerequisites || []).includes(targetSlug);

    if (!refs.includes(targetSlug) && !hasExplicitRel && !hasPrereq) continue;

    let snippet = '';
    const lines = body.split(/\r?\n/);
    const pattern = new RegExp(`\\[\\[${targetSlug}(?:\\|[^\\]]+)?\\]\\]|(?:\\.\\.\\/|\\/posts\\/)${targetSlug}\\/?`);
    const matchedLine = lines.find((line) => pattern.test(line));
    if (matchedLine) {
      snippet = matchedLine
        .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
        .replace(/\[\[([^\]]+)\]\]/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[#>*_`]/g, '')
        .trim();
      if (snippet.length > 120) snippet = `${snippet.slice(0, 118)}…`;
    }

    let relation = '正文引用';
    if (hasPrereq) relation = '作为前置知识';
    else if (!refs.includes(targetSlug) && hasExplicitRel) relation = '延伸关联';

    results.push({
      post,
      slug: data.slug,
      title: data.title,
      description: data.description,
      relation,
      snippet,
    });
  }
  return results;
}
