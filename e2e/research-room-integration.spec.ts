import { expect, test } from '@playwright/test';

const rooms = ["methods","research","observatory","observability-garden","lantern-room","lumina_tide_pool_v2","music-hall","family-rooms","recording-hall","witness-arena","ai-section","the-improvisation","writable-wall","operations-window","funding"];

for (const room of rooms) {
  test(`research room ${room} has a working return path`, async ({ page }) => {
    // No external services or writes: this checks room routing and escape paths,
    // not third-party datasets, sound playback or live scientific validity.
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    const response = await page.goto('/' + room + '.html', {waitUntil:'domcontentloaded'});
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/.+/);
    const navigation = page.getByRole('navigation', {name:'Research room return'});
    await expect(navigation).toBeVisible();
    await navigation.getByRole('link', {name:'Return to research rooms'}).click();
    await expect(page.getByRole('heading', {name:'One environment. Three research pools.'})).toBeVisible();
  });
}

test('Writable Wall is a read-only preview', async ({page}) => {
  const writes: string[] = [];
  await page.route('**/*', route => {
    if (!['GET','HEAD','OPTIONS'].includes(route.request().method())) writes.push(route.request().method());
    return new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort();
  });
  await page.goto('/writable-wall.html', {waitUntil:'domcontentloaded'});
  await expect(page.getByRole('button',{name:'Submission disabled'})).toBeDisabled();
  await expect(page.locator('#submitted_by')).toBeDisabled();
  expect(writes).toEqual([]);
});
