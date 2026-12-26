import { test, expect } from './fixtures.js'
import { visitAndApproveStorage, setSvgSource } from './helpers.js'

// Browsers draw an ellipse with one radius as a circle
const open = async (page, radius, wrap = content => content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><g><title>Layer 1</title>${wrap(`<ellipse id="shape" cx="200" cy="150" ${radius} fill="red"/>`)}</g></svg>`)
}

const edit = (page, action) => page.evaluate(name => {
  const { svgCanvas } = window.svgEditor
  const shape = document.getElementById('shape')
  svgCanvas.selectOnly([shape], true)
  const actions = {
    move: () => svgCanvas.moveSelectedElements(30, 20, true),
    flip: () => svgCanvas.flipSelectedElements(-1, 1),
    stretch: () => {
      shape.setAttribute('transform', 'translate(200 150) scale(2 1) translate(-200 -150)')
      svgCanvas.recalculateDimensions(shape)
    },
    ungroup: () => {
      svgCanvas.selectOnly([shape.parentNode], true)
      svgCanvas.moveSelectedElements(30, 20, true)
      svgCanvas.ungroupSelectedElement()
    }
  }
  actions[name]()
}, action)

const box = page => page.locator('#shape').evaluate(elem => {
  const root = window.svgEditor.svgCanvas.getSvgContent()
  const { a, b, c, d, e, f } = root.getScreenCTM().inverse().multiply(elem.getScreenCTM())
  const { x, y, width, height } = elem.getBBox()
  const round = value => Math.round(value * 10) / 10
  return [a * x + c * y + e, b * x + d * y + f, a * width + c * height, b * width + d * height].map(round)
})

for (const [radius, action, expected] of [
  ['rx="60"', 'move', [170, 110, 120, 120]],
  ['ry="60"', 'move', [170, 110, 120, 120]],
  ['rx="10%"', 'move', [166, 106, 128, 128]],
  ['ry="10%"', 'move', [182, 122, 96, 96]],
  ['rx="60" ry="0"', 'move', [170, 170, 120, 0]],
  ['rx="60"', 'flip', [140, 90, 120, 120]],
  ['rx="60"', 'stretch', [80, 90, 240, 120]],
  ['ry="60"', 'stretch', [80, 90, 240, 120]]
]) {
  test(`${action} an ellipse with ${radius}`, async ({ page }) => {
    await open(page, radius)
    await edit(page, action)
    expect(await box(page)).toEqual(expected)
  })
}

test('ungroup an ellipse with one radius', async ({ page }) => {
  await open(page, 'rx="60"', content => `<g>${content}<rect width="10" height="10"/></g>`)
  await edit(page, 'ungroup')
  expect(await box(page)).toEqual([170, 110, 120, 120])
})

test('undo moving an ellipse with one radius', async ({ page }) => {
  await open(page, 'rx="60"')
  await edit(page, 'move')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect(await box(page)).toEqual([140, 90, 120, 120])
  await expect(page.locator('#shape')).not.toHaveAttribute('ry')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await box(page)).toEqual([170, 110, 120, 120])
})
