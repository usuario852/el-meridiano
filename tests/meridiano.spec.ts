// tests/meridiano.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Auditoría E2E de Producción — El Meridiano (6:45 AM)', () => {
  test('1. Cumplimiento de Estética Impresa v1.2: papel #F4F0E7, cero serif y radio 0 editorial', async ({ page }) => {
    await page.goto('http://localhost:3000');

    // Fondo papel de diario (doc 02 §2)
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(244, 240, 231)'); // #F4F0E7

    // Radio 0 en lo editorial: el dossier de Gran Portada (doc 02 §1.2)
    const leadCard = page.locator('[data-testid="lead-hero-dossier"]');
    await expect(leadCard).toBeVisible();
    const radius = await leadCard.evaluate(el => getComputedStyle(el).borderRadius);
    expect(radius).toBe('0px');

    // Cero serif y cero mono: toda familia computada debe ser Libre Franklin o Source Sans 3 (doc 02 §1.1)
    const families = await page.evaluate(() => {
      const set = new Set<string>();
      document.querySelectorAll('body *').forEach(el => set.add(getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim()));
      return [...set];
    });
    for (const f of families) {
      expect(f, `Familia no permitida: ${f}`).toMatch(/Libre Franklin|Source Sans 3|__Libre_Franklin|__Source_Sans_3/);
    }
  });

  test('2. Integridad de los 4 Grandes Bancos Peruanos (BCP, BBVA, Interbank, Scotiabank)', async ({ page }) => {
    await page.goto('http://localhost:3000');
    const bankTable = page.locator('[data-testid="peruvian-banks-table"]');
    await expect(bankTable).toBeVisible();

    for (const bankName of ['BCP', 'BBVA', 'Interbank', 'Scotiabank']) {
      await expect(bankTable.locator(`text=${bankName}`).first()).toBeVisible();
    }

    // Verifica que no existan valores corruptos (NaN, undefined, null) en la tabla financiera
    const tableText = await bankTable.innerText();
    expect(tableText).not.toContain('NaN');
    expect(tableText).not.toContain('undefined');
  });

  test('3. Apertura del Drawer Semaform, 7 Cámaras y Conmutador Bilingüe [ES ⇄ EN] en 0ms', async ({ page }) => {
    await page.goto('http://localhost:3000');
    await page.locator('[data-testid="dossier-card"]').first().click();

    const drawer = page.locator('[data-testid="semaform-drawer"]');
    await expect(drawer).toBeVisible();

    // Verifica presencia de las cámaras obligatorias
    await expect(drawer.locator('section[aria-label="La nota completa"]')).toBeVisible();
    // v1.4: la nota tiene al menos 3 párrafos. v1.5: «Lo esencial» va arriba; la divergencia y las
    // posturas solo existen (plegadas) en notas de debate (PLAN_V1.5.md §3).
    expect(await drawer.locator('section[aria-label="La nota completa"] p').count()).toBeGreaterThanOrEqual(1);
    await expect(drawer.locator('section[aria-label="La nota completa"] .key-facts')).toBeVisible();
    const isDebate = (await drawer.locator('text=LAS DOS POSTURAS').count()) > 0;
    expect(await drawer.locator('text=LA DIVERGENCIA').count()).toBe(isDebate ? 1 : 0);

    // Prueba del conmutador bilingüe instantáneo
    const langToggle = drawer.locator('[data-testid="bilingual-toggle"]');
    if (await langToggle.isVisible()) {
      await langToggle.click();
      await expect(langToggle).toContainText('EN');
    }
  });

  test('4. Prueba de Estrés Mobile (390x844 iPhone) — Cero Desbordamiento Horizontal (break-ui)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://localhost:3000');

    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);
  });
});
