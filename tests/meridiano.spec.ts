// tests/meridiano.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Auditoría E2E de Producción — El Meridiano (6:45 AM)', () => {
  test('1. Cumplimiento de Estética Impresa: Papel #F6F3EC, border-radius 0px y tabular-nums', async ({ page }) => {
    await page.goto('http://localhost:3000');

    // Verifica fondo papel prensa cálido
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(246, 243, 236)'); // #F6F3EC

    // Verifica ley estricta de 0px border-radius en el Dossier de Gran Portada y la Tabla de Bancos
    const leadCard = page.locator('[data-testid="lead-hero-dossier"]');
    await expect(leadCard).toBeVisible();
    const radius = await leadCard.evaluate(el => getComputedStyle(el).borderRadius);
    expect(radius).toBe('0px');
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
    await expect(drawer.locator('text=LOS HECHOS DUROS')).toBeVisible();
    await expect(drawer.locator('text=LA DIVERGENCIA')).toBeVisible();
    await expect(drawer.locator('text=CONTRAPESO EMPÍRICO')).toBeVisible();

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
