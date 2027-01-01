import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const shapes = {
  'an ellipse made from a circle': '<circle id="shape" cx="100" cy="100" r="30" transform="scale(2 1)"/>',
  'a thick outline': '<rect id="shape" x="50" y="50" width="50" height="30" fill="none" stroke="red" stroke-width="4" transform="scale(3)"/>',
  'rounded corners': '<rect id="shape" x="50" y="50" width="50" height="30" rx="10" transform="scale(3)"/>',
  dashes: '<path id="shape" d="M50 50h60v40" fill="none" stroke="red" stroke-width="2" stroke-dasharray="4 4" transform="scale(3)"/>',
  'a rotated and scaled shape': '<rect id="shape" x="50" y="50" width="50" height="30" stroke="red" stroke-width="4" transform="rotate(30 150 130) scale(2)"/>',
  'a rotated and scaled path': '<path id="shape" d="M50 50h60v40" fill="none" stroke="red" stroke-width="2" stroke-dasharray="4 4" transform="rotate(30 150 130) scale(2)"/>',
  'a skewed outline': '<path id="shape" d="M50 50h60v40" fill="none" stroke="red" stroke-width="6" transform="matrix(1 0 0.6 0.8 0 0)"/>',
  'a small scale': '<path id="shape" d="M50000 50000h60000v40000" fill="none" stroke="red" stroke-width="2000" transform="scale(0.002)"/>',
  'a scale on its group': '<g id="shape" transform="scale(3)"><path d="M50 50h60v40" fill="none" stroke="red" stroke-width="2" stroke-dasharray="4 4"/></g>',
  'a scale inside a group': '<g id="shape"><path d="M50 50h60v40" fill="none" stroke="red" stroke-width="2" stroke-dasharray="4 4" transform="scale(3)"/></g>'
}

