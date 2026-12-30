import type { APIRoute } from 'astro';
import { getContent } from '../lib/content';
import { buildKnowledgeGraph } from '../lib/graph.mjs';

export const GET: APIRoute = async () => {
  const { posts, series, concepts } = await getContent();
  const graph = buildKnowledgeGraph({
    posts,
    series,
    concepts,
    base: import.meta.env.BASE_URL,
  });
  return new Response(JSON.stringify(graph), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
