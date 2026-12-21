import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('undo and redo restore the two states of an ungrouped symbol instance', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <symbol id="tile" viewBox="0 0 80 60" width="80" height="60">
        <rect width="80" height="60" fill="blue"/>
      </symbol>
    </defs>
    <use id="instance" href="#tile" x="100" y="80"/>
  </svg>`)

  const instance = page.locator('#instance')
  const symbol = page.locator('#tile')
  const artwork = page.locator('#svgcontent .layer > rect')

  await instance.click()
  await page.locator('#tool_unlink_use').click()
  await expect(instance).toHaveCount(0)
  await expect(symbol).toHaveCount(0)
  await expect(artwork).toHaveCount(1)

  await page.locator('#tool_undo').click()
  await expect(instance).toBeVisible()
  await expect(symbol).toHaveCount(1)
  await expect(artwork).toHaveCount(0)

  await page.locator('#tool_redo').click()
  await expect(instance).toHaveCount(0)
  await expect(symbol).toHaveCount(0)
  await expect(artwork).toHaveCount(1)
})
