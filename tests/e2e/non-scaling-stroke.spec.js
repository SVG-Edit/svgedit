import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = effect => `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
  <g class="layer"><title>Layer 1</title>
    <rect id="box" x="20" y="20" width="30" height="20" fill="none" stroke="red" stroke-width="5" ${effect} transform="scale(4)"/>
  </g></svg>`

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const zoom of [1, 2]) {
  test(`non-scaling outline survives save and reopen and fits its frame at zoom ${zoom}`, async ({ page }) => {
    const effect = zoom === 1 ? 'vector-effect="non-scaling-stroke"' : 'style="vector-effect: non-scaling-stroke"'
    await setSvgSource(page, drawing(effect))
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(saved).toContain('non-scaling-stroke')
    await setSvgSource(page, saved)
    const result = await page.locator('#box').evaluate((elem, zoom) => {
      const editor = window.svgEditor
      const { svgCanvas } = editor
      svgCanvas.setZoom(zoom)
      editor.updateCanvas(true)
      svgCanvas.selectOnly([elem], true)
      const { x, y, width, height } = svgCanvas.getStrokedBBox([elem])
      const frame = svgCanvas.selectorManager.requestSelector(elem).selectorRect.getBBox()
      svgCanvas.alignSelectedElements('l', 'page')
      return { box: [x, y, width, height], frame: [frame.x, frame.y, frame.width, frame.height], left: svgCanvas.getStrokedBBox([elem]).x }
    }, zoom)
    const radius = 2.5 / zoom
    expect(result.box).toEqual([80 - radius, 80 - radius, 120 + radius * 2, 80 + radius * 2])
    expect(result.frame).toEqual([80 * zoom - 3.5, 80 * zoom - 3.5, 120 * zoom + 7, 80 * zoom + 7])
    expect(result.left).toBeCloseTo(0, 1)
  })
}

test('a non-scaling outline keeps its painted width throughout resize and undo', async ({ page }) => {
  await setSvgSource(page, drawing('vector-effect="non-scaling-stroke"'))
  const rect = page.locator('#box')
  await rect.evaluate(elem => window.svgEditor.svgCanvas.selectOnly([elem], true))
  const stroke = () => rect.evaluate(elem => {
    const { x, y, height } = elem.getBBox()
    const edge = new DOMPoint(x, y + height / 4).matrixTransform(elem.getScreenCTM())
    return [1, 4].map(dx => document.elementsFromPoint(edge.x - dx, edge.y).includes(elem))
  })
  const before = await rect.boundingBox()
  expect(await stroke()).toEqual([true, false])
  await page.locator('#selectorGrip_resize_e').hover()
  await page.mouse.down()
  await page.mouse.move(before.x + before.width + 60, before.y + before.height / 2)
  expect((await rect.boundingBox()).width).toBeGreaterThan(before.width + 30)
  expect(await stroke()).toEqual([true, false])
  await page.mouse.up()
  expect(await stroke()).toEqual([true, false])
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect((await rect.boundingBox()).width).toBeCloseTo(before.width)
  expect(await stroke()).toEqual([true, false])
})
