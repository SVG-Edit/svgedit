import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test('an extension can add a command after startup without replacing the built-in commands', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => {
    window.runs = 0
    window.svgEditor.addContextMenuItem({
      id: 'inspect-drawing',
      label: 'Inspect <svg>',
      action () { window.runs++ }
    })
    window.svgEditor.addContextMenuItem({ id: 'extra', label: 'More', action () {} })
  })
  const paper = page.locator('#svgroot')
  await paper.click({ position: { x: 200, y: 200 }, button: 'right' })
  const item = page.locator('#cmenu_canvas a[href="#inspect-drawing"]')
  await expect(item).toHaveText('Inspect <svg>')
  await item.click()
  await expect(page.locator('#cmenu_canvas')).toBeHidden()
  expect(await page.evaluate(() => window.runs)).toBe(1)
  await paper.click({ position: { x: 200, y: 200 }, button: 'right' })
  await expect(page.locator('#se-copy')).toBeVisible()
  await expect(item).toHaveCount(1)
})
