import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [mode, back, front, nested] of [
  ['rect', '', 'translate(20 40) scale(2)'],
  ['line', 'translate(40 20) scale(2)', ''],
  ['rect', '', '', 'translate(30 10) scale(0.5)']
]) {
  test(`draw a ${mode} under the pointer with a transformed ${nested ? 'group' : back ? 'background' : 'active layer'}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer" transform="${back}"><title>Back</title></g>
      <g id="front" class="layer" transform="${front}"><title>Front</title>
        ${nested ? `<g id="inside" transform="${nested}"><circle cx="10" cy="10" r="5"/></g>` : ''}
      </g>
    </svg>`)
    await page.evaluate(({ mode, nested }) => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setCurrentLayer('Front')
      if (nested) canvas.setContext('inside')
      canvas.setMode(mode)
      canvas.setCurShape('stroke_width', 1)
    }, { mode, nested })
    const box = await page.locator('#canvasBackground > rect').boundingBox()
    const x = Math.round(box.x + 160)
    const y = Math.round(box.y + 100)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 80, y + 60, { steps: 3 })
    await page.mouse.up()
    const shape = page.locator((nested ? '#inside' : '#front') + ' > ' + mode)
    await expect(shape).toHaveCount(1)
    // Measure the geometry at the two pointer positions. The painted
    // bounds also include the stroke, whose width scales with the parent.
    const bounds = await shape.evaluate(element => {
      const { x, y, width, height } = element.getBBox()
      const screen = element.getScreenCTM()
      const start = new DOMPoint(x, y).matrixTransform(screen)
      const end = new DOMPoint(x + width, y + height).matrixTransform(screen)
      return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y }
    })
    for (const [key, value] of Object.entries({ x, y, width: 80, height: 60 })) {
      expect(Math.abs(bounds[key] - value)).toBeLessThan(1)
    }
  })
}

for (const [mode, nested] of [
  ['star', false],
  ['polygon', false],
  ['shapelib', false],
  ['star', true]
]) {
  test(`draw a ${mode} from an extension under the pointer in a scaled ${nested ? 'group' : 'layer'}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g id="plain" class="layer"><title>Plain</title></g>
      <g id="front" class="layer" transform="${nested ? '' : 'translate(20 40) scale(2)'}"><title>Front</title>
        ${nested ? '<g id="inside" transform="translate(30 10) scale(0.5)"><circle cx="10" cy="10" r="5"/></g>' : ''}
      </g>
    </svg>`)
    const box = await page.locator('#canvasBackground > rect').boundingBox()
    const x = Math.round(box.x + 160)
    const y = Math.round(box.y + 100)
    // Draw the shape with the same gesture on the untransformed layer and in the
    // scaled one. Both must cover the same part of the screen.
    const draw = async (layer, context) => {
      await page.evaluate(({ layer, context, mode }) => {
        const canvas = window.svgEditor.svgCanvas
        canvas.setCurrentLayer(layer)
        if (context) canvas.setContext(context)
        document.getElementById('tool_shapelib').dataset.draw = 'M0,0 L10,0 L10,10 L0,10 Z'
        canvas.setMode(mode)
      }, { layer, context, mode })
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y + 30, { steps: 3 })
      await page.mouse.up()
      const shape = page.locator(`#${context || layer.toLowerCase()} > :is(polygon, path)`)
      await expect(shape).toHaveCount(1)
      return shape.evaluate(element => {
        const bbox = element.getBBox()
        const screen = element.getScreenCTM()
        const start = new DOMPoint(bbox.x, bbox.y).matrixTransform(screen)
        const end = new DOMPoint(bbox.x + bbox.width, bbox.y + bbox.height).matrixTransform(screen)
        window.svgEditor.svgCanvas.clearSelection()
        element.remove()
        return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y }
      })
    }
    const expected = await draw('Plain', null)
    const bounds = await draw('Front', nested ? 'inside' : null)
    for (const [key, value] of Object.entries(expected)) {
      expect(Math.abs(bounds[key] - value)).toBeLessThan(1)
    }
  })
}

test('Paste from the canvas menu places the copy at the pointer on a scaled layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Back</title></g>
    <g class="layer" transform="translate(20 10) scale(2)"><title>Front</title>
      <rect id="sample" x="5" y="15" width="20" height="20"/>
    </g>
  </svg>`)
  await page.locator('#sample').click()
  await page.evaluate(() => window.svgEditor.svgCanvas.copySelectedElements())
  const box = await page.locator('#canvasBackground > rect').boundingBox()
  const x = Math.round(box.x + 180)
  const y = Math.round(box.y + 120)
  await page.mouse.click(x, y, { button: 'right' })
  await page.locator('#se-paste').click()
  const copy = page.locator('#svgcontent g.layer > rect:not(#sample)')
  await expect(copy).toHaveCount(1)
  const rect = await copy.boundingBox()
  expect(Math.abs(rect.x + rect.width / 2 - x)).toBeLessThan(1)
  expect(Math.abs(rect.y + rect.height / 2 - y)).toBeLessThan(1)
})
