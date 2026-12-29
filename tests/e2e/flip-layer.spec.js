import { test, expect } from './fixtures.js'
import { visitAndApproveStorage, setSvgSource } from './helpers.js'

for (const [direction, transform, nested] of [
  ['h', 'translate(300 30) rotate(90)'],
  ['v', 'translate(250 50) rotate(30) scale(1.5 1)'],
  ['h', 'translate(50 20) skewX(25)'],
  ['v', 'translate(100 180) rotate(-30)', true]
]) {
  test(`flip ${direction} follows the page axes in a ${nested ? 'group' : 'layer'} with ${transform}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer" transform="${nested ? 'scale(1.2)' : transform}"><title>Art</title>
        ${nested ? `<g id="holder" transform="${transform}">` : ''}
        <polygon id="flag" points="20,20 140,40 35,90"/>
        ${nested ? '</g>' : ''}
      </g>
    </svg>`)
    if (nested) await page.evaluate(() => window.svgEditor.svgCanvas.setContext('holder'))
    const flag = page.locator('#flag')
    const points = () => flag.evaluate(shape => [...shape.points].map(point => {
      const { x, y } = point.matrixTransform(shape.getScreenCTM())
      return [x, y]
    }))
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('flag')], true))
    const before = await points()
    const axis = direction === 'h' ? 0 : 1
    const coords = before.map(point => point[axis])
    const sum = Math.min(...coords) + Math.max(...coords)
    const expectMirror = async () => {
      const after = await points()
      for (const [i, point] of before.entries()) {
        expect(after[i][axis]).toBeCloseTo(sum - point[axis], 1)
        expect(after[i][1 - axis]).toBeCloseTo(point[1 - axis], 1)
      }
    }
    await page.locator('#tool_flip_' + direction).click()
    await expectMirror()
    await page.locator('#tool_undo').click()
    expect(await points()).toEqual(before)
    await page.locator('#tool_redo').click()
    await expectMirror()
  })
}
