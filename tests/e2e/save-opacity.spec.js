import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('Save As preserves fractional opacity while rounding coordinates', async ({ page }) => {
  // Remove inherited picker APIs too so the test always uses the download fallback.
  await page.addInitScript(() => {
    for (let owner = window; owner; owner = Object.getPrototypeOf(owner)) {
      delete owner.showOpenFilePicker
      delete owner.showSaveFilePicker
      delete owner.showDirectoryPicker
    }
  })
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Layer 1</title>
      <rect id="shape" x="90.1234" y="90" width="100" height="100" fill="red"
        fill-opacity="0.375" stroke="blue" stroke-opacity="0.005"/>
    </g>
  </svg>`)
  const shape = page.locator('#shape')
  await shape.click()
  const field = page.locator('#opacity input')
  await field.fill('0.4%')
  await field.press('Enter')
  await expect(shape).toHaveAttribute('opacity', '0.004')

  await openMainMenu(page)
  const downloading = page.waitForEvent('download')
  await page.locator('#tool_save_as').click()
  const file = await downloading
  const source = await readFile(await file.path(), 'utf8')
  await page.reload()
  await setSvgSource(page, source)
  await expect(shape).toHaveAttribute('x', '90.12')
  await expect(shape).toHaveAttribute('opacity', '0.004')
  await expect(shape).toHaveAttribute('fill-opacity', '0.375')
  await expect(shape).toHaveAttribute('stroke-opacity', '0.005')
})
