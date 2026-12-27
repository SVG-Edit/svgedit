import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('undo restores a path rotated around an off-center point', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <path id="lot" d="M100 100H300V250H100Z" fill="gold" transform="rotate(30 162 150)"/>
  </svg>`)
  const lot = page.locator('#lot')
  const geometry = () => lot.evaluate(el => {
    const start = el.getPointAtLength(0).matrixTransform(el.getCTM())
    return {
      subpaths: el.getAttribute('d').match(/M/gi).length,
      start: [Math.round(start.x), Math.round(start.y)],
      length: Math.round(el.getTotalLength())
    }
  })
  await lot.dblclick()
  const before = await geometry()
  await page.locator('#tool_add_subpath').click()
  for (const [x, y] of [[390, 110], [475, 215], [360, 215], [390, 110]]) {
    await clickDrawing(page, x, y)
  }
  const after = await geometry()
  expect(after.subpaths).toBe(2)
  await page.locator('#tool_undo').click()
  await expect(lot).toHaveCount(1)
  expect(await geometry()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await geometry()).toEqual(after)
})
