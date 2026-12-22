import { test, expect } from './fixtures.js'
import { dismissStorageDialog, setSvgSource } from './helpers.js'

test('the first connector joins two circles in either editor tab', async ({ page, context }) => {
  const secondPage = await context.newPage()
  const tabs = [page, secondPage]
  const errors = []
  for (const tab of tabs) {
    tab.on('pageerror', err => errors.push(err.message))
    await tab.goto('/index.html?lang=zh-CN')
    await tab.waitForSelector('#tool_connect')
    await dismissStorageDialog(tab)
    await setSvgSource(tab, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
      <circle id="left" cx="80" cy="100" r="20" fill="red"/>
      <circle id="right" cx="200" cy="100" r="20" fill="blue"/>
    </svg>`)
  }

  for (const tab of tabs) {
    await tab.bringToFront()
    await tab.locator('#tool_connect').click()
    const left = await tab.locator('#left').boundingBox()
    const right = await tab.locator('#right').boundingBox()
    const y = left.y + left.height / 2
    await tab.mouse.move(left.x + left.width / 2, y)
    await tab.mouse.down()
    if (tab === secondPage) await tab.mouse.up() // Also allow click, move, click.
    const connector = tab.locator('#svgcontent polyline')
    await tab.mouse.move((left.x + right.x + left.width) / 2, y, { steps: 4 })
    const previewEnd = await connector.evaluate(el => el.points.getItem(2).x)
    expect(previewEnd).toBeCloseTo(140, 0)
    await tab.mouse.move(right.x + right.width / 2, y, { steps: 4 })
    if (tab === secondPage) await tab.mouse.down()
    await tab.mouse.up()

    expect(errors).toEqual([])
    await expect(connector).toHaveAttribute('se:connector', 'left right')
    const points = await connector.evaluate(el => Array.from(el.points, p => [p.x, p.y]))
    expect(points).toHaveLength(3)
    // Join the facing edges, not the centers, and keep the midpoint centered.
    expect(points[0][0]).toBeCloseTo(100, 0)
    expect(points[1][0]).toBeCloseTo(140, 0)
    expect(points[2][0]).toBeCloseTo(180, 0)
    expect(points.map(p => p[1])).toEqual([100, 100, 100])
  }
})
