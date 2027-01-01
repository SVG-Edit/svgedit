import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const align = async (page, type, relativeTo) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <rect id="wide" x="50" y="50" width="200" height="20" fill="#ff0000" />
      <rect id="tall" x="300" y="100" width="20" height="200" fill="#0000ff" />
    </g>
  </svg>`)
  return page.evaluate(({ type, relativeTo }) => {
    const { svgCanvas } = window.svgEditor
    const shapes = ['wide', 'tall'].map((id) => document.getElementById(id))
    svgCanvas.addToSelection(shapes)
    svgCanvas.alignSelectedElements(type, relativeTo)
    return shapes.map((shape) => [Number(shape.getAttribute('x')), Number(shape.getAttribute('y'))])
  }, { type, relativeTo })
}

test('vertical alignment picks the reference object by height', async ({ page }) => {
  expect(await align(page, 'top', 'largest')).toEqual([[50, 100], [300, 100]])
  expect(await align(page, 'top', 'smallest')).toEqual([[50, 50], [300, 50]])
})

test('horizontal alignment picks the reference object by width', async ({ page }) => {
  expect(await align(page, 'left', 'largest')).toEqual([[50, 50], [50, 100]])
  expect(await align(page, 'left', 'smallest')).toEqual([[300, 50], [300, 100]])
})

for (const [direction, axis] of [['distrib_horiz', 'x'], ['distrib_verti', 'y']]) {
  test(`distributing along ${axis} keeps the span when a small shape starts inside a larger one`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
      <rect x="10" y="10" width="200" height="200"/>
      <rect x="50" y="50" width="20" height="20"/>
      <rect x="330" y="330" width="20" height="20"/>
    </svg>`)
    const positions = () => page.locator('#svgcontent rect').evaluateAll((rects, axis) =>
      rects.map(rect => Number(rect.getAttribute(axis))), axis)
    await page.evaluate(direction => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([...document.querySelectorAll('#svgcontent rect')])
      canvas.alignSelectedElements(direction, 'selected')
    }, direction)
    // The two gaps are 50 each. The outer edges must stay at 10 and 350.
    expect(await positions()).toEqual([80, 10, 330])
    await page.locator('#tool_undo').click()
    expect(await positions()).toEqual([10, 50, 330])
    await page.locator('#tool_redo').click()
    expect(await positions()).toEqual([80, 10, 330])
  })
}
