import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [name, definition, original] of [
  ['shared blur', '<filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter>', 'filter="url(#badge_blur)"'],
  ['unrelated gradient', '<linearGradient id="badge_blur"><stop offset="0" stop-color="gold"/></linearGradient>', 'fill="url(#badge_blur)"']
]) {
  test(`editing a blur preserves the ${name} using the suggested ID`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
      <defs>${definition}</defs>
      <rect id="other" x="20" y="30" width="50" height="50" ${original}/>
      <rect id="badge" x="140" y="30" width="50" height="50" ${original}/>
    </svg>`)
    const old = page.locator('#svgcontent #badge_blur')
    const before = await old.evaluate(el => el.outerHTML)
    const badge = page.locator('#badge')
    const filter = await badge.getAttribute('filter')
    await badge.click()
    await page.evaluate(() => window.svgEditor.svgCanvas.setBlur(6, true))
    const check = async () => {
      expect(await old.evaluate(el => el.outerHTML)).toBe(before)
      expect(await badge.getAttribute('filter')).not.toBe('url(#badge_blur)')
      expect(await badge.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(6)
    }
    await check()
    await page.locator('#tool_undo').click()
    expect(await badge.getAttribute('filter')).toBe(filter)
    await page.locator('#tool_redo').click()
    await check()
  })
}

test('consecutive blur previews reuse their own filter when another shape uses a style reference', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="badge_blur"><feGaussianBlur stdDeviation="2"/></filter></defs>
    <rect id="other" x="20" y="30" width="50" height="50" style="filter:url('#badge_blur')"/>
    <rect id="badge" x="140" y="30" width="50" height="50" filter="url(#badge_blur)"/>
  </svg>`)
  const badge = page.locator('#badge')
  await badge.click()
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setBlurNoUndo(5)
    canvas.setBlurNoUndo(8)
  })
  await expect(page.locator('#badge_blur feGaussianBlur')).toHaveAttribute('stdDeviation', '2')
  await expect(page.locator('#svgcontent filter')).toHaveCount(2)
  expect(await badge.evaluate(el => Number(window.svgEditor.svgCanvas.getBlur(el)))).toBe(8)
})
