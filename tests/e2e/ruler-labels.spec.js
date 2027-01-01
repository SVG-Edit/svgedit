import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

// Draws the rulers and returns the numbers on the horizontal one, and the
// characters on the vertical one, where each character is drawn by itself.
const drawRulers = (page, unit, zoom) => page.evaluate(([unit, zoom]) => {
  const { configObj, rulers, svgCanvas } = window.svgEditor
  const labels = { x: [], y: [] }
  const { fillText } = CanvasRenderingContext2D.prototype
  CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
    const ruler = this.canvas.closest('#ruler_x') ? 'x' : 'y'
    labels[ruler].push(String(text))
    return fillText.call(this, text, ...args)
  }
  try {
    configObj.curConfig.baseUnit = unit
    svgCanvas.setCurrentZoom(zoom)
    window.svgEditor.updateCanvas()
    labels.x.length = labels.y.length = 0
    rulers.updateRulers()
  } finally {
    CanvasRenderingContext2D.prototype.fillText = fillText
  }
  return labels
}, [unit, zoom])

// Close enough to the page to have decimals on the rulers
for (const [unit, zoom] of [['in', 1.5], ['in', 2], ['cm', 3], ['em', 8]]) {
  test(`the rulers start from 0 in ${unit} at ${zoom * 100}%`, async ({ page }) => {
    const { x, y } = await drawRulers(page, unit, zoom)
    expect(x.some(label => label.includes('.'))).toBe(true)
    expect(x.filter(label => Number.parseFloat(label) === 0)).toEqual(['0'])
    expect([...x, ...y].filter(label => label.includes('K'))).toEqual([])
  })
}

test('the rulers shorten thousands only', async ({ page }) => {
  const { x } = await drawRulers(page, 'px', 0.1)
  expect(x.filter(label => Number.parseFloat(label) === 0)).toEqual(['0'])
  expect(x).toContain('2K')
  expect(x).toContain('500')
})
