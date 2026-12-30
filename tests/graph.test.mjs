import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRelations } from '../src/lib/content-schema.mjs';
import { extractWikilinks, extractPostReferences, replaceWikilinksInMarkdown } from '../src/lib/wikilinks.mjs';
import { buildKnowledgeGraph, getLocalGraph, getBacklinksWithContext } from '../src/lib/graph.mjs';

test('双链解析支持别名、忽略代码块并标记图片嵌入', () => {
  const md = '参考 [[power-grid-basics]] 和 [[iot-energy-and-power|能源物联网]]，忽略 `[[code-only]]` 与\n```\n[[fenced]]\n```\n以及 ![[diagram.png]]';
  const links = extractWikilinks(md);
  assert.equal(links.length, 3);
  assert.equal(links[0].slug, 'power-grid-basics');
  assert.equal(links[1].label, '能源物联网');
  assert.equal(links[2].isEmbed, true);
  assert.deepEqual(extractPostReferences(md), ['power-grid-basics', 'iot-energy-and-power']);
});

test('导出时将双链转换为标准 Markdown 链接', () => {
  const out = replaceWikilinksInMarkdown('参见 [[a-post]] 与 [[b-post|自定义标题]]', {
    resolveUrl: (slug) => `https://example.com/posts/${slug}/`,
    resolveTitle: (slug) => slug === 'a-post' ? '甲文章' : slug,
  });
  assert.equal(out, '参见 [甲文章](https://example.com/posts/a-post/) 与 [自定义标题](https://example.com/posts/b-post/)');
});

test('关系校验拒绝未知前置知识、自引用与未定义概念', () => {
  const posts = [
    { slug: 'a', title: 'A', description: 'd', publishedAt: new Date(), prerequisites: ['missing'], related: [], concepts: [] },
  ];
  assert.throws(() => validateRelations(posts, [], []), /前置知识不存在/);

  const selfRef = [
    { slug: 'a', title: 'A', description: 'd', publishedAt: new Date(), prerequisites: ['a'], related: [], concepts: [] },
  ];
  assert.throws(() => validateRelations(selfRef, [], []), /不能将自身设为前置知识/);

  const badConcept = [
    { slug: 'a', title: 'A', description: 'd', publishedAt: new Date(), prerequisites: [], related: [], concepts: ['不存在的概念'] },
  ];
  const concepts = [{ slug: 'storage', title: '储能系统', description: 'd', domain: 'bridge', aliases: ['储能'] }];
  assert.throws(() => validateRelations(badConcept, [], concepts), /未定义的概念/);
});

test('知识图谱正确识别跨界桥梁概念、局部子图与反向链接语境', () => {
  const posts = [
    {
      data: {
        slug: 'elec-a', title: '电力储能：收益测算', description: 'd1',
        publishedAt: new Date('2026-10-01'), tags: ['电力交易'], series: 'electricity-trading-course', order: 1,
        concepts: ['储能系统'], prerequisites: [], related: [], draft: false,
      },
      body: '本文介绍电力市场中的储能收益。',
    },
    {
      data: {
        slug: 'iot-a', title: '物联网储能案例', description: 'd2',
        publishedAt: new Date('2026-10-02'), tags: ['物联网'], series: 'internet-of-things', order: 1,
        concepts: ['储能'], prerequisites: ['elec-a'], related: [], draft: false,
      },
      body: '现场控制可结合 [[elec-a|收益测算]] 一起理解。',
    },
  ];
  const concepts = [
    { data: { slug: 'energy-storage', title: '储能系统', description: '跨界枢纽', domain: 'electricity', aliases: ['储能'] } },
  ];
  const graph = buildKnowledgeGraph({ posts, series: [], concepts, base: '/' });
  assert.equal(graph.stats.posts, 2);
  assert.equal(graph.stats.concepts, 1);
  assert.equal(graph.stats.bridges, 1);
  const conceptNode = graph.nodes.find((n) => n.id === 'concept:energy-storage');
  assert.equal(conceptNode.domain, 'bridge');

  const local = getLocalGraph(graph, 'post:elec-a', { depth: 1 });
  assert.equal(local.nodes.length, 3);

  const backlinks = getBacklinksWithContext('elec-a', posts);
  assert.equal(backlinks.length, 1);
  assert.equal(backlinks[0].relation, '作为前置知识');
  assert.match(backlinks[0].snippet, /收益测算/);
});
