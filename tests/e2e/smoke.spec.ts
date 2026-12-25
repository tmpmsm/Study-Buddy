import { expect, test, type Page } from '@playwright/test';

// A page counts as read after 1.5s, and a story only once every page has been seen.
const DWELL_MS = 1600;
const LAST_PAGE_MS = 1700;

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('pick a track, read an idea, scroll to the next, open Settings', async ({ page }) => {
  await page.route(/^https:\/\/api\.anthropic\.com\//, (route) => route.abort());

  await page.goto('/');
  await page.getByRole('button', { name: /Psychology/ }).click();
  await expect(page.getByText(/Week 1 · Psychology & self improvement · Night 1\/7/)).toBeVisible();

  const first = page.getByRole('article').first();
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(DWELL_MS);
    await first.getByTestId('tap-next').click();
  }
  await expect(first.getByRole('img', { name: 'Page 4 of 4' })).toBeVisible();
  await page.waitForTimeout(LAST_PAGE_MS);
  await expect(page.getByText(/⭐\s*10/)).toBeVisible(); // proper read scored
  await expectNoHorizontalScroll(page);

  // Next idea: exactly one screenful. A synthetic wheel flings past it, unlike a touch swipe.
  await page.getByRole('feed').evaluate((feed) => feed.scrollBy(0, feed.clientHeight));
  // In viewport, not just visible: off-screen stories are already in the page.
  await expect(page.getByText(/Linked to:/).nth(0)).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: 'test-results/story-iphone.png' });

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Add your Claude key to get new stories.')).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: 'test-results/feed-iphone.png' });
});
