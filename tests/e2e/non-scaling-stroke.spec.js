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

for (const inline of [false, true]) {
  test(`a stylesheet ${inline ? 'respects an inline override' : 'sets the stroke effect'} after reopening`, async ({ page }) => {
    const effect = inline ? 'style="vector-effect: non-scaling-stroke"' : ''
    const css = `<style>#box { vector-effect: ${inline ? 'none' : 'non-scaling-stroke'} }</style>`
    await setSvgSource(page, drawing(effect).replace('<g ', css + '<g '))
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    const rect = page.locator('#box')
    await expect(rect).toHaveCSS('vector-effect', 'non-scaling-stroke')
    await rect.click({ position: { x: 1, y: 20 }, force: true })
    await expect(rect).toHaveCSS('vector-effect', 'non-scaling-stroke')
    const width = await rect.evaluate(elem => window.svgEditor.svgCanvas.getStrokedBBox([elem]).width)
    expect(width).toBe(125)
  })
}

test('a scaled group includes the fixed outline of its child at 200%', async ({ page }) => {
  await setSvgSource(page, drawing('vector-effect="non-scaling-stroke"')
    .replace('<rect', '<g id="group" transform="scale(2)"><rect').replace('/>', '/></g>'))
  const frame = await page.locator('#group').evaluate(elem => {
    const editor = window.svgEditor
    editor.svgCanvas.setZoom(2)
    editor.updateCanvas(true)
    editor.svgCanvas.selectOnly([elem], true)
    const { width, height } = editor.svgCanvas.selectorManager.requestSelector(elem).selectorRect.getBBox()
    return [width, height]
  })
  expect(frame).toEqual([487, 327])
})

test('fitting a fixed stroke uses the destination zoom', async ({ page }) => {
  await setSvgSource(page, drawing('vector-effect="non-scaling-stroke"').replace('stroke-width="5"', 'stroke-width="50"'))
  const fitted = await page.locator('#box').evaluate(elem => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([elem], true)
    return ['selection', 'content', 'layer'].map(target => {
      svgCanvas.setZoom(0.25)
      const { zoom, bbox } = svgCanvas.setBBoxZoom(target, 200, 200)
      return [zoom, bbox.width, svgCanvas.getStrokedBBox([elem]).width]
    })
  })
  // 85% of 200 pixels leaves 120 for the rectangle and 50 for the outline.
  for (const fit of fitted) expect(fit).toEqual([1, 170, 170])
})
