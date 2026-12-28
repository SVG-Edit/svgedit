import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the layer name comes from its own title, even when an earlier shape has a tooltip', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer" id="cities">
      <circle cx="60" cy="60" r="20"><title>Paris</title></circle>
      <title>Capitals</title>
    </g>
  </svg>`)
  const label = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName())
  expect(await label()).toBe('Capitals')
  await page.evaluate(() => window.svgEditor.svgCanvas.renameCurrentLayer('Europe'))
  await page.locator('#tool_undo').click()
  expect(await label()).toBe('Capitals')
  await expect(page.locator('#cities circle title')).toHaveText('Paris')
})

test('renaming a layer with no title leaves the name of the drawing inside it alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer"><title>Layer 1</title></g>
    <g class="layer" id="water">
      <path d="M0 50H200" stroke="blue"><title>Seine</title></path>
    </g>
  </svg>`)
  const label = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName())
  expect(await label()).toBe('Layer 2')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.renameCurrentLayer('Rivers'))).toBe(true)
  await expect(page.locator('#water > title')).toHaveText('Rivers')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#water > title')).toHaveCount(0)
  expect(await label()).toBe('Layer 2')
  await page.locator('#tool_redo').click()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await label()).toBe('Rivers')
  await expect(page.locator('#water path title')).toHaveText('Seine')
})
