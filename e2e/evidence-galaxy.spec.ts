import {test,expect} from '@playwright/test';
test('Evidence Galaxy is an optional route with guided Witness, not a replacement homepage',async ({page})=>{
 await page.goto('/evidence-galaxy.html');
 await expect(page.getByRole('heading',{name:/What the future asks of humans/i})).toBeVisible();
 await page.getByRole('button',{name:/THE SOURCE/i}).click();
 await expect(page.locator('#pool-title')).toHaveText('The Source');
 await expect(page.locator('#pool-link')).toHaveAttribute('href','/living-pools.html#source');
 await page.getByRole('button',{name:'What remains unknown?'}).click();
 await expect(page.locator('#witness-reply')).toContainText('unknown');
 await page.getByRole('button',{name:/Family Room/i}).click();
 await expect(page.locator('#world-link')).toHaveAttribute('href','/project-research.html#family');
 await page.getByRole('button',{name:'Calm map mode'}).click();
 await expect(page.getByRole('button',{name:'Calm map mode'})).toHaveAttribute('aria-pressed','true');
});
test('Evidence Galaxy remains usable at mobile width without horizontal scroll',async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/evidence-galaxy.html');
 await expect(page.getByRole('link',{name:'The Commons'}).first()).toBeVisible();
 await expect(page.locator('[data-world]')).toHaveCount(4);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(392);
});