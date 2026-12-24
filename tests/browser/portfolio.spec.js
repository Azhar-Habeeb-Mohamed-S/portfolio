const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith(".supabase.co")) {
      return route.fulfill({ json: [{ count: 5 }] });
    }
    if (url.hostname !== "127.0.0.1") return route.abort();
    return route.continue();
  });
});

for (const width of [1440, 768, 390]) {
  test(`responsive layout and markerless lists at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/index.html");
    await expect(page.locator(".like-count")).toHaveText("5");
    const layout = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      lists: [...document.querySelectorAll(".info__list")].map((list) => ({
        role: list.getAttribute("role"),
        style: getComputedStyle(list).listStyleType,
        marker: getComputedStyle(list.querySelector("li"), "::marker").content,
      })),
    }));
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth + 1);
    expect(layout.lists.length).toBeGreaterThan(0);
    for (const list of layout.lists) {
      expect(list.role).toBe("list");
      expect(list.style).toBe("none");
      expect(["normal", "none", '""']).toContain(list.marker);
    }
    if (width === 390) {
      const gap = await page.locator(".testimonial").evaluateAll((items) => {
        const first = items[0].getBoundingClientRect();
        return items[1].getBoundingClientRect().top - first.bottom;
      });
      expect(gap).toBe(32);
    }
  });
}

test("uncertain like can be reconciled with the same operation", async ({ page }) => {
  const operations = [];
  let count = 5;
  await page.route("**/rest/v1/**", async (route) => {
    if (!route.request().url().includes("/rpc/")) {
      return route.fulfill({ json: [{ count }] });
    }
    operations.push(route.request().postDataJSON());
    if (operations.length === 1) {
      count = 6;
      return route.abort();
    }
    return route.fulfill({ json: { status: "applied", count } });
  });
  await page.goto("/index.html");
  await expect(page.locator(".like-count")).toHaveText("5");
  await page.locator(".like-button").click();
  await expect(page.locator(".like-status")).toContainText("may have been saved");
  await expect(page.locator(".like-button")).toBeDisabled();
  await page.locator(".like-retry").click();
  await expect(page.locator(".like-count")).toHaveText("6");
  await expect(page.locator(".like-button")).toHaveAttribute("aria-pressed", "true");
  expect(operations[0]).toEqual(operations[1]);
});

test("Pages can check eligibility through the Vercel API", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("https://azhar-habeeb-mohamed-s.github.io/portfolio/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/portfolio/", "/");
    const response = await route.fetch({ url: `http://127.0.0.1:18743${path}` });
    await route.fulfill({ response });
  });
  let requests = 0;
  await page.route("https://portfolio-mu-five-g7pjgnktnh.vercel.app/api/**", async (route) => {
    requests += 1;
    await route.fulfill({
      json: { eligible: true },
      headers: { "Access-Control-Allow-Origin": "https://azhar-habeeb-mohamed-s.github.io" },
    });
  });
  await page.goto("https://azhar-habeeb-mohamed-s.github.io/portfolio/index.html");
  await expect(page.locator("#elevenlabs-footer-link")).toBeVisible();
  expect(requests).toBe(1);
});
