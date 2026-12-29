import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  <g class="layer"><title>Layer 1</title><rect id="shape" x="96" y="96" width="96" height="96"/></g>
</svg>`

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

// The grid step is given in the unit of the rulers. An inch is 96px.
for (const [unit, step, pixels] of [['px', 10, 10], ['in', 0.25, 24], ['cm', 1, 96 / 2.54], ['unknown', 10, 10]]) {
  test(`arrow keys move by one grid step in ${unit}`, async ({ page }) => {
    await setSvgSource(page, svg)
    await page.evaluate(([unit, step]) => {
      const { configObj, svgCanvas } = window.svgEditor
      Object.assign(configObj.curConfig, { baseUnit: unit, snappingStep: step, gridSnapping: true })
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      document.activeElement.blur()
    }, [unit, step])
    const position = () => page.locator('#shape').evaluate(elem => {
      const { x, y } = elem.getBBox()
      return { x, y }
    })

    await page.keyboard.press('ArrowRight')
    let { x, y } = await position()
    expect(x).toBeCloseTo(96 + pixels, 1)

    // With Shift, the same keys move ten steps.
    await page.keyboard.press('Shift+ArrowDown')
    ;({ x, y } = await position())
    expect(y).toBeCloseTo(96 + pixels * 10, 1)
  })
}

test('a negative step supplied by an embedding page cannot reverse the arrow keys', async ({ page }) => {
  await setSvgSource(page, svg)
  await page.evaluate(() => {
    const { configObj, svgCanvas } = window.svgEditor
    Object.assign(configObj.curConfig, { gridSnapping: true, snappingStep: -10 })
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    document.activeElement.blur()
  })
  await page.keyboard.press('ArrowRight')
  expect(await page.locator('#shape').evaluate(elem => elem.getBBox().x)).toBe(97)
})
