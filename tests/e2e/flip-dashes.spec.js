import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('flip a shape with a dashed outline', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const outline = 'fill="none" stroke="#000" stroke-width="10" stroke-dasharray="40 25 10 15"'
  // All of these have their center at 110,95
  const shapes = {
    circle: `<circle id="shape" cx="110" cy="95" r="45" ${outline}/>`,
    ellipse: `<ellipse id="shape" cx="110" cy="95" rx="60" ry="40" ${outline}/>`,
    rectangle: `<rect id="shape" x="60" y="60" width="100" height="70" ${outline}/>`,
    'rounded rectangle': `<rect id="shape" x="60" y="60" width="100" height="70" rx="15" ${outline}/>`,
    'rotated rectangle': `<rect id="shape" x="60" y="60" width="100" height="70" transform="rotate(30 110 95)" ${outline}/>`
  }

  const open = async (page, shape) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><g class="layer"><title>Layer 1</title>${shape}</g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
  }

  // Keep the pixel buffer in the page instead of serializing 480,000 values.
  // Playwright disposes these handles when the test's browser context closes.
  const picture = (page, matrix = [1, 0, 0, 1, 0, 0]) => page.evaluateHandle(async matrix => {
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(window.svgEditor.svgCanvas.svgCanvasToString())}`
    await image.decode()
    const context = new OffscreenCanvas(400, 300).getContext('2d')
    context.setTransform(...matrix)
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, 400, 300).data
  }, matrix)

  const changedPixels = (before, after) => before.evaluate((before, after) => {
    let count = 0
    for (let i = 3; i < before.length; i += 4) {
      if (Math.abs(before[i] - after[i]) > 128) count++
    }
    return count
  }, after)

  const mirrorX = [-1, 0, 0, 1, 220, 0]
  const mirrorY = [1, 0, 0, -1, 0, 190]

  for (const [name, shape] of Object.entries(shapes)) {
    test(`mirrors the dashes of a ${name}`, async ({ page }) => {
      await open(page, shape)
      const before = await picture(page)
      const flipped = await picture(page, mirrorX)
      expect(await changedPixels(flipped, before)).toBeGreaterThan(500)
      for (const [button, matrix] of [['#tool_flip_h', mirrorX], ['#tool_flip_v', mirrorY]]) {
        const mirrored = await picture(page, matrix)
        await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
        await page.locator(button).click()
        expect(await changedPixels(await picture(page), mirrored)).toBeLessThan(60)
        await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
        await page.locator(button).click()
        expect(await changedPixels(await picture(page), before)).toBeLessThan(60)
      }
      for (let i = 0; i < 4; i++) await page.locator('#tool_undo').click()
      expect(await changedPixels(await picture(page), before)).toBe(0)
      await page.locator('#tool_redo').click()
      expect(await changedPixels(await picture(page), flipped)).toBeLessThan(60)
    })
  }

  test('a rectangle keeps its position, and moves where the top panel says', async ({ page }) => {
    await open(page, shapes.rectangle)
    await page.locator('#tool_flip_h').click()
    const shape = page.locator('#shape')
    await expect(shape).toHaveAttribute('x', '60')
    const flipped = await picture(page)

    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      svgCanvas.changeSelectedAttribute('x', 90)
    })
    await expect(shape).toHaveAttribute('x', '90')
    const moved = await picture(page, [1, 0, 0, 1, -30, 0])
    expect(await changedPixels(moved, flipped)).toBeLessThan(60)

    await page.locator('#tool_undo').click()
    expect(await changedPixels(await picture(page), flipped)).toBe(0)
  })

  test('a flipped rectangle stays flipped when it is dragged and resized', async ({ page }) => {
    await open(page, shapes.rectangle.replace('fill="none"', 'fill="#fff"'))
    await page.locator('#tool_flip_h').click()
    const flipped = await picture(page)
    const origin = await page.locator('#svgcontent .layer').evaluate(layer => {
      const { e, f } = layer.getScreenCTM()
      return [e, f]
    })
    const drag = async (from, by) => {
      await page.mouse.move(from[0], from[1])
      await page.mouse.down()
      await page.mouse.move(from[0] + by[0], from[1] + by[1], { steps: 4 })
      await page.mouse.up()
    }
    await drag([origin[0] + 110, origin[1] + 95], [50, 40])
    await expect(page.locator('#shape')).toHaveAttribute('x', '110')
    const back = await picture(page, [1, 0, 0, 1, -50, -40])
    expect(await changedPixels(back, flipped)).toBeLessThan(60)

    const grip = await page.locator('#selectorGrip_resize_se').boundingBox()
    await drag([grip.x + grip.width / 2, grip.y + grip.height / 2], [60, 50])
    const { a, d, box, shown } = await page.locator('#shape').evaluate(elem => {
      const { x, y, width, height } = elem.getBBox()
      const { a, d, e, f } = elem.transform.baseVal.consolidate().matrix
      return { a, d, box: [x, y, width, height], shown: [a * (x + width) + e, d * y + f] }
    })
    expect([a, d]).toEqual([-1, 1])
    expect(box[2]).toBeGreaterThan(140)
    expect(box[3]).toBeGreaterThan(100)
    // It is mirrored in place, so its attributes tell where it is
    expect(shown[0]).toBeCloseTo(box[0], 3)
    expect(shown[1]).toBeCloseTo(box[1], 3)
  })

  test('typing a new position for a mirrored image moves it the right way', async ({ page }) => {
    await open(page, `<image id="shape" x="100" y="80" width="60" height="40" transform="matrix(-1 0 0 1 260 0)" href="data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40"/></svg>')}"/>`)
    const left = () => page.locator('#shape').evaluate(elem => elem.getBoundingClientRect().left)
    const before = await left()
    await page.evaluate(() => window.svgEditor.svgCanvas.changeSelectedAttribute('x', 130))
    expect(await left() - before).toBeCloseTo(30)
  })
})
