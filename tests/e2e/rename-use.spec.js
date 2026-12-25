import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('renaming a shape keeps its local instances through undo, redo and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect id="original" x="20" y="20" width="40" height="40" fill="red"/>
      <use id="instance" href="#original" x="100"/>
      <circle id="other" cx="220" cy="40" r="15"/>
      <use id="unrelated" href="#other" x="80"/>
    </g>
  </svg>`)

  const check = async (id) => {
    await expect(page.locator(`#svgcontent rect[id="${id}"]`)).toHaveCount(1)
    await expect(page.locator('#instance')).toHaveAttribute('href', `#${id}`)
    expect(await page.locator('#instance').evaluate(use => use.getBBox().width)).toBe(40)
    await expect(page.locator('#unrelated')).toHaveAttribute('href', '#other')
  }
  await check('original')
  await page.locator('#original').click()
  const input = page.locator('#elem_id input')
  await input.fill('renamed')
  await input.press('Enter')
  await check('renamed')
  await page.locator('#tool_undo').click()
  await check('original')
  await page.locator('#tool_redo').click()
  await check('renamed')

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await check('renamed')
})
