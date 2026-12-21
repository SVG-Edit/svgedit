import { test, expect } from './fixtures.js'

test.use({ locale: 'en-US' })

test('Hindi clipboard choices resolve conflicting SVG definitions', async ({ page }) => {
  await page.addInitScript(() => {
    document.cookie = 'svgeditstore=prefsOnly'
    localStorage.setItem('svg-edit-lang', 'hi')
  })
  await page.goto('/index.html')
  await expect(page.locator('#svgroot')).toBeVisible()
  expect(await page.evaluate(() => window.svgEditor.i18next.language)).toBe('hi')

  for (const [label, action] of [
    ['मौजूदा का उपयोग करें', 'use-existing'],
    ['मौजूदा को बदलें', 'replace-existing'],
    ['दोनों रखें', 'keep-both']
  ]) {
    const result = page.evaluate(() => window.svgEditor.resolveClipboardConflicts(window, { conflicts: ['gradient1'] }))
    await expect(page.getByText(/gradient1/)).toBeVisible()
    await page.getByText(label, { exact: true }).click()
    expect(await result).toBe(action)
  }
})
