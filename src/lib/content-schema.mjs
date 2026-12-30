import { z } from 'zod';

export const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, '标识只能使用小写英文、数字和连字符');

export const postSchema = z.object({
  title: z.string().trim().min(1),
  slug: slugSchema,
  description: z.string().trim().min(1),
  publishedAt: z.coerce.date(),
  updatedAt: z.coerce.date().optional(),
  tags: z.array(z.string().trim().min(1)).default([]),
  series: slugSchema.optional(),
  order: z.number().int().positive().optional(),
  concepts: z.array(z.string().trim().min(1)).default([]),
  prerequisites: z.array(slugSchema).default([]),
  related: z.array(slugSchema).default([]),
  draft: z.boolean().default(true),
}).superRefine((post, context) => {
  if (Boolean(post.series) !== (post.order !== undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'series 与 order 必须同时填写或同时省略' });
  }
  if (post.updatedAt && post.updatedAt < post.publishedAt) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '修订日期不能早于发布日期' });
  }
});

export const seriesSchema = z.object({
  title: z.string().trim().min(1),
  slug: slugSchema,
  description: z.string().trim().min(1),
  status: z.enum(['ongoing', 'completed', 'paused']).default('ongoing'),
});

export const conceptSchema = z.object({
  title: z.string().trim().min(1),
  slug: slugSchema,
  description: z.string().trim().min(1),
  domain: z.enum(['electricity', 'iot', 'bridge', 'general']).default('general'),
  aliases: z.array(z.string().trim().min(1)).default([]),
});

export function buildConceptLookup(concepts = []) {
  const map = new Map();
  for (const concept of concepts) {
    map.set(concept.slug, concept);
    map.set(concept.title, concept);
    for (const alias of concept.aliases || []) {
      map.set(alias, concept);
    }
  }
  return map;
}

export function validateRelations(posts, series, concepts = []) {
  const seriesSlugs = new Set();
  for (const item of series) {
    if (seriesSlugs.has(item.slug)) throw new Error(`系列标识重复：${item.slug}`);
    seriesSlugs.add(item.slug);
  }

  const conceptSlugs = new Set();
  for (const concept of concepts) {
    if (conceptSlugs.has(concept.slug)) throw new Error(`概念标识重复：${concept.slug}`);
    conceptSlugs.add(concept.slug);
  }
  const conceptLookup = buildConceptLookup(concepts);

  const postSlugs = new Set();
  const orders = new Set();
  for (const post of posts) {
    if (postSlugs.has(post.slug)) throw new Error(`文章标识重复：${post.slug}`);
    postSlugs.add(post.slug);
    if (post.series) {
      if (!seriesSlugs.has(post.series)) throw new Error(`文章 ${post.slug} 引用了不存在的系列：${post.series}`);
      const key = `${post.series}:${post.order}`;
      if (orders.has(key)) throw new Error(`系列章节顺序重复：${key}`);
      orders.add(key);
    }
  }

  for (const post of posts) {
    for (const prereq of post.prerequisites || []) {
      if (prereq === post.slug) throw new Error(`文章 ${post.slug} 不能将自身设为前置知识`);
      if (!postSlugs.has(prereq)) throw new Error(`文章 ${post.slug} 的前置知识不存在：${prereq}`);
    }
    for (const rel of post.related || []) {
      if (rel === post.slug) throw new Error(`文章 ${post.slug} 不能将自身设为关联文章`);
      if (!postSlugs.has(rel)) throw new Error(`文章 ${post.slug} 的关联文章不存在：${rel}`);
    }
    if (concepts.length > 0) {
      for (const name of post.concepts || []) {
        if (!conceptLookup.has(name)) {
          throw new Error(`文章 ${post.slug} 引用了未定义的概念：${name}（请先在 src/content/concepts/ 中定义，或检查拼写）`);
        }
      }
    }
  }
}
