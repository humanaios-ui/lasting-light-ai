// FDS: F3-Component | Purpose: optional PNG render of the observatory SVG for visual verification (uses existing @playwright/test) | Status: E0 DRAFT
// Not part of the pipeline; output is not committed. Usage: node scripts/observatory-png.mjs <svg> <png> [width]
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const [svgPath, pngPath, width = '1600'] = process.argv.slice(2);
const svg = readFileSync(svgPath, 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(width), height: 900 } });
await page.setContent(`<body style="margin:0">${svg.replace(/^<\?xml[^>]*\?>/, '')}</body>`);
await page.screenshot({ path: pngPath, fullPage: true });
await browser.close();
