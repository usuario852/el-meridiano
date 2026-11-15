// Uso: node .shot.mjs <outDir> <nombre> <ruta> <ancho> [selector] [alto]
import { chromium } from '@playwright/test';
const [, , out, name, route, width, selector, height] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: Number(width), height: Number(height || 900) } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await p.goto(`http://localhost:3000${route}`, { waitUntil: 'networkidle', timeout: 120000 });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(500);
if (selector && selector !== '-') await p.locator(selector).first().screenshot({ path: `${out}/${name}.png` });
else await p.screenshot({ path: `${out}/${name}.png` });
const fams = await p.evaluate(() => [...new Set([...document.querySelectorAll('body *')].map((el) => getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim()))]);
console.log(name, 'fonts', JSON.stringify(fams), 'overflowX', await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), 'errors', JSON.stringify(errors.slice(0, 3)));
await b.close();
