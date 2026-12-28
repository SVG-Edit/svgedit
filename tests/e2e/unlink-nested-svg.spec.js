import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('unlinking the only copy of a visible nested SVG keeps the original and the copy in place', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <svg id="badge" x="20" y="30" width="60" height="40" viewBox="0 0 30 20">
        <rect id="tile" width="30" height="20" fill="teal"/>
      </svg>
      <use id="copy" href="#badge" x="120" y="50"/>
    </g>
  </svg>`)
  const original = page.locator('#badge > #tile')
  const box = await original.boundingBox()
  const check = async () => {
    await expect(page.locator('#copy')).toHaveCount(0)
    await expect(original).toBeVisible()
    expect(await original.boundingBox()).toEqual(box)
    const copy = page.locator('#svgcontent .layer rect:not(#tile)')
    await expect(copy).toHaveCount(1)
    const moved = await copy.boundingBox()
    expect(moved.x - box.x).toBeCloseTo(120, 1)
    expect(moved.y - box.y).toBeCloseTo(50, 1)
    expect(moved.width).toBeCloseTo(box.width, 1)
    expect(moved.height).toBeCloseTo(box.height, 1)
  }
  await clickDrawing(page, 165, 95)
  await page.locator('#tool_unlink_use').click()
  await check()
  await page.locator('#tool_undo').click()
  await expect(page.locator('#copy')).toHaveAttribute('href', '#badge')
  await expect(page.locator('#svgcontent .layer rect')).toHaveCount(1)
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
