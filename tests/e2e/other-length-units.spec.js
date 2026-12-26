import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const [name, attributes] of Object.entries({
  rect: { x: '2.5rem', y: '40Q', width: 'calc(10% + 5px)', height: 'min(40px, 20%)' },
  circle: { cx: 'calc(50% - 10px)', cy: '10vh', r: 'calc(5% + 1rem)' },
  ellipse: { cx: '20vw', cy: '6rem', rx: '3REM', ry: '60Q' },
  line: { x1: 'calc(-1 * 10px)', y1: '1rem', x2: 'max(10%, 90px)', y2: '80Q' }
})) {
  test(`a ${name} with units the editor doesn't know keeps its place and size`, async ({ page }) => {
    const source = Object.entries(attributes).map(([attr, value]) => `${attr}="${value}"`).join(' ')
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title><g id="group" transform="scale(2)"><${name} id="shape" ${source} stroke="black"/></g></g>
    </svg>`)
    const run = (id, method, ...args) => page.evaluate(([id, method, args]) => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([svgCanvas.getElement(id)], true)
      svgCanvas[method](...args)
    }, [id, method, args])
    const getBox = () => page.locator('#shape').evaluate(elem => {
      const { x, y, width, height } = elem.getBoundingClientRect()
      return { x, y, width, height }
    })
    const expectBox = async ({ x, y, width, height }) => {
      const box = await getBox()
      expect(box.x).toBeCloseTo(x, 1)
      expect(box.y).toBeCloseTo(y, 1)
      expect(box.width).toBeCloseTo(width, 1)
      expect(box.height).toBeCloseTo(height, 1)
    }

    const before = await getBox()
    await run('shape', 'moveSelectedElements', 10, 5)
    await expectBox({ ...before, x: before.x + 20, y: before.y + 10 })
    await page.locator('#tool_undo').click()
    await expectBox(before)
    for (const [attr, value] of Object.entries(attributes)) {
      await expect(page.locator('#shape')).toHaveAttribute(attr, value)
    }

    // The scale is written into the size of the shape
    await run('group', 'ungroupSelectedElement')
    await expect(page.locator('#group')).toHaveCount(0)
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).not.toContain('NaN')
    await expectBox(before)
  })
}
