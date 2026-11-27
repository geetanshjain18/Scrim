import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Scrim — landing page', () => {
  test('L1. Hero, primary CTA and every section render', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText("See what's hidden");
    const cta = page.locator('#hero-cta');
    await expect(cta).toHaveAttribute('href', './app.html');
    for (const id of ['how', 'try', 'checks', 'privacy', 'google', 'faq']) {
      await expect(page.locator(`#${id}`)).toBeAttached();
    }
  });

  test('L2. Live demo runs the real engine on typed text', async ({ page }) => {
    await page.goto('/');
    const input = page.locator('#demo-input');
    await input.fill('Write to riya@x.example or call 9820041736. Ref 1234 5678 9012 3456.');
    const output = page.locator('#demo-output');
    await expect(output).toContainText('EMAIL_01');
    await expect(output).toContainText('PHONE_01');
    await expect(output).toContainText('1234 5678 9012 3456');
    await expect(page.locator('#demo-meta')).toHaveText('2 replaced · 1 kept');

    await page.click('[data-demo-mode="full"]');
    await expect(output).toContainText('[REDACTED]');
  });

  test('L3. CTA transition lands in the workspace', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.click('#hero-cta');
    await page.waitForURL('**/app.html', { timeout: 10_000 });
    await expect(page.locator('#btn-empty-load-sample')).toBeVisible();
  });

  test('L4. Reduced motion: CTA navigates straight to the workspace', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.click('#hero-cta');
    await page.waitForURL('**/app.html', { timeout: 5_000 });
  });

  test('L5. No network requests after load, including the 3D stage and demo', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const requests: string[] = [];
    page.on('request', (req) => {
      if (!req.url().startsWith('blob:') && !req.url().startsWith('data:'))
        requests.push(req.url());
    });
    await page.mouse.move(900, 400);
    await page.mouse.move(1000, 350);
    await page.locator('#demo-input').fill('Mail riya@x.example now');
    await page.click('[data-demo-mode="partial"]');
    await page.waitForTimeout(500);
    expect(requests).toEqual([]);
  });

  test('L6. Accessibility: axe finds no serious issues in either theme', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.goto('/');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const results = await new AxeBuilder({ page: page as any }).analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(serious, `${scheme} theme`).toEqual([]);
    }
  });

  test('L7. Without WebGL the static poster stays and the page still works', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      // @ts-expect-error narrowing the overloads is not useful in a test shim
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (type === 'webgl' || type === 'webgl2') return null;
        return original.call(this, type, ...rest);
      };
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.stage-fallback')).toBeVisible();
    await expect(page.locator('.stage')).not.toHaveClass(/is-live/);
    await page.click('#hero-cta');
    await page.waitForURL('**/app.html', { timeout: 10_000 });
  });
});
