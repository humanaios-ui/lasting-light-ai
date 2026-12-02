import { expect, test } from '@playwright/test';

test('homepage connects public Living Room, original family reader, INTENT-OS map and FLTA without external calls', async ({page}) => {
  const writes: string[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['GET','HEAD','OPTIONS'].includes(route.request().method())) writes.push(route.request().method());
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  await page.goto('/',{waitUntil:'domcontentloaded'});
  const doors=page.getByRole('navigation',{name:'Connected projects'});
  await expect(doors.getByRole('link')).toHaveCount(4);
  await doors.getByRole('link',{name:/Family Living Room/}).click();
  await expect(page.getByRole('heading',{name:/History has many witnesses/i})).toBeVisible();
  await expect(page.locator('#history-grid .history-card')).toHaveCount(12);
  await expect(page.locator('#native-treaty-grid .history-card')).toHaveCount(12);
  await page.locator('a[href="/family-story/index.html"]').first().click();
  await expect(page.locator('#pdfInput')).toHaveCount(1);
  await expect(page.locator('#contributionForm')).toHaveCount(1);
  expect(writes).toEqual([]);
});

test('INTENT-OS and FLTA doors remain public information, not authenticated applications',async ({page})=>{
  await page.route('**/*', route => {
    const h=new URL(route.request().url()).hostname;
    return h==='127.0.0.1'||h==='localhost'?route.continue():route.abort();
  });
  await page.goto('/');
  const doors=page.getByRole('navigation',{name:'Connected projects'});
  await doors.getByRole('link',{name:/INTENT-OS and Resource Miner/}).click();
  await expect(page).toHaveURL(/ecosystem\.html$/);
  await page.goto('/flta.html');
  await expect(page.getByRole('heading',{name:/Find Local Tattoo Artists/i})).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  await page.goto('/family-rooms.html');
  await expect(page).toHaveTitle(/Family Rooms/i);
});
