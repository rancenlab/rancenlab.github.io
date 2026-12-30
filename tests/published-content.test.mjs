import test from 'node:test';
import assert from 'node:assert/strict';
import { readContent } from '../scripts/content-files.mjs';

const removedSlugs = [
  'start-with-markdown',
  'organize-a-series',
  'images-and-publishing',
  'write-a-useful-note',
  'draft-example',
  'build-a-learning-blog',
];

test('全站两大核心系列顺序完整，旧示例内容和非法语法已清理', async () => {
  const { posts, series, concepts } = await readContent();
  assert.ok(series.some((item) => item.data.slug === 'electricity-trading-course'));
  assert.ok(series.some((item) => item.data.slug === 'internet-of-things'));
  assert.ok(concepts.length >= 16);

  const power = posts
    .filter((post) => post.data.series === 'electricity-trading-course')
    .sort((a, b) => a.data.order - b.data.order);
  assert.equal(power.length, 28);
  assert.equal(power[0].data.slug, 'power-grid-basics');
  assert.equal(power[1].data.slug, 'china-electricity-reform');

  const iot = posts
    .filter((post) => post.data.series === 'internet-of-things')
    .sort((a, b) => a.data.order - b.data.order);
  assert.equal(iot.length, 23);
  assert.equal(iot[0].data.slug, 'what-is-iot');

  for (const entry of [...posts, ...series]) {
    assert.ok(!removedSlugs.includes(entry.data.slug));
    for (const slug of removedSlugs) assert.ok(!entry.body.includes(slug), `${entry.data.slug} 引用了旧内容 ${slug}`);
    assert.doesNotMatch(entry.body, /!\[\[|\[TOC\]|```mermaid|file:\/\/|\/Users\//);
  }
});
