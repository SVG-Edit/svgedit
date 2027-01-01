import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="first" x="50" y="50" width="60" height="60" fill="red" stroke="black"/>
      <rect id="second" x="150" y="50" width="60" height="60" fill="blue"/>
    </g>
  </svg>`)
  await expect(page.locator('#second')).toHaveCount(1)
  await page.locator('#tool_select').click()
})

const press = async (page, from, to) => {
  const { x, y } = await page.locator('#svgcontent .layer').evaluate(elem => {
    const { e, f } = elem.getScreenCTM()
    return { x: e, y: f }
  })
  await page.keyboard.down('Alt')
  await page.mouse.move(x + from[0], y + from[1])
  await page.mouse.down()
  await page.mouse.move(x + (from[0] + to[0]) / 2, y + (from[1] + to[1]) / 2)
  await page.mouse.move(x + to[0], y + to[1])
  await page.mouse.up()
  await page.keyboard.up('Alt')
}
// Fill and position of every rectangle, from left to right
const places = (page) => page.locator('#svgcontent rect').evaluateAll(rects => rects
  .map(rect => [rect.getAttribute('fill'), ...['x', 'y'].map(name => Math.round(rect.getAttribute(name)))].join(' '))
  .sort())

test('dragging a shape with Alt drags a copy of that shape', async ({ page }) => {
  await page.locator('#first').click()
  // The other shape is selected, so it must not be the one that is copied
  await press(page, [180, 80], [180, 280])
  await expect.poll(() => places(page)).toEqual(['blue 150 250', 'blue 150 50', 'red 50 50'])
})

test('undo during an Alt-drag leaves the restored copy ready to move', async ({ page }) => {
  const { x, y } = await page.locator('#first').boundingBox()
  const copy = page.locator('#svgcontent rect:not(#first, #second)')
  const offset = async () => {
    const box = await copy.boundingBox()
    return [Math.round(box.x - x), Math.round(box.y - y)]
  }

  await page.keyboard.down('Alt')
  await page.mouse.move(x + 30, y + 30)
  await page.mouse.down()
  await page.mouse.move(x + 30, y + 230, { steps: 2 })
  await page.keyboard.up('Alt')
  await expect(copy).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(copy).toHaveCount(0)
  await page.mouse.up()
  await page.locator('#tool_redo').click()
  await expect.poll(offset).toEqual([0, 200])

  await page.mouse.move(x + 30, y + 230)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 230, { steps: 2 })
  await page.mouse.up()
  await expect.poll(offset).toEqual([30, 200])
  await page.locator('#tool_undo').click()
  await expect.poll(offset).toEqual([0, 200])
})

test('dragging with Alt copies all selected shapes', async ({ page }) => {
  await page.locator('#first').click()
  await page.locator('#second').click({ modifiers: ['Shift'] })
  const originals = await places(page)
  const copied = ['blue 150 250', 'blue 150 50', 'red 50 250', 'red 50 50']
  await press(page, [80, 80], [80, 280])
  await expect.poll(() => places(page)).toEqual(copied)

  // Count the shapes too: moving a copy back on top of its original hides it.
  await page.locator('#tool_undo').click()
  await expect.poll(() => places(page)).toEqual(originals)
  await page.locator('#tool_redo').click()
  await expect.poll(() => places(page)).toEqual(copied)
})

test('drawing with Alt does not copy the selected shape', async ({ page }) => {
  await page.locator('#first').click()
  await page.locator('#tool_line').click()
  await press(page, [300, 300], [400, 350])
  await expect(page.locator('#svgcontent line')).toHaveCount(1)
  expect(await places(page)).toEqual(['blue 150 50', 'red 50 50'])
})

test('a click with Alt does not copy the shape', async ({ page }) => {
  const before = await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  await page.locator('#first').click({ modifiers: ['Alt'] })
  await page.locator('#first').click({ modifiers: ['Alt'] })
  expect(await places(page)).toEqual(['blue 150 50', 'red 50 50'])
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(before)
})

test('dragging with Alt and Shift keeps all copies selected', async ({ page }) => {
  await page.locator('#first').click()
  await page.locator('#second').click({ modifiers: ['Shift'] })
  await page.keyboard.down('Shift')
  await press(page, [180, 80], [180, 280])
  await page.keyboard.up('Shift')
  await expect.poll(() => places(page)).toHaveLength(4)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()
    .map(elem => elem.getAttribute('fill')).sort())).toEqual(['blue', 'red'])
})
