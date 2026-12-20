import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test.describe('Tool selection', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('clicking the canvas blurs a dynamically added spin input', async ({ page }) => {
    await page.locator('.svg_editor').evaluate((editor) => {
      const spinInput = document.createElement('se-spin-input')
      spinInput.id = 'late-spin-input'
      editor.append(spinInput)
    })

    const input = page.locator('#late-spin-input').locator('input')
    await input.focus()
    await expect(input).toBeFocused()
    await page.locator('#svgcanvas').dispatchEvent('mousedown')
    await expect(input).not.toBeFocused()
  })

  test('rectangle tool toggles pressed state', async ({ page }) => {
    const rectTool = page.locator('#tools_rect')
    await expect(rectTool).not.toHaveAttribute('pressed', /./)
    await rectTool.click()
    await expect(rectTool).toHaveAttribute('pressed', /./)
  })
})
