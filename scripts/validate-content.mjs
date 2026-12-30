import { access } from 'node:fs/promises';
import path from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import { readContent } from './content-files.mjs';
import { extractWikilinks } from '../src/lib/wikilinks.mjs';

const { posts, series, concepts } = await readContent();
const postSlugs = new Set(posts.map((post) => post.data.slug));

let orphanCount = 0;
for (const post of posts) {
  const wikilinks = extractWikilinks(post.body);
  for (const link of wikilinks) {
    if (link.isEmbed) throw new Error(`${post.data.slug} 含有未转换的双链图片嵌入：${link.raw}`);
    if (!link.validSlug) throw new Error(`${post.data.slug} 双链目标必须是文章 slug：${link.raw}`);
    if (!postSlugs.has(link.slug)) throw new Error(`${post.data.slug} 的双链指向不存在的文章：${link.raw}`);
  }

  const tree = unified().use(remarkParse).parse(post.body);
  const references = new Map();
  visit(tree, 'definition', (node) => references.set(node.identifier, node.url));
  const images = [];
  visit(tree, (node) => {
    if (node.type === 'image') images.push(node.url);
    if (node.type === 'imageReference') {
      const target = references.get(node.identifier);
      if (!target) throw new Error(`${post.data.slug} 缺失图片引用定义`);
      images.push(target);
    }
  });
  for (const image of images) {
    if (/^(https?:|data:)/.test(image)) continue;
    if (image.startsWith('/')) throw new Error(`${post.data.slug} 的图片请使用文章同目录相对路径：${image}`);
    await access(path.resolve(path.dirname(post.file), decodeURIComponent(image.split(/[?#]/)[0])));
  }

  if (
    !post.data.draft &&
    concepts.length > 0 &&
    post.data.concepts.length === 0 &&
    post.data.prerequisites.length === 0 &&
    post.data.related.length === 0 &&
    wikilinks.length === 0
  ) {
    orphanCount++;
  }
}

console.log(`内容校验通过：${posts.length} 篇文章，${series.length} 个系列，${concepts.length} 个核心概念，${posts.filter((post) => post.data.draft).length} 篇草稿。`);
if (orphanCount > 0) {
  console.log(`图谱提示：有 ${orphanCount} 篇已发布文章尚未配置 concepts/prerequisites/双链。`);
}
