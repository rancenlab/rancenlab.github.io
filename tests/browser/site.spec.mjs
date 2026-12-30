import { test, expect } from "@playwright/test";
import { readContent } from "../../scripts/content-files.mjs";
import { mkdir } from "node:fs/promises";

const base =
  `/${(process.env.BASE_PATH || "").replace(/^\/+|\/+$/g, "")}`.replace(
    /\/$/,
    "",
  );
const target = (route = "") => `${base}/${route}`;

test("首页、导航与移动布局", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(target("studio/"));
  await expect(page.locator("h1")).toContainText("Raycen");
  await expect(page.locator(".station")).toHaveCount(11);
  if (testInfo.project.name === "mobile")
    await expect(page.locator("#canvas-mode")).toHaveText("进入无限画布");
  else
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2,
      ),
    ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await mkdir("artifacts", { recursive: true });
  await page.screenshot({
    path: `artifacts/studio-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("link", { name: "概念", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("核心概念");
  expect(errors).toEqual([]);
});

test("主题支持键盘切换，跨页面与刷新保留选择", async ({ page }, testInfo) => {
  await page.goto(target("studio/"));
  const root = page.locator("html");
  const toggle = page.getByRole("button", { name: "深空主题", exact: true });
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.screenshot({
    path: `artifacts/theme-light-${testInfo.project.name}.png`,
  });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#07080e",
  );
  await page.screenshot({
    path: `artifacts/theme-dark-${testInfo.project.name}.png`,
  });
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("link", { name: "个人主页" })
    .click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.goto(target("posts/power-grid-basics/"));
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".prose")).toHaveCSS("font-size", "18px");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
    "content",
    "light",
  );
});

test("浏览器存储不可用时仍可切换主题", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await page.goto(target("studio/"));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "深空主题", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "深空主题", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});

test("工作台缩放、预览、返回定位与专注模式", async ({ page }, info) => {
  await page.goto(target("studio/"));
  if (info.project.name === "mobile")
    await page.locator("#canvas-mode").click();
  await page.locator("#in").click();
  await expect(page.locator("#reset")).toHaveText("125%");
  await page.locator(".ticket").click();
  await page
    .getByText("阅读全文", { exact: false })
    .filter({ visible: true })
    .click();
  await expect(page.locator(".prose")).toBeVisible();
  await page.locator("#focus").click();
  await expect(page.locator(".series-nav")).toBeHidden();
  await page.locator("#adjust").click();
  await page.locator("#size").press("ArrowRight");
  await page.getByText("完成", { exact: true }).click();
  await expect(page.locator(".prose")).toHaveCSS("font-size", "19px");
  await page.goBack();
  await expect(page.locator("#reset")).toHaveText("125%");
  await page.locator("#fit").click();
  await expect(page.locator("#reset")).toHaveText("100%");
});
test("专题站点与文章预览支持键盘操作", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(target("studio/"));
  await page.locator('[data-open="internet-of-things"]').press("Enter");
  await page.locator("#sheet section:visible button").first().click();
  await expect(page.locator("#sheet section:visible a")).toContainText(
    "阅读全文",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#sheet")).toBeHidden();
});

test("个人主页、手记入口与友好 RSS 订阅页有效", async ({ page, request }) => {
  await page.goto(target("studio/"));
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("link", { name: "个人主页" })
    .click();
  await expect(page).toHaveURL(new RegExp("/about/$"));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Raycen");
  await expect(page.getByText("我的学习方式")).toBeVisible();

  await page.goto(target("studio/"));
  await page.getByRole("link", { name: "列表" }).click();
  await expect(page).toHaveURL(new RegExp("/posts/$"));

  await page.goto(target("subscribe/"));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "保持好奇，也保持连接",
  );
  await expect(page.getByText("订阅知行手记")).toBeVisible();
  await expect(page.locator("#feed-address")).toHaveValue(/rss\.xml/);
  const rss = await request.get(target("rss.xml"));
  expect(rss.ok()).toBe(true);
  expect(rss.headers()["content-type"]).toContain("xml");
  expect(await rss.text()).toContain("<rss");
});

test("系列顺序和上一篇、下一篇保持一致", async ({ page }) => {
  await page.goto(target("series/electricity-trading/"));
  await expect(page.locator(".chapter")).toHaveCount(8);
  await page.locator(".chapter").first().click();
  await expect(page).toHaveURL(new RegExp("/posts/electricity-market-guide/$"));
  await expect(
    page.getByRole("navigation", { name: "系列上下篇" }).getByRole("link"),
  ).toHaveCount(1);
  await page
    .getByRole("navigation", { name: "系列上下篇" })
    .getByRole("link")
    .click();
  await expect(page).toHaveURL(new RegExp("/posts/power-grid-basics/$"));
  await expect(
    page.getByRole("navigation", { name: "系列上下篇" }).getByRole("link"),
  ).toHaveCount(2);
});

test("中文、英文搜索有效，旧测试内容不可检索", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(target("search/"));
  const input = page.getByRole("searchbox");
  await input.fill("kWh");
  await expect(page.locator("#search-status")).toContainText("找到");
  await expect(page.locator("#search-results li").first()).toBeVisible();
  await input.fill("电价");
  await expect(page.locator("#search-results")).toContainText(
    "电价的组成：从交易价格到电费账单",
  );
  await page
    .locator("#search-results a")
    .filter({ hasText: "电价的组成：从交易价格到电费账单" })
    .click();
  await expect(page).toHaveURL(
    new RegExp("/posts/electricity-price-components/$"),
  );
  await page.goto(target("search/"));
  await input.fill('"UNPUBLISHEDCANARYXQZ"');
  await expect(page.locator("#search-status")).toContainText("暂时没有找到");
  await expect(page.locator("#search-results li")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("文章图片与代码可读，窄屏不溢出", async ({ page, context }, testInfo) => {
  await page.goto(target("posts/power-grid-basics/"));
  const images = page.locator(".prose img");
  await expect(images).toHaveCount(3);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0))
      .toBe(true);
    await image.click();
    await expect(page.locator("#zoom img")).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const blocks = page.locator(".prose pre");
  await expect(blocks).toHaveCount(6);
  for (const block of await blocks.all()) {
    const copy = block.getByRole("button", { name: "复制代码" });
    await copy.click();
    await expect(copy).toHaveText("已复制");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      await block.locator("code").textContent(),
    );
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `artifacts/article-${testInfo.project.name}.png`,
    fullPage: false,
  });
  await page.goto(target("posts/electricity-price-components/"));
  await expect(
    page.getByRole("navigation", { name: "系列上下篇" }).getByRole("link"),
  ).toHaveCount(1);
  await expect(page.locator(".prose table")).toHaveCount(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("旧测试内容返回 404，订阅与站点地图只含新专题", async ({ request }) => {
  const removedRoutes = [
    "posts/start-with-markdown/",
    "posts/organize-a-series/",
    "posts/images-and-publishing/",
    "posts/write-a-useful-note/",
    "posts/draft-example/",
    "series/build-a-learning-blog/",
  ];
  for (const route of removedRoutes) {
    const response = await request.get(target(route));
    expect(response.status(), route).toBe(404);
  }
  const rss = await request.get(target("rss.xml"));
  expect(rss.ok()).toBe(true);
  const body = await rss.text();
  expect(body.match(/<item>/g)).toHaveLength(
    (await readContent()).posts.filter((p) => !p.data.draft).length,
  );
  expect(body).toContain("电力交易导读");
  for (const route of removedRoutes) expect(body).not.toContain(route);
  const map = await request.get(target("sitemap-0.xml"));
  expect(map.ok()).toBe(true);
  const sitemap = await map.text();
  for (const route of removedRoutes) expect(sitemap).not.toContain(route);
  expect(sitemap).toContain("/series/electricity-trading/");
});

test("工作台物件、预览返回和用电实验", async ({ page }) => {
  await page.goto(target("studio/"));
  await page.locator(".chip").click();
  const entry = page.locator("#sheet-internet-of-things button").last();
  await entry.click();
  await page.locator("#sheet-back").click();
  await expect(entry).toBeFocused();
  await expect(entry).toBeInViewport();
  await page.keyboard.press("Escape");
  await page.locator(".journal").click();
  await expect(page.locator("#sheet-notes")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-open="lab"]').click();
  await page.locator("#power").press("End");
  await page.locator("#duration").press("End");
  await expect(page.locator("#kwh")).toHaveText("5 kW × 24 h = 120 kWh");
  expect(await page.locator(".plot i").evaluate((el) => el.style.height)).toBe(
    "100%",
  );
});

test("功率章节内嵌用电实验，目录跟随阅读", async ({ page }, info) => {
  await page.goto(target("posts/power-grid-basics/"));
  const demo = page.locator(".prose #energy-demo");
  await expect(demo).toBeVisible();
  await demo.locator("#duration").press("Home");
  await expect(demo.locator("#kwh")).toHaveText("2 kW × 1 h = 2 kWh");
  if (info.project.name === "desktop") {
    await page
      .locator(".prose h2")
      .last()
      .evaluate((h) => h.scrollIntoView({ behavior: "instant" }));
    await expect(page.locator(".toc .reading")).toBeInViewport();
  }
});

test("知识图谱首页、筛选、概念页与文章局部图谱", async ({ page }, info) => {
  await page.goto(target());
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".kg-canvas")).toBeVisible();
  await expect(page.locator("[data-kg-stats]")).toContainText("62");
  await expect(page.locator("[data-kg-stats]")).toContainText("16");
  await page.screenshot({
    path: "artifacts/home-" + info.project.name + ".png",
    fullPage: true,
  });
  await page.locator('[data-graph-action="in"]').click();
  await page.locator('[data-graph-action="reset"]').click();
  await page.locator('[data-kg-filter="bridge"]').click();
  await expect(page.locator('[data-kg-filter="bridge"]')).toHaveClass(/active/);
  await page.locator('[data-kg-filter="all"]').click();
  await page.locator("[data-kg-search]").fill("电网基础");
  await page.locator("[data-kg-search]").press("Enter");
  await expect(page.locator(".kg-inspector")).toBeVisible();
  await expect(page.locator("[data-kg-title]")).toContainText("电网基础");
  await page.locator("[data-kg-open]").click();
  await expect(page).toHaveURL(/power-grid-basics\/$/);
  await expect(page.locator(".local-graph-canvas")).toBeVisible();
  await expect(page.locator(".concept-pill").first()).toBeVisible();
  await page.goto(target("concepts/"));
  await expect(page.locator(".concept-card")).toHaveCount(16);
  await page.locator(".concept-card").first().click();
  await expect(page.locator(".local-graph-canvas")).toBeVisible();
});
