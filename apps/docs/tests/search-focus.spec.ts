import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test(`Search dismissal returns focus to the keyboard opener at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('./');
    const home = page.url();
    const trigger = page.getByRole('button', { name: 'Search', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Search Mimlet documentation' });
    const input = dialog.getByRole('searchbox');
    await trigger.focus();
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.keyboard.press('Enter');
      await expect(input).toBeFocused();
      await input.fill('buildOnly');
      await expect(dialog.getByRole('option').first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }

    // Explicit cancellation is different on mobile (its back button) and desktop.
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    if (width === 390) {
      await input.fill('buildOnly');
      await expect(dialog.getByRole('option').first()).toBeVisible();
      const close = dialog.getByRole('button', { name: 'Close search' });
      await close.focus();
      await page.keyboard.press('Enter');
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
      await expect(page).toHaveURL(home);
      await page.keyboard.press('Enter');
      await expect(input).toBeFocused();
      await close.click();
    } else {
      await dialog.locator('.backdrop').click({ position: { x: 5, y: 5 } });
    }
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
  });
}

test('keyboard shortcut restores the previous focus, not the Search button', async ({ page }) => {
  await page.goto('./');
  const link = page.getByRole('link', { name: 'Meet Mimlet' }).first();
  const dialog = page.getByRole('dialog', { name: 'Search Mimlet documentation' });
  const input = dialog.getByRole('searchbox');
  for (const key of ['/', 'Control+k']) {
    await link.focus();
    await page.keyboard.press(key);
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(link).toBeFocused();
  }
});

test('following a result does not restore focus to the old Search opener', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Search', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Search Mimlet documentation' });
  const input = dialog.getByRole('searchbox');
  const selected = dialog.getByRole('option', { selected: true });
  for (const action of ['keyboard', 'click'] as const) {
    await page.goto('./');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    await input.fill('buildOnly');
    await expect(selected).toBeVisible();
    if (action === 'keyboard') {
      await page.keyboard.press('ArrowDown');
    }
    const target = await selected.getAttribute('href');
    if (!target) {
      throw new Error('Search result is missing its destination');
    }
    if (action === 'keyboard') {
      await page.keyboard.press('Enter');
    } else {
      await selected.click();
    }
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(new URL(target, page.url()).href);
    // Wait for the browser's focus-return frame and native route navigation.
    await page.evaluate(() => new Promise(globalThis.requestAnimationFrame));
    await expect(trigger).not.toBeFocused();
  }
});

test('same-page result navigation does not restore the Search opener', async ({ page }) => {
  await page.goto('guide/correlated-scenarios.html');
  const trigger = page.getByRole('button', { name: 'Search', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Search Mimlet documentation' });
  const input = dialog.getByRole('searchbox');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await input.fill('buildOnly');
  const result = dialog.getByRole('option').filter({ hasText: 'Build only the outputs' }).first();
  await expect(result).toBeVisible();
  const target = await result.getAttribute('href');
  if (!target) {
    throw new Error('Search result is missing its destination');
  }
  expect(new URL(target, page.url()).pathname).toBe(new URL(page.url()).pathname);
  await result.click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(new URL(target, page.url()).href);
  await page.evaluate(() => new Promise(globalThis.requestAnimationFrame));
  await expect(trigger).not.toBeFocused();
});
