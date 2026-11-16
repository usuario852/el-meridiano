import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/brand/logo.svg', 'utf8');
const b = await chromium.launch();
const out = [['public/brand/icon-512.png', 512], ['public/brand/icon-192.png', 192], ['src/app/apple-icon.png', 180], ['public/brand/icon-maskable-512.png', 512]];
for (const [file, size] of out) {
  const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await p.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await p.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } });
  await p.close();
}
await b.close(); console.log('ok');
