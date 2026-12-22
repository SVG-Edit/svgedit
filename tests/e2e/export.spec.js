import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Export', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('export button visible in menu', async ({ page }) => {
    await openMainMenu(page)
    await expect(page.locator('#tool_export')).toBeVisible()
  })

  test('saving keeps nested SVG artwork in a referenced symbol', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
      <defs>
        <symbol id="tile">
          <svg width="72" height="44"><rect width="72" height="44" fill="red"/></svg>
        </symbol>
        <svg id="unused"><rect width="12" height="12"/></svg>
      </defs>
      <use id="copy" x="28" y="38" href="#tile"/>
    </svg>`)

    const bounds = () => page.locator('#svgcontent #copy').evaluate(use => {
      const { x, y, width, height } = use.getBBox()
      return [x, y, width, height]
    })
    await expect(page.locator('#svgcontent defs > svg#unused')).toHaveCount(1)
    expect(await bounds()).toEqual([28, 38, 72, 44])
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(await bounds()).toEqual([28, 38, 72, 44])
    expect(saved).not.toContain('id="unused"')
    await setSvgSource(page, saved)
    expect(await bounds()).toEqual([28, 38, 72, 44])
  })

  test('export dialog opens', async ({ page }) => {
    await openMainMenu(page)
    await page.locator('#tool_export').click()
    // Scope to the export dialog to avoid the storage dialog select (#se-storage-pref) that may also be present.
    await expect(page.locator('#export_box select')).toBeVisible()
  })
})
