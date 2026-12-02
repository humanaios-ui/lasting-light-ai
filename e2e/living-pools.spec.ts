import { test, expect } from '@playwright/test';

test('Witness homepage leads to Living Pools and source-linked research', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Living Pools', exact: true }).first().click();
  await expect(page).toHaveURL(/\/living-pools\.html$/);
  await expect(page.getByRole('heading', { name: /Science in progress/ })).toBeVisible();
  for (const id of ['source','luminarium','commons','corrections'])
    await expect(page.locator('#'+id)).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Apart feedback and research workstream/ })).toHaveCount(1);
  await page.getByRole('link', { name: 'ACAT scientific foundation' }).click();
  await expect(page).toHaveURL(/\/research\.html$/);
});

test('mobile Living Pools preserves independent prototypes and readable evidence', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/living-pools.html');
  await expect(page.getByRole('heading', { name: /The research does not end at publication/ })).toBeVisible();
  await expect(page.getByText('UNVERIFIED CORRECTION')).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  const width=await page.evaluate(()=>document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(392);
  await expect(page.getByRole('link', { name: 'FLTA project' })).toHaveAttribute('href','https://github.com/humanaios-ui/findlocaltattooartists');
});

test('four research testbeds are visible without private product access', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await page.goto('/living-pools.html');
  await page.getByRole('link', { name: /See how INTENT-OS, FLTA, LLAI and the Family Room/ }).click();
  await expect(page).toHaveURL(/\/project-research\.html$/);
  for (const id of ['intent-os','flta','family','llai']) await expect(page.locator('#'+id)).toBeVisible();
  await expect(page.getByText('NOT TESTED jointly.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How all four enter the Living Pools' })).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(392);
});