test.describe('A scaled shape', () => {
  const shape = (page) => page.locator('#shape')
  const open = async (page, markup) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
  }
  const run = (page, name, ...args) => page.evaluate(([name, args]) => window.svgEditor.svgCanvas[name](...args), [name, args])
  // The lengths in the file and the scale they are drawn with
  const look = (page) => shape(page).evaluate((shape) => {
    const elem = shape.tagName === 'g' ? shape.firstElementChild : shape
    const { a, b, c, d } = elem.getScreenCTM()
    const names = ['r', 'width', 'height', 'rx', 'stroke-width', 'stroke-dasharray']
    return [Math.hypot(a, b).toFixed(3), Math.hypot(c, d).toFixed(3), ...names.map(name => elem.getAttribute(name))]
  })
  // Negative when the shape is mirrored
  const orientation = (page) => shape(page).evaluate((shape) => {
    const { a, b, c, d } = (shape.tagName === 'g' ? shape.firstElementChild : shape).getScreenCTM()
    return Math.sign(a * d - b * c)
  })
  const position = (page) => shape(page).evaluate((elem) => {
    const { x, y } = elem.getBoundingClientRect()
    return { x, y }
  })

  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.evaluate(() => window.svgEditor.setConfig({ gridSnapping: false }))
  })

  for (const [name, markup] of Object.entries(shapes)) {
    test(`with ${name} looks the same after a move`, async ({ page }) => {
      await open(page, markup)
      const before = await look(page)
      const start = await position(page)
      await run(page, 'moveSelectedElements', 20, 10)
      expect(await look(page)).toEqual(before)
      const moved = await position(page)
      expect(moved.x - start.x).toBeCloseTo(20, 1)
      expect(moved.y - start.y).toBeCloseTo(10, 1)

      await page.locator('#tool_undo').click()
      const undone = await position(page)
      expect(undone.x).toBeCloseTo(start.x, 1)
      expect(undone.y).toBeCloseTo(start.y, 1)
      await page.locator('#tool_redo').click()
      expect(await look(page)).toEqual(before)
    })

    test(`with ${name} looks the same after flipping it`, async ({ page }) => {
      await open(page, markup)
      const before = await look(page)
      await page.locator('#tool_flip_h').click()
      expect(await look(page)).toEqual(before)
      expect(await orientation(page)).toBe(-1)
      await page.locator('#tool_undo').click()
      expect(await orientation(page)).toBe(1)
      expect(await look(page)).toEqual(before)
      await page.locator('#tool_redo').click()
      expect(await look(page)).toEqual(before)
    })
  }

  // The rotation of the shape and the place of its center on the screen
  const turn = (page) => shape(page).evaluate((elem) => {
    const { x, y, width, height } = elem.getBBox()
    const center = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(elem.getScreenCTM())
    return { angle: window.svgEditor.svgCanvas.getRotationAngle(elem), x: center.x, y: center.y }
  })

  for (const [name, markup] of Object.entries(shapes)) {
    test(`with ${name} looks the same after rotating it`, async ({ page }) => {
      await open(page, markup)
      const before = await look(page)
      const start = await turn(page)
      await page.locator('#angle').evaluate(input => {
        input.value = 50
        input.dispatchEvent(new Event('change'))
      })
      expect(await look(page)).toEqual(before)
      const turned = await turn(page)
      expect(turned.angle).toBeCloseTo(50, 2)
      expect(turned.x).toBeCloseTo(start.x, 1)
      expect(turned.y).toBeCloseTo(start.y, 1)

      await page.locator('#tool_undo').click()
      expect(await look(page)).toEqual(before)
      expect((await turn(page)).angle).toBeCloseTo(start.angle, 2)
      await page.locator('#tool_redo').click()
      expect(await look(page)).toEqual(before)
      expect((await turn(page)).angle).toBeCloseTo(50, 2)
    })
  }

  test('looks the same after rotating it with the mouse', async ({ page }) => {
    await open(page, shapes['an ellipse made from a circle'])
    const before = await look(page)
    const { x, y } = await turn(page)
    const grip = await page.locator('#selectorGrip_rotate').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(x + 100, y, { steps: 5 })
    await page.mouse.up()
    expect((await turn(page)).angle).toBeCloseTo(90, 0)
    expect(await look(page)).toEqual(before)
    await page.locator('#tool_undo').click()
    expect((await turn(page)).angle).toBe(0)
    expect(await look(page)).toEqual(before)
  })

  test('looks the same after dragging it', async ({ page }) => {
    await open(page, shapes['a thick outline'])
    const before = await look(page)
    const start = await position(page)
    await page.mouse.move(start.x + 60, start.y + 4)
    await page.mouse.down()
    await page.mouse.move(start.x + 90, start.y + 24, { steps: 4 })
    await page.mouse.up()
    expect(await look(page)).toEqual(before)
    const moved = await position(page)
    expect(moved.x - start.x).toBeCloseTo(30, 0)
    expect(moved.y - start.y).toBeCloseTo(20, 0)
  })

  test('looks the same after aligning it', async ({ page }) => {
    await open(page, shapes['a thick outline'])
    const before = await look(page)
    const start = await position(page)
    await run(page, 'alignSelectedElements', 'l', 'page')
    expect((await position(page)).x).toBeLessThan(start.x - 100)
    expect(await look(page)).toEqual(before)
  })

  test('mirrors its gradient when flipping it', async ({ page }) => {
    await open(page, `<defs><linearGradient id="fade"><stop offset="0.5" stop-color="red"/><stop offset="0.5" stop-color="blue"/></linearGradient></defs>
      <rect id="shape" x="50" y="50" width="50" height="30" fill="url(#fade)" transform="scale(3)"/>`)
    // The color of the left half
    const color = async () => {
      const { x, y, width, height } = await shape(page).boundingBox()
      const image = await page.screenshot({ clip: { x: x + width / 4, y: y + height / 3, width: 1, height: 1 } })
      return page.evaluate(async (data) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
        const context = new OffscreenCanvas(1, 1).getContext('2d')
        context.drawImage(image, 0, 0)
        return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
      }, image.toString('base64'))
    }
    expect(await color()).toEqual([255, 0, 0])
    await page.locator('#tool_flip_h').click()
    expect(await color()).toEqual([0, 0, 255])
  })

  test('without a scale still has no transform after a move', async ({ page }) => {
    await open(page, '<rect id="shape" x="50" y="50" width="50" height="30" transform="translate(10 10)"/>')
    await run(page, 'moveSelectedElements', 20, 10)
    await expect(shape(page)).toHaveAttribute('x', '80')
    await expect(shape(page)).not.toHaveAttribute('transform')
  })
})
