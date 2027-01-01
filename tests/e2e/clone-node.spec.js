import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [name, data, index] of [
  ['a quadratic curve', 'M30 150 Q100 40 170 150 T310 150', 1],
  ['a smooth quadratic curve', 'M30 150 Q100 40 170 150 T310 150', 2],
  ['a smooth cubic curve', 'M30 150 C30 30 150 30 150 150 S270 270 290 150', 2],
  ['an elliptical arc', 'M120 120 A115 85 20 1 1 285 200', 1],
  ['an arc with small radii', 'M80 150 A10 5 25 0 0 290 150', 1]
]) {
  test(`Clone Node splits ${name} without changing the outline`, async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="380">
      <path id="curve" d="${data}" fill="none" stroke="black" stroke-width="6"/>
    </svg>`)
    const curve = page.locator('#curve')
    const sample = () => curve.evaluate(path => {
      const length = path.getTotalLength()
      const points = Array.from({ length: 21 }, (_, i) => {
        const pt = path.getPointAtLength(i * length / 20)
        return [pt.x, pt.y]
      })
      return { count: path.pathSegList.numberOfItems, points }
    })
    await curve.evaluate(el => window.svgEditor.svgCanvas.pathActions.toEditMode(el))
    await page.locator('#pathpointgrip_' + index).click({ force: true })
    const before = await sample()
    await page.locator('#tool_node_clone').click()
    expect(errors).toEqual([])
    const check = async added => {
      const after = await sample()
      expect(after.count).toBe(before.count + added)
      const distance = after.points.map(([x, y], i) => Math.hypot(x - before.points[i][0], y - before.points[i][1]))
      expect(Math.max(...distance)).toBeLessThan(0.5)
    }
    await check(1)
    await page.locator('#tool_undo').click()
    await check(0)
    await page.locator('#tool_redo').click()
    await check(1)
  })
}
