// tests/movil.spec.ts — doc 08 §7, test 6, y los gestos básicos en un teléfono con pantalla táctil.
import { test, expect } from '@playwright/test';

test('6. La barra inferior es visible, tiene 5 botones de 54 px y no tapa el final de la página', async ({ page }) => {
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: 'Navegación principal' });
  await expect(bar).toBeVisible();
  const buttons = bar.getByRole('button');
  await expect(buttons).toHaveCount(5);
  for (const b of await buttons.all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(54);

  const clearance = await page.evaluate(async () => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 400));
    const nav = document.querySelector('nav.mobile-bar')!;
    // El último texto visible de la página, no un contenedor con su relleno.
    const walker = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT);
    let last = 0;
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement!;
      if (!walker.currentNode.textContent!.trim() || nav.contains(el) || el.closest('script,style,[role="dialog"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.height && getComputedStyle(el).position !== 'fixed') last = Math.max(last, r.bottom);
    }
    return window.innerHeight - nav.getBoundingClientRect().height - last;
  });
  expect(clearance).toBeGreaterThanOrEqual(0);
});

for (const path of ['/', '/buscar?q=inflaci%C3%B3n', '/seccion/economia', '/normas', '/en-vivo']) {
  test(`8. Sin desbordamiento horizontal ni campos que hagan zoom: ${path}`, async ({ page }) => {
    await page.goto(path);
    const report = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      smallInputs: [...document.querySelectorAll('input, select, textarea')].filter((el) => el.getBoundingClientRect().height > 0 && parseFloat(getComputedStyle(el).fontSize) < 16).length,
    }));
    expect(report).toEqual({ overflow: 0, smallInputs: 0 });
  });
}

test('9. Una nota se abre al tocarla y se cierra sin perder el lugar', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('[data-testid="dossier-card"]').first();
  await card.scrollIntoViewIfNeeded();
  await card.tap();
  const drawer = page.locator('[data-testid="semaform-drawer"]');
  await expect(drawer.locator('section[aria-label="La nota completa"]')).toBeVisible();
  await page.goBack();
  await expect(drawer).toBeHidden();
});
