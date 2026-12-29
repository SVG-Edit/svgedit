import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('paste recovers a deleted use target while keeping another live source in the same drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220">
    <rect id="tile" width="40" height="30" fill="red"/>
    <rect id="bar" y="50" width="60" height="20" fill="green"/>
    <use id="first" href="#tile" x="130"/>
    <use id="second" href="#bar" x="130"/>
  </svg>`)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const root = canvas.getSvgContent()
    canvas.selectOnly([...root.querySelectorAll('use')])
    canvas.cutSelectedElements()
    canvas.selectOnly([root.getElementById('tile')])
    canvas.deleteSelectedElements()
    root.getElementById('bar').setAttribute('width', '80')
    await canvas.pasteElements('in_place')
  })
  const widths = () => page.locator('#svgcontent .layer use').evaluateAll(uses =>
    uses.map(use => use.getBBox().width).sort((a, b) => a - b))
  expect(await widths()).toEqual([40, 80])
  await expect(page.locator('#svgcontent .layer > rect')).toHaveCount(1)
  await expect(page.locator('#svgcontent .layer use[href="#bar"]')).toHaveCount(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  await expect(page.locator('#svgcontent use, #svgcontent #tile')).toHaveCount(0)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await widths()).toEqual([40, 80])
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await widths()).toEqual([40, 80])
})
