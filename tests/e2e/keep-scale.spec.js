import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const shapes = {
  'an ellipse made from a circle': '<circle id="shape" cx="100" cy="100" r="30" transform="scale(2 1)"/>',
  'a thick outline': '<rect id="shape" x="50" y="50" width="50" height="30" fill="none" stroke="red" stroke-width="4" transform="scale(3)"/>',
  'rounded corners': '<rect id="shape" x="50" y="50" width="50" height="30" rx="10" transform="scale(3)"/>',
  dashes: '<path id="shape" d="M50 50h60v40" fill="none" stroke="red" stroke-width="2" stroke-dasharray="4 4" transform="scale(3)"/>',
  'a rotated and scaled shape': '<rect id="shape" x="50" y="50" width="50" height="30" stroke="red" stroke-width="4" transform="rotate(30 150 130) scale(2)"/>'
}

test.describe('A scaled shape', () => {
  const shape = (page) => page.locator('#shape')
  const open = async (page, markup) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${markup}</g></svg>`)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('shape')], true))
  }
  const run = (page, name, ...args) => page.evaluate(([name, args]) => window.svgEditor.svgCanvas[name](...args), [name, args])
  // The lengths in the file and the scale they are drawn with
  const look = (page) => shape(page).evaluate((elem) => {
    const { a, b, c, d } = elem.getScreenCTM()
    const names = ['r', 'width', 'height', 'rx', 'stroke-width', 'stroke-dasharray']
    return [Math.hypot(a, b).toFixed(3), Math.hypot(c, d).toFixed(3), ...names.map(name => elem.getAttribute(name))]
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

    test(`with ${name} looks the same after flipping and aligning it`, async ({ page }) => {
      await open(page, markup)
      const before = await look(page)
      await page.locator('#tool_flip_h').click()
      expect(await look(page)).toEqual(before)
      await run(page, 'alignSelectedElements', 'l', 'page')
      expect(await look(page)).toEqual(before)
    })
  }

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

  test('without a scale still has no transform after a move', async ({ page }) => {
    await open(page, '<rect id="shape" x="50" y="50" width="50" height="30" transform="translate(10 10)"/>')
    await run(page, 'moveSelectedElements', 20, 10)
    await expect(shape(page)).toHaveAttribute('x', '80')
    await expect(shape(page)).not.toHaveAttribute('transform')
  })
})
