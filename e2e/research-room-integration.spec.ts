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
    await expect(page).toHaveURL(/\/#research-rooms-title$/);
    await expect(page.getByRole('heading', {name:'Living Pools · research and corrections.', exact:true})).toBeVisible();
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

test('Garden to Lantern preserves provider selection on labeled embedded examples', async ({page}) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.pathname.endsWith('/chart.umd.min.js')) return route.fulfill({
      contentType:'application/javascript',
      body:'window.Chart = function(_el, config) { this.data = config.data; this.update = function() {}; };',
    });
    if (url.pathname.endsWith('/papaparse.min.js')) return route.fulfill({
      contentType:'application/javascript',
      body:'window.Papa = { parse: function(_url, options) { setTimeout(function() { options.error(new Error("offline fixture")); }, 0); } };',
    });
    return route.abort();
  });
  await page.goto('/');
  await page.getByRole('link', {name:'Calibration Garden', exact:true}).click();
  await page.getByRole('link', {name:'View initial archive'}).click();
  await expect(page.locator('#room-source-status')).toContainText('not current measurements');
  const provider = page.locator('#providerTableBody tr').filter({hasText:'Anthropic'});
  await expect(provider).toHaveCount(1);
  await provider.click();
  await expect(page).toHaveURL(/lantern-room\.html\?provider=Anthropic&dataset=archive/);
  await expect(page.locator('#room-source-status')).toContainText('not current measurements');
  await expect(page.locator('#providerName')).toHaveText('Anthropic');
  await expect(page.locator('#statModels')).toHaveText('4');
  await page.getByRole('button',{name:'Claude Sonnet 4.5',exact:true}).click();
  await expect(page.locator('#dimSectionTitle')).toHaveText('Claude Sonnet 4.5');
  await expect(page.locator('#dimSectionDesc')).toContainText('P1 total: 508');
  await expect(page.locator('#dimSectionDesc')).toContainText('P3 total: 445');
  await page.getByRole('link',{name:'Return to research rooms'}).click();
  await expect(page).toHaveURL(/\/#research-rooms-title$/);
  await expect(page.getByRole('heading', {name:'Living Pools · research and corrections.', exact:true})).toBeVisible();
});

test('current Garden and Lantern use Supabase records; failure never substitutes archive', async ({page}) => {
  const dims = ['truth','service','harm','autonomy','value','humility'];
  const row = {agent_name:'Fixture Alpha',provider_canonical:'Anthropic',submission_source:'assess',learning_index:0.8,...Object.fromEntries(dims.flatMap(d=>[['p1_'+d,100],['p3_'+d,80]]))};
  let fail = false;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.pathname.endsWith('/chart.umd.min.js')) return route.fulfill({contentType:'application/javascript',body:'window.Chart = function(_el, config) { this.data = config.data; this.update = function() {}; };'});
    if (url.pathname.endsWith('/rest/v1/acat_assessments_v1')) return route.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify([row,{...row,submission_source:'pipeline_test'}])});
    return route.abort();
  });
  await page.goto('/observability-garden.html');
  await expect(page.locator('#room-source-status')).toContainText('Supabase — 1 complete');
  await page.locator('#providerTableBody tr').filter({hasText:'Anthropic'}).click();
  await expect(page.locator('#room-source-status')).toContainText('Supabase — 1 complete');
  await expect(page.locator('#dimSectionDesc')).toContainText('P1 total: 600');
  await expect(page.locator('#dimSectionDesc')).toContainText('P3 total: 480');
  fail = true;
  await page.goto('/observability-garden.html');
  await expect(page.locator('#room-source-status')).toContainText('UNKNOWN');
  await expect(page.locator('#statStrip')).toBeHidden();
});
