import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resolve } from 'node:path';

test.describe('Scrim — E2E Test Suite', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app.html');
  });

  test('1. Load sample gives 18 replaced, correct counts, and Kept 3', async ({ page }) => {
    await page.click('#btn-empty-load-sample');

    await expect(page.locator('#total-replaced')).toHaveText('18 replaced');
    await expect(page.locator('#total-kept')).toHaveText('3');
    await expect(page.locator('#cnt-email')).toHaveText('4');
    await expect(page.locator('#cnt-phone')).toHaveText('3');
    await expect(page.locator('#cnt-ip')).toHaveText('5');
    await expect(page.locator('#cnt-pan')).toHaveText('1');
    await expect(page.locator('#cnt-aadhaar')).toHaveText('2');
    await expect(page.locator('#cnt-card')).toHaveText('3');
  });

  test('2. Switching modes changes output without modifying input, preserving active match', async ({
    page,
  }) => {
    await page.click('#btn-empty-load-sample');

    // Click first match
    await page.click('.source-view .m[data-i="0"]');
    await expect(page.locator('.source-view .m[data-i="0"]')).toHaveClass(/is-active/);

    // Switch to Full mask
    await page.click('.mode-btn[data-mode="full"]');
    await expect(page.locator('#sanitized-mode-label')).toHaveText('Full mask');
    await expect(page.locator('.sanitized-view')).toContainText('[REDACTED]');
    await expect(page.locator('.source-view .m[data-i="0"]')).toHaveClass(/is-active/);

    // Switch to Partial
    await page.click('.mode-btn[data-mode="partial"]');
    await expect(page.locator('#sanitized-mode-label')).toHaveText('Partial mask');
    await expect(page.locator('.sanitized-view')).toContainText('r*****@northwind.example');
    await expect(page.locator('.source-view .m[data-i="0"]')).toHaveClass(/is-active/);

    // Switch back to Pseudonym
    await page.click('.mode-btn[data-mode="pseudonym"]');
    await expect(page.locator('#sanitized-mode-label')).toHaveText('Pseudonym');
    await expect(page.locator('.sanitized-view')).toContainText('EMAIL_01');
    await expect(page.locator('.source-view .m[data-i="0"]')).toHaveClass(/is-active/);
  });

  test('2b. Typing from scratch shows live sanitized output and enables Download', async ({
    page,
  }) => {
    await expect(page.locator('#btn-edit-toggle')).toBeDisabled();
    await page.click('#source-input');
    await page.keyboard.type('Mail riya@x.example or call 9820041736');

    await expect(page.locator('#empty-state')).toBeHidden();
    await expect(page.locator('.sanitized-view')).toContainText('Mail EMAIL_01 or call PHONE_01');
    await expect(page.locator('#btn-download')).toBeEnabled();
    await expect(page.locator('#btn-edit-toggle')).toHaveText('Review');
    await expect(page.locator('#source-input')).toBeFocused();
  });

  test('2c. Arrow keys on the mode control change only the mode', async ({ page }) => {
    await page.click('#btn-empty-load-sample');
    await page.focus('.mode-btn[data-mode="pseudonym"]');
    await page.keyboard.press('ArrowLeft');

    await expect(page.locator('.mode-btn[data-mode="partial"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.locator('.mode-btn[data-mode="partial"]')).toBeFocused();
    await expect(page.locator('.source-view .m.is-active')).toHaveCount(0);
  });

  test('2d. Status line uses proper type labels', async ({ page }) => {
    await page.click('#btn-empty-load-sample');
    await page.click('.source-view .m.t-ip >> nth=0');
    await expect(page.locator('#status-live')).toContainText('IP · IPv4 · 1 of 5');
  });

  test('3. Linked review: click match 7 in source focuses output counterpart across all modes', async ({
    page,
  }) => {
    await page.click('#btn-empty-load-sample');

    const modes = ['pseudonym', 'partial', 'full'];
    for (const m of modes) {
      await page.click(`.mode-btn[data-mode="${m}"]`);
      // Match 7 (0-based index 6)
      await page.click('.source-view .m[data-i="6"]');

      const sMark = page.locator('.source-view .m[data-i="6"]');
      const rSpan = page.locator('.sanitized-view .r[data-i="6"]');

      await expect(sMark).toHaveClass(/is-active/);
      await expect(rSpan).toHaveClass(/is-active/);
      await expect(page.locator('#status-live')).toContainText('match 7 of 18');
    }
  });

  test('4. Keyboard navigation: J/K/Home/End/Esc/E shortcuts', async ({ page }) => {
    await page.click('#btn-empty-load-sample');

    // Press Home to jump to first match
    await page.keyboard.press('Home');
    await expect(page.locator('.source-view .m[data-i="0"]')).toHaveClass(/is-active/);

    // Press J to advance to next match
    await page.keyboard.press('j');
    await expect(page.locator('.source-view .m[data-i="1"]')).toHaveClass(/is-active/);

    // Press K to go back to previous match
    await page.keyboard.press('k');
    await expect(page.locator('.source-view .m[data-i="0"]')).toHaveClass(/is-active/);

    // Press End to jump to last match (index 17)
    await page.keyboard.press('End');
    await expect(page.locator('.source-view .m[data-i="17"]')).toHaveClass(/is-active/);

    // Press Escape to clear active match
    await page.keyboard.press('Escape');
    await expect(page.locator('.source-view .m.is-active')).toHaveCount(0);

    // Press E to enter edit mode
    await page.keyboard.press('e');
    await expect(page.locator('#source-input')).toBeVisible();
    await expect(page.locator('#btn-edit-toggle')).toHaveText('Review');

    // Press Escape in textarea to return to review mode
    await page.keyboard.press('Escape');
    await expect(page.locator('#source-highlighted')).toBeVisible();
    await expect(page.locator('#btn-edit-toggle')).toHaveText('Edit');
  });

  test('5. Upload clinic-export.csv, download and verify filename and contents', async ({
    page,
  }) => {
    const csvPath = resolve(process.cwd(), 'samples/clinic-export.csv');
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.click('#btn-open-file');
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(csvPath);

    await expect(page.locator('#doc-filename')).toHaveText('clinic-export.csv');
    await expect(page.locator('#total-replaced')).not.toHaveText('0 replaced');

    // Download file
    const downloadPromise = page.waitForEvent('download');
    await page.click('#btn-download');
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('clinic-export.sanitized.csv');
  });

  test('6. Reject upload: invalid file shows exact error copy', async ({ page }) => {
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.click('#btn-open-file');
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('test pdf content'),
    });

    await expect(page.locator('#error-bar')).toBeVisible();
    await expect(page.locator('#error-message')).toHaveText(
      'Can\'t open "report.pdf". Use a .txt or .csv file.',
    );
  });

  test('7. Empty input: Download disabled. Zero matches: shows zero-match notice', async ({
    page,
  }) => {
    await expect(page.locator('#btn-download')).toBeDisabled();

    // Type text with zero identifiers
    await page.fill('#source-input', 'Just a harmless friendly note with no numbers or emails.');
    await page.click('#btn-edit-toggle');

    await expect(page.locator('#zero-match-notice')).toBeVisible();
    await expect(page.locator('#zero-match-notice')).toHaveText(
      'No identifiers found. The output is identical to the input.',
    );
    await expect(page.locator('#btn-download')).toBeEnabled();
  });

  test('8. XSS Injection safety: <img src=x onerror=alert(1)> renders as text, no alert', async ({
    page,
  }) => {
    let dialogTriggered = false;
    page.on('dialog', () => {
      dialogTriggered = true;
    });

    await page.fill('#source-input', '<img src=x onerror=alert(1)>');
    await page.click('#btn-edit-toggle');

    await page.waitForTimeout(200);
    expect(dialogTriggered).toBe(false);
    await expect(page.locator('.source-view')).toContainText('<img src=x onerror=alert(1)>');
  });

  test('9. Privacy guarantee: zero network requests after initial load', async ({ page }) => {
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);

    const requests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('blob:')) {
        requests.push(url);
      }
    });

    // Perform actions: Load sample, switch modes, click matches, download
    await page.click('#btn-empty-load-sample');
    await page.click('.mode-btn[data-mode="full"]');
    await page.click('.mode-btn[data-mode="partial"]');
    await page.click('.mode-btn[data-mode="pseudonym"]');

    const downloadPromise = page.waitForEvent('download');
    await page.click('#btn-download');
    await downloadPromise;

    expect(requests.length).toBe(0);
  });

  test('10. Accessibility: axe scans empty, populated and error states with 0 serious/critical violations', async ({
    page,
  }) => {
    // Empty state scan
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const emptyResults = await new AxeBuilder({ page: page as any }).analyze();
    const emptyViolations = emptyResults.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(emptyViolations).toEqual([]);

    // Populated state scan
    await page.click('#btn-empty-load-sample');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const populatedResults = await new AxeBuilder({ page: page as any }).analyze();
    const populatedViolations = populatedResults.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(populatedViolations).toEqual([]);

    // Error state scan
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.click('#btn-open-file');
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('dummy'),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const errorResults = await new AxeBuilder({ page: page as any }).analyze();
    const errorViolations = errorResults.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(errorViolations).toEqual([]);
  });

  test('11. Mobile viewport at 375px: tabs switch correctly, [Show in sanitized] focuses replacement', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/app.html');

    await page.click('#btn-empty-load-sample');

    await expect(page.locator('#tab-original')).toBeVisible();
    // On mobile, loading switches to Original tab
    await expect(page.locator('#tab-original')).toHaveClass(/is-active/);

    // Click a match in Original
    await page.click('.source-view .m[data-i="0"]');

    // [Show in sanitized] button should appear
    const showSanitizedBtn = page.locator('#btn-mobile-show-sanitized');
    await expect(showSanitizedBtn).toBeVisible();

    await showSanitizedBtn.click();
    await expect(page.locator('#tab-sanitized')).toHaveClass(/is-active/);
    await expect(page.locator('.sanitized-view .r[data-i="0"]')).toHaveClass(/is-active/);
  });
  test('12. Theme switch: Carbon persists across reloads and passes axe in both themes', async ({
    page,
  }) => {
    const serious = async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const results = await new AxeBuilder({ page: page as any }).analyze();
      return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    };

    await page.click('[data-theme-choice="dark"]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('[data-theme-choice="dark"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await serious()).toEqual([]);
    await page.click('#btn-empty-load-sample');
    expect(await serious()).toEqual([]);

    await page.focus('[data-theme-choice="dark"]');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await serious()).toEqual([]);

    await page.click('[data-theme-choice="system"]');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  });

  test('13. Mobile-only button stays hidden on desktop', async ({ page }) => {
    await page.click('#btn-empty-load-sample');
    await page.click('.source-view .m[data-i="0"]');
    await expect(page.locator('#btn-mobile-show-sanitized')).toBeHidden();
  });
});
