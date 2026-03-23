import { expect, test } from '@playwright/test'

test('renders the live analyst workstation surfaces', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Theater pressure')
  await expect(page.locator('.readiness-bar')).toBeVisible()
  await expect(page.locator('.flash-feed')).toBeVisible()
  await expect(page.locator('.map-panel')).toBeVisible()
  await expect(page.locator('.operations-board')).toBeVisible()
  await expect(page.locator('.activity-matrix')).toBeVisible()

  const firstWatchItem = page.locator('.watch-item').first()
  await expect(firstWatchItem).toBeVisible()
  await firstWatchItem.click()

  await expect(page.locator('.evidence-panel')).toBeVisible()
  await expect(page.locator('.matrix-bucket').first()).toBeVisible()
})
