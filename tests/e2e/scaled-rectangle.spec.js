import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.use({ hasTouch: true })
test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

const openBox = async (page, extra = '', markup = '') => {
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    ${markup}
    <g class="layer"><title>Layer 1</title>
      <rect id="box" x="203" y="180" width="94" height="100" transform="matrix(1.2 0 0 1 -40 0)" fill="none" stroke="black" stroke-width="20" ${extra}/>
    </g>
  </svg>`)
  await page.locator('#box').evaluate(el => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setConfig({ gridSnapping: true, snappingStep: 10 })
    canvas.selectOnly([el], true)
    canvas.undoMgr.resetUndoStack()
  })
  return page.locator('#selectorGrip_resize_e')
}

test('a cancelled touch drag restores the rectangle before the synthetic mouseup', async ({ page }) => {
  const grip = await openBox(page)
  const actual = await grip.evaluate(target => {
    const canvas = window.svgEditor.svgCanvas
    const rect = document.getElementById('box')
    const { x, y, width, height } = target.getBoundingClientRect()
    const touch = (type, dx) => {
      const finger = new Touch({ identifier: 1, target, clientX: x + width / 2 + dx, clientY: y + height / 2 })
      target.dispatchEvent(new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === 'touchcancel' ? [] : [finger],
        changedTouches: [finger]
      }))
    }
    touch('touchstart', 0)
    touch('touchmove', 60)
    const during = rect.getBBox().width
    touch('touchcancel', 60)
    return { during, width: rect.getAttribute('width'), x: rect.getAttribute('x'), undo: canvas.undoMgr.getUndoStackSize(), mode: canvas.getMode() }
  })
  expect(actual.during).toBeGreaterThan(94)
  expect(actual).toMatchObject({ width: '94', x: '203', undo: 0, mode: 'select' })
  // Snap the drag delta only. The original edges aren't on the grid.
  expect(actual.during).toBeCloseTo(144)
})

test('opening a new drawing during a drag leaves a fresh selector for a reused ID', async ({ page }) => {
  const grip = await openBox(page)
  const b = await grip.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2)
  const fresh = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const previous = document.getElementById('box')
    const during = previous.getBBox().width
    canvas.setSvgString('<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><rect id="box" width="30" height="40"/></svg>', { resetDocument: true })
    const restored = previous.getAttribute('width')
    window.dispatchEvent(new Event('blur'))
    const rect = document.getElementById('box')
    canvas.selectOnly([rect], true)
    return { during, restored, current: canvas.selectorManager.requestSelector(rect).selectedElement === rect }
  })
  await page.mouse.up()
  expect(fresh.during).toBeGreaterThan(94)
  expect(fresh).toMatchObject({ restored: '94', current: true })
})

for (const [name, attrs, markup] of [
  ['stylesheet width matching the attribute', '', '<style>#box { width: 94px }</style>'],
  ['rounded corners', 'rx="8"', ''],
  ['markers', 'marker-end="url(#m)"', '<defs><marker id="m"><circle r="3"/></marker></defs>']
]) {
  test(`a scaled rectangle with ${name} still uses the transform preview`, async ({ page }) => {
    const grip = await openBox(page, attrs, markup)
    const box = await grip.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2)
    const preview = await page.locator('#box').evaluate(rect => ({
      width: rect.getAttribute('width'),
      scale: rect.getScreenCTM().a
    }))
    await page.mouse.up()
    expect(preview.width).toBe('94')
    expect(preview.scale).toBeGreaterThan(1.2)
  })
}
