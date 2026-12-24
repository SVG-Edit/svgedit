import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const dot = '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="gold"/><circle cx="12" cy="12" r="8" fill="red"/></svg>'
const elements = {
  image: `<image id="item" x="100" y="80" width="60" height="40" href="data:image/svg+xml;base64,${btoa(dot)}" TRANSFORM/>`,
  foreignObject: '<foreignObject id="item" x="100" y="80" width="60" height="40" TRANSFORM><p xmlns="http://www.w3.org/1999/xhtml">Hi</p></foreignObject>'
}

test.describe('Mirrored content', () => {
  const open = async (page, name, transform = '') => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${
      elements[name].replace('TRANSFORM', transform && `transform="${transform}"`)
    }</g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('item')], true))
  }
  // Where the top left and bottom right corners of the content are in the drawing
  const corners = (page) => page.locator('#item').evaluate((elem) => {
    const { x, y, width, height } = elem.getBBox()
    const matrix = document.getElementById('svgcontent').getScreenCTM().inverse().multiply(elem.getScreenCTM())
    return [[x, y], [x + width, y + height]].map(([x, y]) => {
      const point = new DOMPoint(x, y).matrixTransform(matrix)
      return [Math.round(point.x), Math.round(point.y)]
    })
  })

  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const name of Object.keys(elements)) {
    test(`flips a ${name}, and undo and redo work`, async ({ page }) => {
      await open(page, name)
      await page.locator('#tool_flip_h').click()
      expect(await corners(page)).toEqual([[160, 80], [100, 120]])
      await page.locator('#tool_flip_v').click()
      expect(await corners(page)).toEqual([[160, 120], [100, 80]])
      await page.locator('#tool_undo').click()
      expect(await corners(page)).toEqual([[160, 80], [100, 120]])
      await page.locator('#tool_undo').click()
      expect(await corners(page)).toEqual([[100, 80], [160, 120]])
      await page.locator('#tool_redo').click()
      expect(await corners(page)).toEqual([[160, 80], [100, 120]])
    })

    test(`a ${name} with a transform flips in place`, async ({ page }) => {
      await open(page, name, 'translate(40 20) scale(2)')
      expect(await corners(page)).toEqual([[240, 180], [360, 260]])
      await page.locator('#tool_flip_h').click()
      expect(await corners(page)).toEqual([[360, 180], [240, 260]])
      await page.locator('#tool_flip_h').click()
      expect(await corners(page)).toEqual([[240, 180], [360, 260]])
    })

    test(`a mirrored ${name} stays mirrored when it is moved`, async ({ page }) => {
      await open(page, name, 'matrix(-1 0 0 1 300 0)')
      expect(await corners(page)).toEqual([[200, 80], [140, 120]])
      await page.evaluate(() => window.svgEditor.svgCanvas.moveSelectedElements(20, 10))
      expect(await corners(page)).toEqual([[220, 90], [160, 130]])
      await page.locator('#tool_undo').click()
      expect(await corners(page)).toEqual([[200, 80], [140, 120]])
    })
  }

  test('a flipped image can be dragged and resized', async ({ page }) => {
    await open(page, 'image')
    await page.locator('#tool_flip_h').click()
    const { x, y } = await page.locator('#item').boundingBox()
    await page.mouse.move(x + 30, y + 20)
    await page.mouse.down()
    await page.mouse.move(x + 60, y + 30, { steps: 4 })
    await page.mouse.up()
    let [[left, top], [right, bottom]] = await corners(page)
    expect([left - right, bottom - top]).toEqual([60, 40])
    expect(right).toBeGreaterThan(115)

    const grip = await page.locator('#selectorGrip_resize_se').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x + 60, grip.y + 40, { steps: 4 })
    await page.mouse.up()
    const start = right
    ;[[left, top], [right, bottom]] = await corners(page)
    expect(left - right).toBeGreaterThan(80)
    expect(bottom - top).toBeGreaterThan(60)
    expect(Math.abs(right - start)).toBeLessThanOrEqual(1)
  })
})
