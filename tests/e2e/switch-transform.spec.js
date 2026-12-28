import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// Illustrator wraps a drawing in a switch, next to a copy that only Illustrator reads
test.describe('Artwork in a switch', () => {
  const box = page => page.locator('#shape').evaluate(elem => {
    const { x, y, width, height } = elem.getBBox()
    const matrix = elem.closest('.layer').getScreenCTM().inverse().multiply(elem.getScreenCTM())
    const points = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]
      .map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix))
    const [left, top] = ['x', 'y'].map(axis => Math.min(...points.map(point => point[axis])))
    const [right, bottom] = ['x', 'y'].map(axis => Math.max(...points.map(point => point[axis])))
    return [left, top, right - left, bottom - top].map(Math.round)
  })
  const drag = async (page, [x, y], dx, dy) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 4 })
    await page.mouse.up()
  }

  const open = async (page, transform = '') => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
      <switch id="art" ${transform}><rect systemLanguage="xx" width="5" height="5"/>
      <g><rect id="shape" x="60" y="50" width="60" height="40" fill="teal"/></g></switch></g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('art')], true))
  }

  for (const [name, transform] of [['', ''], [' with a transform', 'transform="translate(20 10) scale(2)"']]) {
    test.describe(`Switch${name}`, () => {
      const start = transform ? [140, 110, 120, 80] : [60, 50, 60, 40]

      test.beforeEach(async ({ page }) => {
        await open(page, transform)
        expect(await box(page)).toEqual(start)
      })

      test('can be dragged', async ({ page }) => {
        const { x, y } = await page.locator('#shape').boundingBox()
        await drag(page, [x + 10, y + 10], 40, 30)
        expect(await box(page)).toEqual([start[0] + 40, start[1] + 30, start[2], start[3]])
        await page.locator('#tool_undo').click()
        expect(await box(page)).toEqual(start)
        await page.locator('#tool_redo').click()
        expect(await box(page)).toEqual([start[0] + 40, start[1] + 30, start[2], start[3]])
      })

      test('can be rotated', async ({ page }) => {
        await page.evaluate(() => window.svgEditor.svgCanvas.setRotationAngle(90))
        const [x, y, width, height] = start
        expect(await box(page)).toEqual([x + (width - height) / 2, y - (width - height) / 2, height, width])
        await page.evaluate(() => window.svgEditor.svgCanvas.setRotationAngle(0))
        expect(await box(page)).toEqual(start)
      })
    })
  }

  test('can be resized', async ({ page }) => {
    const start = [60, 50, 60, 40]
    await open(page)
    const handle = await page.locator('#selectorGrip_resize_se').boundingBox()
    await drag(page, [handle.x + handle.width / 2, handle.y + handle.height / 2], start[2], start[3])
    expect(await box(page)).toEqual([start[0], start[1], start[2] * 2, start[3] * 2])
    await page.locator('#tool_undo').click()
    expect(await box(page)).toEqual(start)
  })

  test('the selection frame of a shape in it is on the shape', async ({ page }) => {
    await open(page, 'transform="translate(20 10) scale(2)"')
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
    const shape = await page.locator('#shape').boundingBox()
    const frame = await page.locator('[id^="selectedBox"]').first().boundingBox()
    for (const side of ['x', 'y', 'width', 'height']) expect(Math.abs(frame[side] - shape[side])).toBeLessThan(8)
  })
})
