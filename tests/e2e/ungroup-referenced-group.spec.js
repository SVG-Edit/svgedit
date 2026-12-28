import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('ungroup keeps copies of the group itself visible', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="240">
    <g class="layer"><title>Layer 1</title>
      <g id="badge" fill="teal" transform="translate(15 10) scale(1.5)">
        <rect id="tile" width="20" height="20"/>
        <use href="#tile" x="25"/>
      </g>
      <use id="first" href="#badge" x="100"/>
      <use id="second" href="#%62adge" x="200" y="40"/>
    </g>
  </svg>`)
  const boxes = () => page.locator('#first, #second').evaluateAll(copies => copies.map(copy => {
    const { x, y, width, height } = copy.getBoundingClientRect()
    return [x, y, width, height]
  }))
  const before = await boxes()
  expect(before).toHaveLength(2)
  for (const box of before) expect(box[2]).toBeGreaterThan(50)
  const check = async () => {
    await expect(page.locator('#svgcontent .layer > #tile')).toHaveCount(1)
    await expect(page.locator('#svgcontent #tile')).toHaveCount(1)
    expect(await boxes()).toEqual(before)
  }
  await page.locator('#tile').click()
  await page.locator('#tool_ungroup').click()
  await check()
  await page.locator('#tool_undo').click()
  await expect(page.locator('#svgcontent .layer > #badge > #tile')).toHaveCount(1)
  await expect(page.locator('#svgcontent #badge')).toHaveCount(1)
  expect(await boxes()).toEqual(before)
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
