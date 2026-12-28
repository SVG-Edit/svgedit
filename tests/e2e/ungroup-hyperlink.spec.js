import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [name, artwork, button] of [
  ['ungrouping a group', '<g id="group"><rect x="60" y="60" width="80" height="80"/><circle cx="180" cy="80" r="20"/></g>', '#tool_ungroup'],
  ['unlinking a symbol', '<use id="instance" href="#icon" x="60" y="60" width="80" height="80"/>', '#tool_unlink_use']
]) {
  test(`${name} keeps the surrounding hyperlink`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <defs><symbol id="icon" viewBox="0 0 80 80"><rect width="80" height="80"/></symbol></defs>
      <g class="layer"><title>Layer 1</title>
        <a href="https://example.com" fill="orange" transform="translate(10 5)">${artwork}</a>
      </g>
    </svg>`)
    const link = page.locator('#svgcontent .layer > a[href="https://example.com"]')
    const before = link.locator(':scope > g, :scope > use')
    const check = async () => {
      await expect(link.locator(':scope > rect')).toHaveCSS('fill', 'rgb(255, 165, 0)')
      await expect(link).toHaveAttribute('transform', 'translate(10 5)')
      await expect(before).toHaveCount(0)
    }
    await clickDrawing(page, 100, 100)
    await page.locator(button).click()
    await check()
    await page.locator('#tool_undo').click()
    await expect(before).toHaveCount(1)
    await page.locator('#tool_redo').click()
    await check()
  })
}

test('ungroup again on the sole remaining shape keeps the link and adds no undo step', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Layer 1</title>
      <a href="https://example.com"><g id="group"><rect id="shape" x="60" y="60" width="80" height="80"/></g></a>
    </g>
  </svg>`)
  await clickDrawing(page, 100, 100)
  await page.locator('#tool_ungroup').click()
  const link = page.locator('#svgcontent a[href="https://example.com"]')
  await expect(link.locator(':scope > #shape')).toHaveCount(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.ungroupSelectedElement())
  await expect(link.locator(':scope > #shape')).toHaveCount(1)
  await page.locator('#tool_undo').click()
  await expect(link.locator(':scope > #group > #shape')).toHaveCount(1)
})
